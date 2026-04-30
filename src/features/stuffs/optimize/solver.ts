// Solveur en deux phases : greedy initial + hill climb par slot.
//
// PHASE 1 — Greedy
//   Pour chaque slot dans l'ordre (slots avec moins de candidats d'abord),
//   on prend le meilleur candidat compatible (criterion OK + règles ring/set
//   + dofus uniques). Calcule un baseline rapide.
//
// PHASE 2 — Hill climb
//   Tant qu'au moins un swap est accepté dans une passe complète, on retente
//   chaque slot : on retire l'item courant, on cherche le meilleur remplacement
//   dans le contexte global mis à jour (set bonuses inclus). Si le nouveau
//   donne un score strictement meilleur → swap. Sinon on remet l'original.
//
//   Critique : c'est CETTE phase qui amorce les panoplies. Le greedy seul rate
//   les sets à 2-3 items parce qu'au moment du 1er placement, la panoplie
//   n'est pas encore active donc l'item ne marque pas le score. Le hill climb
//   peut basculer "Item-A-de-Set + Item-B-de-Set" une fois qu'on voit que les
//   2 items côte à côte activent le tier 2.
//
// PHASE 3 — Vérification
//   Si les hard mins (PA=12, etc.) ne sont pas atteints → `feasible: false`
//   avec une raison lisible.

import { evaluateCriterion } from '@/features/criterions/evaluate'
import { basePaAtLevel } from '@/features/stuffs/stats'
import { DOFUS_SLOT_IDS, isDofusSlot, SLOTS, type StuffSlotId } from '@/features/stuffs/slots'
import {
  addBonusInto,
  checkConstraints,
  PASSIF_BONUS_KEY,
  scoreOf,
  selectionScore,
  subBonusInto,
  totalFor,
} from './score'
import type { CandidateItem, SetSnapshot, Snapshot } from './snapshot'
import type {
  BonusVector,
  SlotAlternative,
  SlotScores,
  SolutionSlots,
  SolverDone,
} from './types'

/** Nombre d'alternatives conservées par slot pour le panneau d'inspection. */
const TOP_K_ALTERNATIVES = 10

// `BEAM_WIDTH`, `MULTI_SWAP_TOP_K`, `HILL_CLIMB_MAX_PASSES` sont maintenant
// configurables via `snapshot.params.search` (UI → AutoGenPanel). Voir
// `DEFAULT_SEARCH` dans params.ts pour les valeurs de référence.

interface SolverDeps {
  snapshot: Snapshot
  initialSlots?: SolutionSlots
  onProgress?: (msg: {
    bestSlots: SolutionSlots
    bestScore: number
    iteration: number
    elapsedMs: number
    byslot?: SlotScores
  }) => void
  isCancelled?: () => boolean
}

