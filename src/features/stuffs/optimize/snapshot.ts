// Construction du snapshot d'items pour l'optimiseur.
//
// Lit Dexie une seule fois, pré-calcule pour chaque item candidat son vecteur
// de bonus et son isolatedScore, puis filtre :
//   1. Niveau ≤ maxLevel
//   2. superType compatible avec le slot
//   3. Criterion statiquement faisable (level + PA/PM approximatifs)
//   4. Pareto-pruning : on garde top-K par isolatedScore PLUS tous les items
//      appartenant à un set qui a ≥ 2 items dans le pool final.
//
// Les items de set sont précieux : même avec un isolatedScore faible, ils
// peuvent débloquer un gros bonus de panoplie. On les préserve donc.

import { db } from '@/db/schema'
import { accumulateEffects } from '@/features/stuffs/aggregate'
import type { RawItemEffect } from '@/features/items/effects'
import { SLOTS, type StuffSlotId } from '@/features/stuffs/slots'
import {
  scoreOfVector,
  type BonusVector,
  type CandidateItem,
  type SetSnapshot,
  type Snapshot,
} from './solver'
import type { OptimizeConstraints, ScoreConfig } from './types'

export async function buildSnapshot(params: {
  score: ScoreConfig
  constraints: OptimizeConstraints
}): Promise<Snapshot> {
  const { score, constraints } = params

  const [allItems, effectsRows, allSets] = await Promise.all([
    db.items.where('level').belowOrEqual(constraints.maxLevel).toArray(),
    db.effects.toArray(),
    db.itemSets.toArray(),
  ])
  const effectsById = new Map(effectsRows.map((e) => [e.id, e]))

  // Indexe items par superType.
  const itemsBySuperType = new Map<number, typeof allItems>()
  for (const it of allItems) {
    if (it.superTypeId == null) continue
    const list = itemsBySuperType.get(it.superTypeId)
    if (list) list.push(it)
    else itemsBySuperType.set(it.superTypeId, [it])
  }

  // Pour chaque slot : construit les CandidateItems après filtrage éligibilité.
  const candidatesBySlot: Record<string, CandidateItem[]> = {}
  const setIdsInPool = new Map<number, number>() // setId → count items éligibles

  for (const slotDef of SLOTS) {
    const rawItems = itemsBySuperType.get(slotDef.acceptedSuperTypeId) ?? []
    const candidates: CandidateItem[] = []

    for (const item of rawItems) {
      const criterion = (item.raw as { criterions?: string } | undefined)?.criterions
      // Filtrage simple : si l'item a une condition d'usage (`criterions`, au
      // sens de l'ItemTooltip), on l'exclut du pool. C'est l'approche
      // conservatrice — on perd des items équipables (class-locked dont le
      // joueur a la classe, succès validés, etc.) mais on garantit qu'aucun
      // item inéquipable ne sera proposé. Une évaluation fine viendra ensuite.
      if (criterion && criterion.trim() != "") continue
      // Exclut les prysmaradites (typeId 217). Elles partagent le superTypeId 13
      // avec les Dofus/Trophées mais sont consommables (effet de combat unique),
      // pas des bonus stat permanents → ne doivent jamais apparaître dans un stuff.
      if (item.typeId === 217) continue
      if (item.id == 6894) console.log("  Candidate item:", item.name, `(id: ${item.id}) criterion:`, criterion)

      const effects = (item.raw as { effects?: RawItemEffect[] } | undefined)?.effects
      const bonus: BonusVector = {}
      accumulateEffects(bonus, effects, effectsById)
      // Score = Σ w × bonus_scored + pénalité de malus.
      // La pénalité somme toutes les lignes négatives (-10 intel, -50 res feu,
      // -30 puissance…), y compris sur des stats qu'on ne score pas. Permet
      // qu'à stats "score" égales, un item sans malus soit préféré.
      let malusPenalty = 0
      for (const k in bonus) {
        const v = bonus[k]
        if (v < 0) malusPenalty += v
      }
      const isolatedScore = scoreOfVector(bonus, score.weights) + malusPenalty


      candidates.push({
        id: item.id,
        name: item.name ?? `Item #${item.id}`,
        level: item.level ?? 0,
        superTypeId: item.superTypeId!,
        itemSetId: item.itemSetId,
        bonus,
        isolatedScore: isolatedScore,
        criterion: criterion?.trim() || undefined,
      })
      // if (isolatedScore > 0) {
        // console.log("    Bonus vector:", bonus, "Isolated score:", isolatedScore, "Criterion:", criterion)
      if (item.itemSetId != null) {
        setIdsInPool.set(item.itemSetId, (setIdsInPool.get(item.itemSetId) ?? 0) + 1)
      }
    }

    candidatesBySlot[slotDef.id] = candidates
    console.log(`  Total candidates for slot ${slotDef.id}: ${candidates.length}`)
  }

  // Calcule les snapshots de sets (tiers pré-scorés).
  const setsById = new Map<number, SetSnapshot>()
  for (const set of allSets) {
    const tiersRaw = (set.raw as { effects?: RawItemEffect[][] } | undefined)?.effects ?? []
    // Un itemSet DofusDB a effects[0] = bonus à 2 items, effects[1] à 3, etc.
    // Certains sets démarrent à effects[1] (pas de bonus 2 items). On tronque à partir du 2e item.
    const tiers: BonusVector[] = []
    const tierScores: number[] = []
    for (let k = 0; k < tiersRaw.length; k++) {
      // raw.effects[k] correspond à count = k+1 items dans DofusDB historiquement,
      // mais ici on s'aligne sur la convention de aggregate.ts :
      //   tier = raw.effects[count - 1]
      // donc effects[0] = tier à 1 item (jamais actif), effects[1] = tier à 2, etc.
      // Pour l'optimiseur on indexe tiers[0] = bonus à 2 items (count - 2 = 0).
      if (k < 1) continue
      const v: BonusVector = {}
      accumulateEffects(v, tiersRaw[k], effectsById)
      tiers.push(v)
      tierScores.push(scoreOfVector(v, score.weights))
    }
    const maxTierScore = tierScores.length > 0 ? Math.max(0, ...tierScores) : 0
    setsById.set(set.id, {
      setId: set.id,
      tiers,
      tierScores,
      totalItems: set.itemIds?.length ?? 0,
      maxTierScore,
    })
  }

  // Pareto-pruning par slot.
  const beamK = Math.max(5, constraints.beamPerSlot ?? 30)
  // Ordre d'exploration : score de dommages + boost "satisfaction de contrainte".
  // Quand PA/PM/PO min est demandé, les items qui fournissent ces stats sont
  // explorés en priorité par le B&B (sans modifier leur score réel) — sinon le
  // solveur épuise le budget temps sur des combos "max damage, 0 PA" avant de
  // seulement atteindre un +PA. Le boost est très large (1e6) pour qu'il
  // domine les différences de damage score entre items.
  const BOOST = 1_000_000
  const orderScore = (c: CandidateItem): number => {
    let s = c.isolatedScore
    if (constraints.minPa && (c.bonus[1] ?? 0) > 0) s += (c.bonus[1] ?? 0) * BOOST
    if (constraints.minPm && (c.bonus[23] ?? 0) > 0) s += (c.bonus[23] ?? 0) * BOOST
    if (constraints.minPo && (c.bonus[19] ?? 0) > 0) s += (c.bonus[19] ?? 0) * BOOST
    return s
  }
  const prunedBySlot: Record<StuffSlotId, CandidateItem[]> = {} as Record<StuffSlotId, CandidateItem[]>
  for (const slotDef of SLOTS) {
    const cands = candidatesBySlot[slotDef.id] ?? []
    cands.sort((a, b) => orderScore(b) - orderScore(a))
    // Règles de préservation hors top-K :
    //   1. Items d'une panoplie ayant ≥ 2 items éligibles dans le pool global
    //      (débloquent potentiellement un bonus de panoplie significatif).
    //   2. Items fournissant une stat "contrainte dure" (PA=1, PM=23, PO=19).
    //      Rares et quasi absents du top-K par score de dommages — sans eux,
    //      l'optimiseur échoue dès qu'on demande PA=12 ou PM=6.
    const topK = cands.slice(0, beamK)
    const topKIds = new Set(topK.map((c) => c.id))
    const extra: CandidateItem[] = []
    for (const c of cands) {
      if (topKIds.has(c.id)) continue
      const hasSetPotential =
        c.itemSetId != null && (setIdsInPool.get(c.itemSetId) ?? 0) >= 2
      const providesHardStat =
        (c.bonus[1] ?? 0) > 0 || (c.bonus[23] ?? 0) > 0 || (c.bonus[19] ?? 0) > 0
      if (hasSetPotential || providesHardStat) extra.push(c)
    }
    prunedBySlot[slotDef.id] = [...topK, ...extra]
  }

  return {
    candidatesBySlot: prunedBySlot,
    setsById,
    score,
  }
}
