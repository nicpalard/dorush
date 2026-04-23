// Solveur d'optimisation de stuff.
//
// Algo : Branch & Bound slot-par-slot avec :
//   - Pré-filtrage par slot (niveau, superType, criterions statiques)
//   - Pareto-pruning (top-K par score isolé + tous les items de sets "utiles")
//   - Upper bound par slot = max(isolatedScore + maxFullSetBonus) des candidats restants
//   - Sets : maintenance incrémentale du score avec re-calcul delta de tier
//   - Déduplication anneaux / dofus (pas 2× le même itemId)
//
// Entrée : snapshot pré-calculé (items + effects + itemSets avec bonus déjà aplatis).
// Le snapshot est construit via buildSnapshot() en amont (lecture Dexie unique).
//
// L'API est pure et synchrone — l'appelant gère le worker et les messages
// de progression en jalonnant les callbacks.

import type { StuffSlotId } from '@/features/stuffs/slots'
import { SLOTS, SLOT_POSITION } from '@/features/stuffs/slots'
import { basePaAtLevel } from '@/features/stuffs/stats'
import { evaluateCriterion, type CriterionContext } from '@/features/criterions/evaluate'
import type {
  OptimizeConstraints,
  OptimizeDone,
  OptimizeProgress,
  ScoreConfig,
  SolutionSlots,
} from './types'

/** Vecteur de bonus pré-calculé : charId → valeur (flat, signée). */
export type BonusVector = Record<number, number>

export interface CandidateItem {
  id: number
  name: string
  level: number
  superTypeId: number
  itemSetId?: number
  bonus: BonusVector
  /** Score isolé = Σ w_i × bonus_i (sans contribution de panoplie). */
  isolatedScore: number
  /** Criterion brut, laissé en place pour re-vérif au cas où le contexte change. */
  criterion?: string
}

export interface SetSnapshot {
  setId: number
  /** tiers[k] = bonus appliqué quand k+2 items du set sont équipés (k = count−2). */
  tiers: BonusVector[]
  /** Scores correspondants (Σ w × tiers[k]). */
  tierScores: number[]
  /** Nombre total d'items du set (longueur attendue). */
  totalItems: number
  /** Score du meilleur tier atteignable (pour upper bound). */
  maxTierScore: number
}

export interface Snapshot {
  /** Candidats éligibles par slot, déjà triés par isolatedScore décroissant. */
  candidatesBySlot: Record<StuffSlotId, CandidateItem[]>
  setsById: Map<number, SetSnapshot>
  score: ScoreConfig
}

/** Calcule Σ w × vector. */
export function scoreOfVector(vec: BonusVector, weights: Record<number, number>): number {
  let s = 0
  for (const cidStr in weights) {
    const cid = Number(cidStr)
    const v = vec[cid]
    if (v) s += v * weights[cid]
  }
  return s
}

export type ProgressCb = (p: OptimizeProgress) => void

/**
 * Lance la recherche. Retourne la meilleure solution trouvée.
 *
 * `isCancelled` est un callback rafraîchi par l'appelant pour stopper proprement
 * depuis le thread principal (message "stop" dans le worker).
 */