export function runOptimize(deps: SolverDeps): SolverDone {
  const { snapshot, onProgress, isCancelled } = deps
  const { params } = snapshot
  const start = performance.now()

  // Slots à remplir = tous sauf lockés et sauf déjà fournis dans initialSlots.
  const initialSlots = deps.initialSlots ?? {}
  const slotsToFill = SLOTS.map((s) => s.id).filter((id) => {
    if (params.lockedSlots.includes(id)) return false
    if (initialSlots[id] != null) return false
    return true
  })
  // Ordre de remplissage : slots les plus contraints d'abord (= le pool le
  // plus petit). Avec le beam search, l'ordre est moins critique qu'avec
  // greedy pur — toutes les voies sont explorées via la largeur K.
  slotsToFill.sort(
    (a, b) =>
      snapshot.candidatesBySlot[a].length -
      snapshot.candidatesBySlot[b].length,
  )

  // ─── PHASE 1 : Beam search ───
  // À chaque slot : on étend chacun des K partials avec chaque candidat
  // valide, on trie tous les nouveaux partials par selectionScore, on garde
  // les K meilleurs. Permet du backtracking implicite.
  let totalIteration = 0
  const bestPartial = beamSearch({
    snapshot,
    slotsToFill,
    initialSlots,
    isCancelled,
    onSlotExpanded: (slotIdx, slot, bestSoFar) => {
      totalIteration++
      onProgress?.({
        bestSlots: { ...bestSoFar.placed },
        bestScore: bestSoFar.displayScore,
        iteration: totalIteration,
        elapsedMs: performance.now() - start,
        byslot: marginalsAsByslot(bestSoFar),
      })
      void slotIdx
      void slot
    },
  })

  if (bestPartial == null) {
    return {
      kind: 'done',
      feasible: false,
      reason: 'Annulé avant tout résultat',
      bestSlots: {},
      bestScore: 0,
      iteration: totalIteration,
      elapsedMs: performance.now() - start,
      cancelled: true,
      byslot: {},
    }
  }

  // État courant : on opère désormais directement sur les structures du
  // meilleur partial pour le hill climb (mute en place).
  const placed = bestPartial.placed
  const cumBonus = bestPartial.cumBonus
  const setCounts = bestPartial.setCounts
  const slotScores: SlotScores = marginalsAsByslot(bestPartial)

  // ─── PHASE 2 : Hill climb 1-swap → 2-swap → 3-swap ───
  // On itère jusqu'à convergence GLOBALE : tant qu'au moins un type de swap
  // a accepté, on relance depuis le début (1-swap, qui est plus rapide,
  // peut profiter des changements faits par 2-swap et 3-swap).
  const maxPasses = params.search.hillClimbMaxPasses
  for (let outer = 0; outer < maxPasses; outer++) {
    if (isCancelled?.()) break
    let totalSwaps = 0

    // 1-swap jusqu'à convergence locale.
    for (let pass = 0; pass < maxPasses; pass++) {
      if (isCancelled?.()) break
      const swaps = hillClimbPass({
        snapshot, placed, cumBonus, setCounts, slotScores, isCancelled,
      })
      totalIteration += swaps
      totalSwaps += swaps
      if (swaps === 0) break
    }
    onProgress?.({
      bestSlots: { ...placed },
      bestScore: currentScore(cumBonus, setCounts, snapshot),
      iteration: totalIteration,
      elapsedMs: performance.now() - start,
      byslot: { ...slotScores },
    })

    // 2-swap (toutes paires).
    if (!isCancelled?.()) {
      const swaps2 = multiSwapPass({
        snapshot, placed, cumBonus, setCounts, slotScores, swapSize: 2, isCancelled,
      })
      totalIteration += swaps2
      totalSwaps += swaps2
      onProgress?.({
        bestSlots: { ...placed },
        bestScore: currentScore(cumBonus, setCounts, snapshot),
        iteration: totalIteration,
        elapsedMs: performance.now() - start,
        byslot: { ...slotScores },
      })
    }

    // 3-swap (tous triplets) — plus coûteux, on ne le fait qu'après que le
    // 1-swap et le 2-swap aient convergé.
    if (!isCancelled?.()) {
      const swaps3 = multiSwapPass({
        snapshot, placed, cumBonus, setCounts, slotScores, swapSize: 3, isCancelled,
      })
      totalIteration += swaps3
      totalSwaps += swaps3
      onProgress?.({
        bestSlots: { ...placed },
        bestScore: currentScore(cumBonus, setCounts, snapshot),
        iteration: totalIteration,
        elapsedMs: performance.now() - start,
        byslot: { ...slotScores },
      })
    }

    if (totalSwaps === 0) break // convergence globale
  }

  // ─── PHASE 3 : Recompute alternatives sur l'état final ───
  // Le beam ne stocke pas les top-K alternatives par slot (= surcoût mémoire
  // énorme × K partials). On les recompose ici sur l'état final : pour chaque
  // slot, on retire l'item, on appelle pickBestForSlot pour avoir la liste
  // des candidats considérés, puis on remet.
  for (const slotDef of SLOTS) {
    if (isCancelled?.()) break
    const slot = slotDef.id
    const itemId = placed[slot]
    if (itemId == null) continue
    const cand = findCandidate(snapshot, slot, itemId)
    if (!cand) continue
    unapplyItem(cand, cumBonus, setCounts)
    delete placed[slot]
    const dispWithoutSlot = currentScore(cumBonus, setCounts, snapshot)
    const result = pickBestForSlot(slot, snapshot, placed, cumBonus, setCounts)
    applyItem(cand, cumBonus, setCounts)
    placed[slot] = itemId
    const dispWithSlot = currentScore(cumBonus, setCounts, snapshot)
    slotScores[slot] = {
      itemId,
      score: dispWithSlot - dispWithoutSlot,
      alternatives: result.alternatives,
    }
  }

  // Vérification finale de faisabilité.
  const finalBonus = effectiveBonus(cumBonus, setCounts, snapshot.setsById)
  const check = checkConstraints(
    finalBonus,
    params.byChar,
    params.baseStats,
    params.alterationEnabled,
  )
  const finalScore = scoreOf(
    finalBonus,
    params.byChar,
    params.baseStats,
    params.alterationEnabled,
  )

  if (!check.ok) {
    return {
      kind: 'done',
      feasible: false,
      reason: explainConstraintFail(check, snapshot, cumBonus, finalBonus, setCounts),
      bestSlots: placed,
      bestScore: finalScore,
      iteration: totalIteration,
      elapsedMs: performance.now() - start,
      cancelled: isCancelled?.() ?? false,
      byslot: slotScores,
    }
  }

  // Re-valide TOUS les criterions contre l'état final. Indispensable parce
  // que les checks incrémentaux ne voient pas les violations rétroactives :
  // ajouter une 3e panoplie active peut violer le `Pk<3` d'un trophée placé
  // au début (slot dofus), trophée qui passait quand on l'a posé.
  const finalCritCtx = buildCriterionCtx(snapshot, cumBonus, setCounts)
  const violations: string[] = []
  // Slots verrouillés : criterion non re-vérifié (choix user explicite).
  const lockedSetForFinal = new Set(params.lockedSlots)
  for (const slotId of Object.keys(placed) as StuffSlotId[]) {
    if (lockedSetForFinal.has(slotId)) continue
    const itemId = placed[slotId]
    if (typeof itemId !== 'number') continue
    const cand = findCandidate(snapshot, slotId, itemId)
    if (!cand?.criterion) continue
    if (!isCriterionAccepted(cand.criterion, finalCritCtx, snapshot.params.strictCriterions)) {
      violations.push(`${cand.name ?? `#${cand.id}`} (slot ${slotId})`)
    }
  }
  if (violations.length > 0) {
    return {
      kind: 'done',
      feasible: false,
      reason: `Criterion(s) violé(s) sur le build final : ${violations.join(', ')}. Probablement un trophée Pk dont la condition est cassée par les panoplies actives.`,
      bestSlots: placed,
      bestScore: finalScore,
      iteration: totalIteration,
      elapsedMs: performance.now() - start,
      cancelled: isCancelled?.() ?? false,
      byslot: slotScores,
    }
  }

  return {
    kind: 'done',
    feasible: true,
    bestSlots: placed,
    bestScore: finalScore,
    iteration: totalIteration,
    elapsedMs: performance.now() - start,
    cancelled: isCancelled?.() ?? false,
    byslot: slotScores,
  }
}

/* ──────────────────────────── beam search ──────────────────────────── */

/** Un build partiel dans le beam. cumBonus/setCounts sont des copies (chaque
 *  expansion crée son propre partial muté indépendamment). */
interface BeamPartial {
  placed: SolutionSlots
  cumBonus: BonusVector
  setCounts: Map<number, number>
  /** Marginal de chaque slot placé (clean weights). Pas d'`alternatives` :
   *  recompute en phase 3 sur le best partial pour ne pas exploser la mémoire. */
  marginals: Partial<Record<StuffSlotId, { itemId: number; score: number }>>
  /** Score de sélection (pénalité cibles + biais panoplie). Tri du beam. */
  selectionScore: number
  /** Score affichage (weights only, propre). Pour les progress messages. */
  displayScore: number
}

/** Convertit les marginals d'un partial en SlotScores. Phase 3 ajoutera
 *  les `alternatives` par slot. */
function marginalsAsByslot(p: BeamPartial): SlotScores {
  const out: SlotScores = {}
  for (const k in p.marginals) {
    const m = p.marginals[k as StuffSlotId]!
    out[k as StuffSlotId] = { itemId: m.itemId, score: m.score }
  }
  return out
}

/**
 * Beam search : explore K builds partiels en parallèle. À chaque slot, on
 * étend chaque partial avec chacun de ses candidats valides, on score chaque
 * expansion, on garde les K meilleurs (par selectionScore). Permet du
 * backtracking implicite — un slot mal placé tôt peut être "rattrapé" par
 * un autre partial qui aura fait un meilleur choix.
 */
function beamSearch(args: {
  snapshot: Snapshot
  slotsToFill: StuffSlotId[]
  initialSlots: SolutionSlots
  isCancelled?: () => boolean
  onSlotExpanded?: (slotIdx: number, slot: StuffSlotId, best: BeamPartial) => void
}): BeamPartial | null {
  const { snapshot, slotsToFill, initialSlots, isCancelled } = args

  // Partial initial : slots verrouillés appliqués.
  const initial: BeamPartial = {
    placed: { ...initialSlots },
    cumBonus: {},
    setCounts: new Map(),
    marginals: {},
    selectionScore: 0,
    displayScore: 0,
  }
  for (const [slotId, itemId] of Object.entries(initial.placed)) {
    if (typeof itemId !== 'number') continue
    const cand = findCandidate(snapshot, slotId as StuffSlotId, itemId)
    if (cand) applyItem(cand, initial.cumBonus, initial.setCounts)
  }
  initial.selectionScore = currentSelectionScore(
    initial.cumBonus, initial.setCounts, snapshot,
  )
  initial.displayScore = currentScore(
    initial.cumBonus, initial.setCounts, snapshot,
  )

  let beam: BeamPartial[] = [initial]

  for (let slotIdx = 0; slotIdx < slotsToFill.length; slotIdx++) {
    if (isCancelled?.()) break
    const slot = slotsToFill[slotIdx]
    const next: BeamPartial[] = []
    for (const partial of beam) {
      const expansions = expandPartialForSlot(slot, snapshot, partial)
      // Si aucun candidat valide pour ce slot dans ce partial → conserve-le
      // tel quel (slot vide). Évite que le beam se vide si un slot mineur
      // n'a aucun candidat.
      if (expansions.length === 0) next.push(partial)
      else next.push(...expansions)
    }
    next.sort((a, b) => b.selectionScore - a.selectionScore)
    beam = next.slice(0, snapshot.params.search.beamWidth)
    if (beam.length === 0) break
    args.onSlotExpanded?.(slotIdx, slot, beam[0])
  }

  return beam[0] ?? null
}

/** Étend un partial avec chaque candidat valide pour `slot`. Mutation isolée :
 *  chaque expansion produit son propre partial cloné, le partial source est
 *  remis dans son état initial à la fin. */
function expandPartialForSlot(
  slot: StuffSlotId,
  snapshot: Snapshot,
  partial: BeamPartial,
): BeamPartial[] {
  const candidates = snapshot.candidatesBySlot[slot] ?? []
  if (candidates.length === 0) return []

  // Règles d'exclusion (anneaux même set, dofus uniques).
  let forbiddenSetId: number | undefined
  if (slot === 'ring1' || slot === 'ring2') {
    const otherSlot: StuffSlotId = slot === 'ring1' ? 'ring2' : 'ring1'
    const otherItemId = partial.placed[otherSlot]
    if (otherItemId != null) {
      const otherCand = findCandidate(snapshot, otherSlot, otherItemId)
      if (otherCand?.itemSetId != null) forbiddenSetId = otherCand.itemSetId
    }
  }
  const forbiddenDofusItemIds = new Set<number>()
  if (isDofusSlot(slot)) {
    for (const other of DOFUS_SLOT_IDS) {
      if (other === slot) continue
      const id = partial.placed[other]
      if (typeof id === 'number') forbiddenDofusItemIds.add(id)
    }
  }
  const out: BeamPartial[] = []
  for (const c of candidates) {
    if (forbiddenSetId != null && c.itemSetId === forbiddenSetId) continue
    if (forbiddenDofusItemIds.has(c.id)) continue

    // Bias calculé AVANT apply (utilise countBefore = setCounts.get(setId) actuel).
    // On passe cumBonus pour que selectionScore puisse mesurer la valeur réelle
    // des tiers futurs (notamment leur contribution aux cibles).
    const bias = setPotentialBias(c.itemSetId, partial.setCounts, partial.cumBonus, snapshot)

    // Apply puis re-valide TOUS les criterions placés (le nouveau ET les
    // anciens) — un nouvel item peut activer une panoplie qui casse le
    // criterion `Pk` d'un trophée déjà posé.
    applyItem(c, partial.cumBonus, partial.setCounts)
    const tempPlaced = { ...partial.placed, [slot]: c.id }
    if (!placedCriterionsValid(tempPlaced, snapshot, partial.cumBonus, partial.setCounts)) {
      unapplyItem(c, partial.cumBonus, partial.setCounts)
      continue
    }
    const selAfter = currentSelectionScore(partial.cumBonus, partial.setCounts, snapshot)
    const dispAfter = currentScore(partial.cumBonus, partial.setCounts, snapshot)
    const marginal = dispAfter - partial.displayScore

    // Le nouveau partial clone l'état appliqué.
    out.push({
      placed: { ...partial.placed, [slot]: c.id },
      cumBonus: { ...partial.cumBonus },
      setCounts: new Map(partial.setCounts),
      marginals: { ...partial.marginals, [slot]: { itemId: c.id, score: marginal } },
      selectionScore: selAfter + bias,
      displayScore: dispAfter,
    })

    // Annule sur le partial source (= état avant boucle, prêt pour le candidat suivant).
    unapplyItem(c, partial.cumBonus, partial.setCounts)
  }
  return out
}

/**
 * Bonus "potentiel panoplie" — anticipe les tiers futurs qu'on pourrait
 * débloquer si la panoplie continue à se compléter dans les slots suivants.
 *
 * Utilise `scoreOf` (weights only). Une variante avec `selectionScore`
 * (incluant la pénalité cibles) avait été tentée mais générait des biais
 * de plusieurs millions qui tuaient la diversité du beam — l'algo
 * pré-saturait le beam avec uniquement des items de panoplie partielle.
 */
const SET_BIAS_FACTOR = 0.4

function setPotentialBias(
  setId: number | undefined,
  setCounts: Map<number, number>,
  _cumBonus: BonusVector,
  snapshot: Snapshot,
): number {
  if (setId == null || setId < 0) return 0
  const set = snapshot.setsById.get(setId)
  if (!set) return 0
  const countBefore = setCounts.get(setId) ?? 0
  if (countBefore < 1) return 0
  let futureValue = 0
  for (let i = countBefore; i < set.tiers.length; i++) {
    const tierScore = scoreOf(
      set.tiers[i],
      snapshot.params.byChar,
      snapshot.params.baseStats,
      snapshot.params.alterationEnabled,
    )
    if (tierScore > 0) futureValue += tierScore
  }
  return futureValue * SET_BIAS_FACTOR
}

/* ──────────────────────────── helpers ──────────────────────────── */

function findCandidate(
  snapshot: Snapshot,
  slotId: StuffSlotId,
  itemId: number,
): CandidateItem | undefined {
  return snapshot.candidatesBySlot[slotId]?.find((c) => c.id === itemId)
}

/**
 * Re-valide les criterions de TOUS les items placés contre le state courant
 * (cumBonus + setCounts). Indispensable parce que les criterions `Pk` se
 * cassent quand de nouveaux items activent une panoplie supplémentaire :
 * un trophée placé tôt voit son `Pk<3` violé après l'ajout d'une 3e pano,
 * mais sans cette re-vérification, le solveur ne s'en aperçoit pas.
 *
 * **Slots verrouillés exemptés** : l'utilisateur a explicitement choisi
 * cet item, on respecte son choix même si le criterion ne passe pas (ex:
 * preview d'un build cible où le user n'a pas encore les conditions).
 *
 * Coût : O(slots placés × criterion eval). La plupart des items n'ont
 * pas de criterion, donc le filtre `if (!cand?.criterion)` saute vite.
 */
function placedCriterionsValid(
  placed: SolutionSlots,
  snapshot: Snapshot,
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
): boolean {
  let ctx: ReturnType<typeof buildCriterionCtx> | null = null
  const strict = snapshot.params.strictCriterions
  const lockedSet = new Set(snapshot.params.lockedSlots)
  for (const slotId of Object.keys(placed) as StuffSlotId[]) {
    if (lockedSet.has(slotId)) continue // slot locked → choix user, on bypass
    const itemId = placed[slotId]
    if (typeof itemId !== 'number') continue
    const cand = findCandidate(snapshot, slotId, itemId)
    if (!cand?.criterion) continue
    if (ctx == null) ctx = buildCriterionCtx(snapshot, cumBonus, setCounts)
    if (!isCriterionAccepted(cand.criterion, ctx, strict)) return false
  }
  return true
}

/** Ajoute l'item au cumul (bonus + setCount). Mute. */
/** True si l'item appartient à une vraie panoplie (DofusDB encode "pas de
 *  panoplie" via `itemSetId = -1` ou `0`). */
function hasRealSet(cand: CandidateItem): cand is CandidateItem & { itemSetId: number } {
  return cand.itemSetId != null && cand.itemSetId > 0
}

function applyItem(
  cand: CandidateItem,
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
): void {
  addBonusInto(cumBonus, cand.bonus)
  // Passif implicite (Dofus etc.) — accumulé dans la clé synthétique.
  if (cand.passifBonus) {
    cumBonus[PASSIF_BONUS_KEY] = (cumBonus[PASSIF_BONUS_KEY] ?? 0) + cand.passifBonus
  }
  if (hasRealSet(cand)) {
    setCounts.set(cand.itemSetId, (setCounts.get(cand.itemSetId) ?? 0) + 1)
  }
}

/** Annule le placement d'un item. Mute. */
function unapplyItem(
  cand: CandidateItem,
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
): void {
  subBonusInto(cumBonus, cand.bonus)
  if (cand.passifBonus) {
    cumBonus[PASSIF_BONUS_KEY] = (cumBonus[PASSIF_BONUS_KEY] ?? 0) - cand.passifBonus
  }
  if (hasRealSet(cand)) {
    const next = (setCounts.get(cand.itemSetId) ?? 0) - 1
    if (next <= 0) setCounts.delete(cand.itemSetId)
    else setCounts.set(cand.itemSetId, next)
  }
}

/**
 * Bonus effectif total = bonus items + bonus de tous les tiers de panoplies
 * actuellement actifs (≥ 2 items du set placés).
 */
function effectiveBonus(
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
  setsById: Map<number, SetSnapshot>,
): BonusVector {
  const out: BonusVector = { ...cumBonus }
  for (const [setId, count] of setCounts) {
    if (count < 2) continue
    const set = setsById.get(setId)
    if (!set) continue
    // tiers[0] = bonus à 2 items, tiers[1] = à 3, etc.
    const tier = set.tiers[count - 2]
    if (tier) addBonusInto(out, tier)
  }
  return out
}

/** Score "lisible" courant (weights-only) : utilisé pour l'AFFICHAGE
 *  (badges sur slots, valeurs marginales dans les alternatives, etc.). */
function currentScore(
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
  snapshot: Snapshot,
): number {
  const eff = effectiveBonus(cumBonus, setCounts, snapshot.setsById)
  return scoreOf(
    eff,
    snapshot.params.byChar,
    snapshot.params.baseStats,
    snapshot.params.alterationEnabled,
  )
}

/** Score de SÉLECTION courant (weights MOINS pénalité de cibles non-atteintes).
 *  C'est ce qui pilote les choix internes de l'algo (greedy + hill climb +
 *  comparaison entre runs). JAMAIS exposé à l'UI. */
function currentSelectionScore(
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
  snapshot: Snapshot,
): number {
  const eff = effectiveBonus(cumBonus, setCounts, snapshot.setsById)
  return selectionScore(
    eff,
    snapshot.params.byChar,
    snapshot.params.baseStats,
    snapshot.params.alterationEnabled,
  )
}

/**
 * Pour un slot donné, trouve le meilleur candidat compatible et collecte
 * les top-K alternatives pour inspection.
 *
 *   - criterion 'failed' → exclu, 'ok'/'unknown' → accepté
 *   - règle "2 anneaux du même set interdits"
 *   - règle "même Dofus pas dans 2 slots"
 *   - score marginal le plus élevé
 *
 * Retourne `{ best: null, alternatives: [] }` si aucun candidat compatible.
 */
function pickBestForSlot(
  slot: StuffSlotId,
  snapshot: Snapshot,
  placed: SolutionSlots,
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
): { best: CandidateItem | null; alternatives: SlotAlternative[] } {
  const candidates = snapshot.candidatesBySlot[slot] ?? []
  if (candidates.length === 0) return { best: null, alternatives: [] }

  // Pour la règle "2 anneaux même set" : on regarde quel set est sur l'autre ring.
  let forbiddenSetId: number | undefined
  if (slot === 'ring1' || slot === 'ring2') {
    const otherSlot: StuffSlotId = slot === 'ring1' ? 'ring2' : 'ring1'
    const otherItemId = placed[otherSlot]
    if (otherItemId != null) {
      const otherCand = findCandidate(snapshot, otherSlot, otherItemId)
      if (otherCand?.itemSetId != null) forbiddenSetId = otherCand.itemSetId
    }
  }

  // Règle "un même Dofus/Trophée ne peut occuper qu'un seul slot dofus" :
  // pour les 6 slots dofus on collecte les itemIds déjà placés ailleurs.
  const forbiddenDofusItemIds = new Set<number>()
  if (isDofusSlot(slot)) {
    for (const other of DOFUS_SLOT_IDS) {
      if (other === slot) continue
      const id = placed[other]
      if (typeof id === 'number') forbiddenDofusItemIds.add(id)
    }
  }

  // Pour chaque candidat valide on calcule 2 scores :
  //  - selectionMarginal = ce qui pilote le choix (intègre la pénalité cibles
  //    + le bias panoplie). C'est sur ça qu'on trie.
  //  - displayMarginal = ce qu'on expose dans l'UI (popover alternatives,
  //    badge sur slot). Weights only, propre.
  const selBefore = currentSelectionScore(cumBonus, setCounts, snapshot)
  const dispBefore = currentScore(cumBonus, setCounts, snapshot)
  const scored: Array<{
    cand: CandidateItem
    selectionMarginal: number
    displayMarginal: number
  }> = []
  for (const c of candidates) {
    if (forbiddenSetId != null && c.itemSetId === forbiddenSetId) continue
    if (forbiddenDofusItemIds.has(c.id)) continue

    applyItem(c, cumBonus, setCounts)
    // Re-valide TOUS les criterions (nouveau + déjà placés) sur le state
    // résultant — Pk d'un trophée placé tôt peut être cassé par l'ajout.
    const tempPlaced = { ...placed, [slot]: c.id }
    if (!placedCriterionsValid(tempPlaced, snapshot, cumBonus, setCounts)) {
      unapplyItem(c, cumBonus, setCounts)
      continue
    }
    const selAfter = currentSelectionScore(cumBonus, setCounts, snapshot)
    const dispAfter = currentScore(cumBonus, setCounts, snapshot)
    unapplyItem(c, cumBonus, setCounts)
    const bias = setPotentialBias(c.itemSetId, setCounts, cumBonus, snapshot)
    scored.push({
      cand: c,
      selectionMarginal: (selAfter - selBefore) + bias,
      displayMarginal: dispAfter - dispBefore,
    })
  }

  if (scored.length === 0) return { best: null, alternatives: [] }

  // Tri par SELECTION (= ce que l'algo préfère réellement).
  scored.sort((a, b) => b.selectionMarginal - a.selectionMarginal)
  const best = scored[0].cand
  // Score affiché dans la popover = displayMarginal (clean).
  const alternatives = scored
    .slice(0, TOP_K_ALTERNATIVES)
    .map((s) => ({ itemId: s.cand.id, score: s.displayMarginal }))
  return { best, alternatives }
}

/**
 * Une passe de hill climb : pour chaque slot non-verrouillé, retire l'item
 * courant, cherche le meilleur remplacement dans le contexte mis à jour.
 * Si le swap donne un score TOTAL strictement meilleur → accepté ; sinon
 * on remet l'original.
 *
 * Retourne le nombre de swaps effectués. Si 0 → convergence atteinte.
 *
 * On ne tente PAS de remplir les slots vides ici : si le greedy n'a trouvé
 * aucun candidat, c'est qu'aucun item du pool ne convient — le hill climb
 * ne va pas changer ça (le pool ne change pas).
 */
function hillClimbPass(args: {
  snapshot: Snapshot
  placed: SolutionSlots
  cumBonus: BonusVector
  setCounts: Map<number, number>
  slotScores: SlotScores
  isCancelled?: () => boolean
}): number {
  const { snapshot, placed, cumBonus, setCounts, slotScores, isCancelled } = args
  let swaps = 0
  for (const slotDef of SLOTS) {
    if (isCancelled?.()) break
    const slot = slotDef.id
    if (snapshot.params.lockedSlots.includes(slot)) continue
    const currentItemId = placed[slot]
    if (currentItemId == null) continue
    const currentCand = findCandidate(snapshot, slot, currentItemId)
    if (!currentCand) continue

    // 2 scores : SELECTION (= ce qui pilote les choix, intègre la pénalité
    // de cibles) et DISPLAY (= ce qu'on affiche dans slotScores, weights only).
    const selBefore = currentSelectionScore(cumBonus, setCounts, snapshot)
    const dispBefore = currentScore(cumBonus, setCounts, snapshot)

    // Retire temporairement l'item courant pour simuler le slot vide,
    // puis cherche le meilleur candidat. On retire AUSSI placed[slot] pour
    // que les règles "anneaux même set" / "dofus uniques" considèrent ce
    // slot comme libre.
    unapplyItem(currentCand, cumBonus, setCounts)
    delete placed[slot]
    const dispWithoutSlot = currentScore(cumBonus, setCounts, snapshot)

    const result = pickBestForSlot(slot, snapshot, placed, cumBonus, setCounts)

    // Pas de candidat ou même item → on remet l'original tel quel,
    // mais on rafraîchit slotScores (le score marginal a pu changer si le
    // contexte global a évolué dans cette même passe).
    if (result.best == null || result.best.id === currentItemId) {
      applyItem(currentCand, cumBonus, setCounts)
      placed[slot] = currentItemId
      slotScores[slot] = {
        itemId: currentItemId,
        score: dispBefore - dispWithoutSlot,
        alternatives: result.alternatives,
      }
      continue
    }

    // Tente le nouveau candidat.
    applyItem(result.best, cumBonus, setCounts)
    const selWithNew = currentSelectionScore(cumBonus, setCounts, snapshot)

    // Décision = selection (pour respecter les cibles). Strict improvement only.
    if (selWithNew > selBefore) {
      const dispWithNew = currentScore(cumBonus, setCounts, snapshot)
      placed[slot] = result.best.id
      slotScores[slot] = {
        itemId: result.best.id,
        score: dispWithNew - dispWithoutSlot,
        alternatives: result.alternatives,
      }
      swaps++
    } else {
      // Reject : remet l'original.
      unapplyItem(result.best, cumBonus, setCounts)
      applyItem(currentCand, cumBonus, setCounts)
      placed[slot] = currentItemId
      slotScores[slot] = {
        itemId: currentItemId,
        score: dispBefore - dispWithoutSlot,
        alternatives: result.alternatives,
      }
    }
  }
  return swaps
}

/**
 * Multi-swap hill climb : essaie d'échanger N slots simultanément.
 * Débloque les optimums locaux où chaque swap individuel rendrait pire,
 * mais où la combinaison améliore (typique des chaînes panoplies — swap
 * un anneau pour compléter un set, et seulement APRÈS le pet redondant
 * peut être remplacé par autre chose).
 *
 * Pour chaque combinaison de N slots, et pour chaque combo de top-K
 * candidats par slot, on simule l'application simultanée et on garde
 * si selectionScore strictement améliorant.
 *
 * Coût : C(slots, N) × K^N. Pour N=3, slots=16, K=5 : 560 × 125 = 70k essais.
 */
function multiSwapPass(args: {
  snapshot: Snapshot
  placed: SolutionSlots
  cumBonus: BonusVector
  setCounts: Map<number, number>
  slotScores: SlotScores
  swapSize: 2 | 3
  isCancelled?: () => boolean
}): number {
  const { snapshot, placed, cumBonus, setCounts, slotScores, swapSize, isCancelled } = args
  let swaps = 0

  // Slots éligibles : placés et non lockés.
  const swapSlots: StuffSlotId[] = []
  for (const slotDef of SLOTS) {
    if (snapshot.params.lockedSlots.includes(slotDef.id)) continue
    if (placed[slotDef.id] != null) swapSlots.push(slotDef.id)
  }
  if (swapSlots.length < swapSize) return 0

  // Top-K candidats par slot (excluant l'item courant), triés par bonus
  // intrinsèque pour avoir le top-K "intéressant" sans recalculer.
  const candidatesPool = new Map<StuffSlotId, CandidateItem[]>()
  for (const slot of swapSlots) {
    const currentId = placed[slot]
    const all = (snapshot.candidatesBySlot[slot] ?? []).filter((c) => c.id !== currentId)
    // Tri pré-pass : par scoreOf de leur bonus seul (rapide, donne un tri "qualité")
    all.sort((a, b) => {
      const sa = scoreOf(a.bonus, snapshot.params.byChar, snapshot.params.baseStats, snapshot.params.alterationEnabled)
      const sb = scoreOf(b.bonus, snapshot.params.byChar, snapshot.params.baseStats, snapshot.params.alterationEnabled)
      return sb - sa
    })
    candidatesPool.set(slot, all.slice(0, snapshot.params.search.multiSwapTopK))
  }

  // Itère toutes les combinaisons de `swapSize` slots.
  const slotCombos = combinations(swapSlots, swapSize)

  for (const slotCombo of slotCombos) {
    if (isCancelled?.()) break

    // Items courants à ces slots (= ce qu'on retire si on accepte).
    const oldIds = slotCombo.map((s) => placed[s] as number)
    const oldCands = oldIds.map((id, i) => findCandidate(snapshot, slotCombo[i], id))
    if (oldCands.some((c) => c == null)) continue

    // Score baseline (avec items courants).
    const baseSel = currentSelectionScore(cumBonus, setCounts, snapshot)

    // Retire les items courants des slots ciblés (état "trous").
    for (let i = 0; i < oldCands.length; i++) {
      unapplyItem(oldCands[i]!, cumBonus, setCounts)
      delete placed[slotCombo[i]]
    }

    // Énumère tous les combos de candidats × validation règles ring/dofus + criterions.
    let bestCombo: CandidateItem[] | null = null
    let bestScore = baseSel
    const candidateLists = slotCombo.map((s) => candidatesPool.get(s) ?? [])
    enumerateCandidateCombos(candidateLists, (combo) => {
      // Vérifs locales (ring même set, dofus dupliqué dans le combo + reste).
      if (!isComboValid(combo, slotCombo, placed, snapshot)) return
      // Apply combo.
      for (const c of combo) applyItem(c, cumBonus, setCounts)
      // Re-check TOUS les criterions placés (les nouveaux items + ceux déjà
      // posés ailleurs) — un swap peut activer une panoplie qui casse un
      // trophée Pk d'un autre slot.
      const tempPlaced: SolutionSlots = { ...placed }
      for (let i = 0; i < combo.length; i++) tempPlaced[slotCombo[i]] = combo[i].id
      const allOk = placedCriterionsValid(tempPlaced, snapshot, cumBonus, setCounts)
      if (allOk) {
        const sel = currentSelectionScore(cumBonus, setCounts, snapshot)
        if (sel > bestScore) {
          bestScore = sel
          bestCombo = [...combo]
        }
      }
      // Unapply combo.
      for (const c of combo) unapplyItem(c, cumBonus, setCounts)
    })

    if (bestCombo != null) {
      // Accepte : applique le best combo. (cast pour aider le narrow TS sur la
      // closure `enumerateCandidateCombos` qui assigne `bestCombo`.)
      const bc: CandidateItem[] = bestCombo
      for (let i = 0; i < bc.length; i++) {
        placed[slotCombo[i]] = bc[i].id
        applyItem(bc[i], cumBonus, setCounts)
      }
      swaps++
      // Refresh slotScores pour les slots affectés (marginal display).
      for (let i = 0; i < slotCombo.length; i++) {
        const slot = slotCombo[i]
        const cand = bc[i]
        unapplyItem(cand, cumBonus, setCounts)
        const dispWithout = currentScore(cumBonus, setCounts, snapshot)
        applyItem(cand, cumBonus, setCounts)
        const dispWith = currentScore(cumBonus, setCounts, snapshot)
        slotScores[slot] = {
          itemId: cand.id,
          score: dispWith - dispWithout,
          alternatives: slotScores[slot]?.alternatives,
        }
      }
    } else {
      // Restore original.
      for (let i = 0; i < oldCands.length; i++) {
        placed[slotCombo[i]] = oldIds[i]
        applyItem(oldCands[i]!, cumBonus, setCounts)
      }
    }
  }

  return swaps
}

/** Génère toutes les combinaisons de k éléments parmi `items` (sans répétition,
 *  sans ordre). Utilisé pour énumérer les combos de slots à swapper. */
function combinations<T>(items: readonly T[], k: number): T[][] {
  const result: T[][] = []
  const recurse = (start: number, current: T[]) => {
    if (current.length === k) {
      result.push([...current])
      return
    }
    for (let i = start; i < items.length; i++) {
      current.push(items[i])
      recurse(i + 1, current)
      current.pop()
    }
  }
  recurse(0, [])
  return result
}

/** Énumère le produit cartésien de listes de candidats — un candidat par liste. */
function enumerateCandidateCombos(
  lists: CandidateItem[][],
  callback: (combo: CandidateItem[]) => void,
): void {
  const current: CandidateItem[] = []
  const recurse = (depth: number) => {
    if (depth === lists.length) {
      callback(current)
      return
    }
    for (const c of lists[depth]) {
      current.push(c)
      recurse(depth + 1)
      current.pop()
    }
  }
  recurse(0)
}

/** Vérifie les règles d'unicité (ring même set, dofus uniques) sur un combo
 *  de candidats placés simultanément, en tenant compte du reste du build. */
function isComboValid(
  combo: CandidateItem[],
  slotCombo: StuffSlotId[],
  placed: SolutionSlots,
  snapshot: Snapshot,
): boolean {
  // 1. Anneaux même set : si ring1 et ring2 sont tous deux dans slotCombo,
  // vérifier que les 2 items ne partagent pas un itemSetId. Sinon vérifier
  // contre l'item placé sur l'autre ring.
  const ring1Idx = slotCombo.indexOf('ring1')
  const ring2Idx = slotCombo.indexOf('ring2')
  if (ring1Idx >= 0 && ring2Idx >= 0) {
    const s1 = combo[ring1Idx].itemSetId
    const s2 = combo[ring2Idx].itemSetId
    if (s1 != null && s1 > 0 && s1 === s2) return false
  } else if (ring1Idx >= 0) {
    const otherRingId = placed.ring2
    if (otherRingId != null) {
      const otherCand = findCandidate(snapshot, 'ring2', otherRingId)
      if (otherCand?.itemSetId != null && otherCand.itemSetId === combo[ring1Idx].itemSetId) return false
    }
  } else if (ring2Idx >= 0) {
    const otherRingId = placed.ring1
    if (otherRingId != null) {
      const otherCand = findCandidate(snapshot, 'ring1', otherRingId)
      if (otherCand?.itemSetId != null && otherCand.itemSetId === combo[ring2Idx].itemSetId) return false
    }
  }

  // 2. Dofus uniques : aucun item du combo ne doit être présent ailleurs dans
  // un slot dofus, et les items du combo en slots dofus doivent être distincts.
  const dofusItemsInCombo = new Set<number>()
  for (let i = 0; i < combo.length; i++) {
    if (!isDofusSlot(slotCombo[i])) continue
    const id = combo[i].id
    if (dofusItemsInCombo.has(id)) return false
    dofusItemsInCombo.add(id)
    // Vs reste du build (autres slots dofus pas dans le combo)
    for (const otherSlot of DOFUS_SLOT_IDS) {
      if (slotCombo.includes(otherSlot)) continue
      if (placed[otherSlot] === id) return false
    }
  }
  return true
}

/** Contexte d'évaluation d'un criterion : level + totaux courants + sets +
 *  profil joueur (pour PG/PS/Ps/Pa/PE/PJ). */
function buildCriterionCtx(
  snapshot: Snapshot,
  cumBonus: BonusVector,
  setCounts: Map<number, number>,
): Parameters<typeof evaluateCriterion>[1] {
  const { params } = snapshot
  const altBonus = params.alterationEnabled ? 1 : 0
  const profile = params.playerProfile
  return {
    level: params.maxLevel,
    paTotal: basePaAtLevel(params.maxLevel) + altBonus + (cumBonus[1] ?? 0),
    pmTotal: 3 + altBonus + (cumBonus[23] ?? 0),
    strength: totalFor(10, cumBonus, params.baseStats, params.alterationEnabled),
    chance: totalFor(13, cumBonus, params.baseStats, params.alterationEnabled),
    intelligence: totalFor(15, cumBonus, params.baseStats, params.alterationEnabled),
    agility: totalFor(14, cumBonus, params.baseStats, params.alterationEnabled),
    wisdom: totalFor(12, cumBonus, params.baseStats, params.alterationEnabled),
    vitality: totalFor(11, cumBonus, params.baseStats, params.alterationEnabled),
    setCountsBySetId: Object.fromEntries(setCounts),
    occupiedPositions: undefined,
    breedId:        profile?.breedId,
    sex:            profile?.sex,
    alignmentSide:  profile?.alignmentSide,
    alignmentLevel: profile?.alignmentLevel,
    subscribed:     profile?.subscribed,
    jobLevels:      profile?.jobLevels,
  }
}

/**
 * Helper : évalue un criterion en respectant le mode strict du snapshot.
 * En mode strict, `unknown` est traité comme `failed` → le solveur exclut
 * tout item dont on ne peut PAS prouver que le criterion passe.
 */
function isCriterionAccepted(
  criterion: string | undefined,
  ctx: Parameters<typeof evaluateCriterion>[1],
  strict: boolean,
): boolean {
  if (!criterion) return true
  const status = evaluateCriterion(criterion, ctx)
  if (status === 'ok') return true
  if (status === 'failed') return false
  // 'unknown' : strict → exclu, lax → accepté
  return !strict
}

/** Construit un message lisible pour un échec de hard constraint, avec
 *  le breakdown (base + altération + items + panoplies) + la liste des
 *  panoplies actives dans le build proposé — utile pour distinguer ce qui
 *  est dans le build du solveur de ce que tu vois ailleurs (stuff actuel). */
function explainConstraintFail(
  check: { ok: false; charId: number; required: number; actual: number },
  snapshot: Snapshot,
  cumBonus: BonusVector,
  finalBonus: BonusVector,
  setCounts: Map<number, number>,
): string {
  const { params } = snapshot
  const name = snapshot.charNamesById[check.charId] ?? `Carac #${check.charId}`
  const base = params.baseStats[check.charId] ?? 0
  const isCombat = check.charId === 1 || check.charId === 23 || check.charId === 19
  const alt = params.alterationEnabled && isCombat ? 1 : 0
  const items = cumBonus[check.charId] ?? 0
  const panoplies = (finalBonus[check.charId] ?? 0) - items
  const missing = check.required - check.actual

  // Liste des panoplies actives (>= 2 items) dans le build proposé.
  const activeSets: string[] = []
  for (const [setId, count] of setCounts) {
    if (count < 2) continue
    if (!snapshot.setsById.has(setId)) continue
    const sname = snapshot.setNamesById[setId] ?? `Set #${setId}`
    activeSets.push(`${sname} (${count})`)
  }
  const setsLine =
    activeSets.length > 0
      ? ` · panoplies actives: ${activeSets.join(', ')}`
      : ' · aucune panoplie active'

  return (
    `${name} insuffisant : cible ${check.required}, total ${check.actual} ` +
    `(base ${base} + altération ${alt} + items ${items} + panoplies ${panoplies}) — manque ${missing}` +
    setsLine
  )
}