export function runOptimize(params: {
  snapshot: Snapshot
  constraints: OptimizeConstraints
  initialSlots?: SolutionSlots
  onProgress?: ProgressCb
  isCancelled?: () => boolean
}): OptimizeDone {
  const { snapshot, constraints, initialSlots = {}, onProgress, isCancelled } = params
  const start = performance.now()
  const timeBudget = constraints.timeBudgetMs ?? 0

  // Ordre des slots : on fixe un ordre stable (impactants d'abord pour
  // remplir vite les panoplies principales).
  const slotOrder: StuffSlotId[] = [
    'weapon', 'hat', 'cape', 'amulet', 'belt', 'boots',
    'ring1', 'ring2', 'shield', 'pet',
    'dofus1', 'dofus2', 'dofus3', 'dofus4', 'dofus5', 'dofus6',
  ]
  const lockedSet = new Set(constraints.lockedSlots ?? [])

  // État initial : locked slots déjà "placés" (avec leur contribution).
  const placed: SolutionSlots = {}
  const usedItemIds = new Set<number>()
  let cumBonus: BonusVector = {}
  const setCounts = new Map<number, number>()
  let currentScore = 0

  for (const slotId of slotOrder) {
    if (!lockedSet.has(slotId)) continue
    const itemId = initialSlots[slotId]
    if (itemId == null) continue
    const cand = snapshot.candidatesBySlot[slotId]?.find((c) => c.id === itemId)
    if (!cand) continue
    placed[slotId] = itemId
    usedItemIds.add(itemId)
    addBonus(cumBonus, cand.bonus)
    currentScore += cand.isolatedScore
    if (cand.itemSetId != null) {
      const prev = setCounts.get(cand.itemSetId) ?? 0
      setCounts.set(cand.itemSetId, prev + 1)
      currentScore += setTierDelta(snapshot, cand.itemSetId, prev, prev + 1)
    }
  }

  // Slots à résoudre (hors lockés, hors initial placé).
  const openSlots = slotOrder.filter((s) => !lockedSet.has(s))

  // Pré-calcul borne sup "restante" par préfixe d'index :
  //   upperRemaining[i] = Σ_{j>=i} maxPossibleContribution(slot_j)
  // maxPossibleContribution(slot) = max_{item ∈ cand[slot]} (isolatedScore + maxFullSetBonus)
  const slotMaxContrib = new Array(openSlots.length).fill(0) as number[]
  for (let i = 0; i < openSlots.length; i++) {
    const slotId = openSlots[i]
    const cands = snapshot.candidatesBySlot[slotId] ?? []
    let best = 0
    for (const c of cands) {
      const setBonus =
        c.itemSetId != null ? snapshot.setsById.get(c.itemSetId)?.maxTierScore ?? 0 : 0
      const contrib = c.isolatedScore + setBonus
      if (contrib > best) best = contrib
    }
    // Autoriser l'option "slot vide" (contribution 0) — `best` ne peut être négatif.
    if (best < 0) best = 0
    slotMaxContrib[i] = best
  }
  const upperRemaining = new Array(openSlots.length + 1).fill(0) as number[]
  for (let i = openSlots.length - 1; i >= 0; i--) {
    upperRemaining[i] = upperRemaining[i + 1] + slotMaxContrib[i]
  }

  // Élagage "reachability" pour contraintes dures PA/PM/PO : pour chaque slot,
  // max bonus atteignable sur cette stat, puis suffix-sum. Si (current + reste)
  // < minimum requis, on coupe la branche — sans ça le B&B peut épuiser 30s en
  // explorant des branches qui échouent toutes faute de PA/PM.
  function maxStatRemaining(charId: number): number[] {
    const perSlot = openSlots.map((slotId) => {
      const cands = snapshot.candidatesBySlot[slotId] ?? []
      let m = 0
      for (const c of cands) {
        const v = c.bonus[charId] ?? 0
        if (v > m) m = v
      }
      return m
    })
    const suffix = new Array(openSlots.length + 1).fill(0) as number[]
    for (let i = openSlots.length - 1; i >= 0; i--) {
      suffix[i] = suffix[i + 1] + perSlot[i]
    }
    return suffix
  }
  const maxPaRemaining = constraints.minPa ? maxStatRemaining(1) : null
  const maxPmRemaining = constraints.minPm ? maxStatRemaining(23) : null
  const maxPoRemaining = constraints.minPo ? maxStatRemaining(19) : null

  // eslint-disable-next-line no-console
  console.log('[solver] start ' + JSON.stringify({
    openSlots: openSlots.length,
    candidatesPerSlot: openSlots.map((s) => ({
      s,
      n: (snapshot.candidatesBySlot[s] ?? []).length,
      maxPa: Math.max(0, ...(snapshot.candidatesBySlot[s] ?? []).map((c) => c.bonus[1] ?? 0)),
      maxPm: Math.max(0, ...(snapshot.candidatesBySlot[s] ?? []).map((c) => c.bonus[23] ?? 0)),
    })),
    constraints,
    maxPaRemaining0: maxPaRemaining?.[0],
    maxPmRemaining0: maxPmRemaining?.[0],
    maxPoRemaining0: maxPoRemaining?.[0],
    basePa: basePaAtLevel(constraints.maxLevel),
  }))
  let leavesVisited = 0
  let leavesPassing = 0

  let best: { score: number; slots: SolutionSlots } = {
    score: -Infinity,
    slots: { ...placed },
  }
  let nodes = 0
  let lastProgressAt = start
  let timedOut = false

  function reportProgress() {
    if (!onProgress) return
    const now = performance.now()
    if (now - lastProgressAt < 120) return
    lastProgressAt = now
    onProgress({
      kind: 'progress',
      nodes,
      bestScore: best.score === -Infinity ? 0 : best.score,
      bestSlots: { ...best.slots },
      elapsedMs: now - start,
    })
  }

  function recurse(index: number) {
    if (timedOut) return
    if (isCancelled && isCancelled()) {
      timedOut = true
      return
    }
    if (timeBudget > 0 && performance.now() - start > timeBudget) {
      timedOut = true
      return
    }

    nodes++
    if ((nodes & 4095) === 0) reportProgress()

    // Pruning par borne sup de score.
    if (currentScore + upperRemaining[index] <= best.score) return

    // Pruning par reachability des contraintes dures PA/PM/PO.
    if (maxPaRemaining && constraints.minPa) {
      const currentPa = basePaAtLevel(constraints.maxLevel) + (cumBonus[1] ?? 0)
      if (currentPa + maxPaRemaining[index] < constraints.minPa) return
    }
    if (maxPmRemaining && constraints.minPm) {
      const currentPm = 3 + (cumBonus[23] ?? 0)
      if (currentPm + maxPmRemaining[index] < constraints.minPm) return
    }
    if (maxPoRemaining && constraints.minPo) {
      const currentPo = (cumBonus[19] ?? 0)
      if (currentPo + maxPoRemaining[index] < constraints.minPo) return
    }

    if (index === openSlots.length) {
      leavesVisited++
      // Feuille : vérifier contraintes dures et mettre à jour le best.
      if (meetsHardConstraints(cumBonus, constraints)) {
        leavesPassing++
        if (currentScore > best.score) {
          best = { score: currentScore, slots: { ...placed } }
        }
      }
      return
    }

    const slotId = openSlots[index]
    const cands = snapshot.candidatesBySlot[slotId] ?? []

    // On essaie d'abord les meilleurs candidats (tri isolatedScore desc) — améliore
    // le bound rapidement.
    for (const cand of cands) {
      // Déduplication : pas le même item sur 2 slots (anneaux, dofus).
      if (usedItemIds.has(cand.id)) continue
      // Re-validation criterions statiques (contexte dépend des stats en cours —
      // pour rester rapide on valide uniquement avec les totaux partiels actuels ;
      // la vérification finale se fait côté application).
      if (cand.criterion) {
        const ctx = buildCriterionContext(constraints, cumBonus, setCounts)
        const st = evaluateCriterion(cand.criterion, ctx)
        if (st === 'failed') continue
      }

      // Avance l'état.
      placed[slotId] = cand.id
      usedItemIds.add(cand.id)
      addBonus(cumBonus, cand.bonus)
      const savedScore = currentScore
      currentScore += cand.isolatedScore
      let setDelta = 0
      if (cand.itemSetId != null) {
        const prev = setCounts.get(cand.itemSetId) ?? 0
        setDelta = setTierDelta(snapshot, cand.itemSetId, prev, prev + 1)
        setCounts.set(cand.itemSetId, prev + 1)
        currentScore += setDelta
      }

      recurse(index + 1)

      // Revert.
      if (cand.itemSetId != null) {
        const after = (setCounts.get(cand.itemSetId) ?? 1) - 1
        if (after <= 0) setCounts.delete(cand.itemSetId)
        else setCounts.set(cand.itemSetId, after)
      }
      currentScore = savedScore
      subBonus(cumBonus, cand.bonus)
      usedItemIds.delete(cand.id)
      delete placed[slotId]

      if (timedOut) return
    }

    // Option "laisser le slot vide" — utile si tous les candidats cassent une
    // contrainte (PA trop haut par ex). On ne perd rien à essayer.
    recurse(index + 1)
  }

  recurse(0)
  const elapsed = performance.now() - start
  // eslint-disable-next-line no-console
  console.log('[solver] done ' + JSON.stringify({
    elapsed: Math.round(elapsed),
    nodes,
    leavesVisited,
    leavesPassing,
    bestScore: best.score === -Infinity ? 'NONE' : best.score,
    bestSlotsCount: Object.keys(best.slots).length,
    timedOut,
  }))
  return {
    kind: 'done',
    bestScore: best.score === -Infinity ? 0 : best.score,
    bestSlots: best.slots,
    nodes,
    elapsedMs: elapsed,
    timedOut,
  }
}

function addBonus(target: BonusVector, delta: BonusVector): void {
  for (const k in delta) target[k] = (target[k] ?? 0) + delta[k]
}

function subBonus(target: BonusVector, delta: BonusVector): void {
  for (const k in delta) target[k] = (target[k] ?? 0) - delta[k]
}

function setTierDelta(
  snapshot: Snapshot,
  setId: number,
  prevCount: number,
  newCount: number,
): number {
  const s = snapshot.setsById.get(setId)
  if (!s) return 0
  const prevScore = prevCount >= 2 ? s.tierScores[prevCount - 2] ?? 0 : 0
  const newScore = newCount >= 2 ? s.tierScores[newCount - 2] ?? 0 : 0
  return newScore - prevScore
}

function meetsHardConstraints(bonus: BonusVector, c: OptimizeConstraints): boolean {
  const pa = basePaAtLevel(c.maxLevel) + (bonus[1] ?? 0)
  const pm = 3 + (bonus[23] ?? 0)
  const po = 0 + (bonus[19] ?? 0)
  if (c.minPa != null && pa < c.minPa) return false
  if (c.minPm != null && pm < c.minPm) return false
  if (c.minPo != null && po < c.minPo) return false
  return true
}

function buildCriterionContext(
  c: OptimizeConstraints,
  bonus: BonusVector,
  setCounts: Map<number, number>,
): CriterionContext {
  const setCountsBySetId: Record<number, number> = {}
  for (const [k, v] of setCounts) setCountsBySetId[k] = v
  return {
    level: c.maxLevel,
    paTotal: basePaAtLevel(c.maxLevel) + (bonus[1] ?? 0),
    pmTotal: 3 + (bonus[23] ?? 0),
    strength: bonus[10] ?? 0,
    chance: bonus[13] ?? 0,
    intelligence: bonus[15] ?? 0,
    agility: bonus[14] ?? 0,
    wisdom: bonus[12] ?? 0,
    vitality: bonus[11] ?? 0,
    setCountsBySetId,
    // Les criterions Pn (slot occupé) s'évaluent mal en cours de B&B —
    // on passe un set vide pour qu'ils retournent "unknown" (→ OK par défaut).
    occupiedPositions: undefined,
  }
}

/** Utilitaire (exposé pour tests / UI) — position DofusDB d'un slot. */
export function slotPosition(slotId: StuffSlotId): number {
  return SLOT_POSITION[slotId]
}

export { SLOTS }
