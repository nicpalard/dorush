// Construction du snapshot d'items pour le solveur (itération 1 : naïf).
//
// Stratégie : on charge TOUS les items éligibles (level + superType + non
// impossibles), pré-calcule leur vecteur de bonus, et on les passe tous au
// solveur sans pruning. Le greedy est rapide donc on peut se le permettre,
// et ça nous évite de risquer d'éjecter prématurément un item gagnant.
// Pareto-pruning sera ajouté plus tard si performance pose problème.

import { db } from '@/db/schema'
import { accumulateEffects } from '@/features/stuffs/aggregate'
import type { RawItemEffect } from '@/features/items/effects'
import { isTypeAllowedAtSlot, SLOTS, type StuffSlotId } from '@/features/stuffs/slots'
import { isImpossibleItem } from './exclude'
import type { OptimizeParams } from './params'
import type { BonusVector } from './types'

export interface CandidateItem {
  id: number
  name: string
  level: number
  superTypeId: number
  /** TypeId DofusDB — utile pour les règles de placement par slot
   *  (cf. `isTypeAllowedAtSlot`, ex: prysmaradite typeId 217 → slot dofus1
   *  uniquement). Conservé sur le candidat pour ne pas re-fetch côté solveur. */
  typeId?: number
  itemSetId?: number
  bonus: BonusVector
  /** Criterion brut DofusDB (pas encore parsé). Évalué au moment du choix
   *  contre le contexte courant (level + stats cumulées + sets actifs). */
  criterion?: string
  /** Bonus implicite "passif" non capté par le bonus vector. Représente la
   *  valeur d'un effet non-stat (ex: passif Dofus). Sommé tel quel dans le
   *  score (= équivalent d'un weight=1 sur N points de carac fictive).
   *  Utilisé pour casser les égalités Dofus vs Trophée à effet stat égal. */
  passifBonus?: number
}

/** TypeIds DofusDB du superType 13 ("Dofus / Trophée / Prysmaradite") :
 *   - 23  = Dofus (a presque toujours un passif valorisable)
 *   - 151 = Trophée (effet stat brut, pas de passif)
 *   - 217 = Prysmaradite (effet conditionnel, type spécial) */
const TYPE_DOFUS = 23
/** Bonus implicite ajouté à un Dofus pour reconnaître la valeur de son
 *  passif (qui n'est pas dans le bonus vector). Tuning empirique : assez
 *  bas pour ne pas dominer les vraies différences de stats, assez haut pour
 *  briser les égalités vs un trophée à effet stat équivalent. */
const DOFUS_PASSIF_BONUS = 50

export interface SetSnapshot {
  setId: number
  /** tiers[k] = bonus du tier "k+2 items" (DofusDB indexe à partir de
   *  effects[1] = bonus à 2 items, donc tiers[0] = bonus à 2 items). */
  tiers: BonusVector[]
  totalItems: number
}

export interface Snapshot {
  candidatesBySlot: Record<StuffSlotId, CandidateItem[]>
  setsById: Map<number, SetSnapshot>
  params: OptimizeParams
  /** Noms FR des caracs (db.characteristics) — pré-chargés ici pour que le
   *  worker puisse produire des messages d'erreur lisibles ("PA insuffisant",
   *  pas "Carac #1"). Dexie n'étant pas dispo dans le worker, on doit lui
   *  fournir tout ce qu'il a besoin de lire côté snapshot. */
  charNamesById: Record<number, string>
  /** Noms FR des panoplies — utilisé pour les diagnostics. */
  setNamesById: Record<number, string>
}

export async function buildSnapshot(
  params: OptimizeParams,
  /** Items à toujours conserver dans le pool (jamais élagués). Typiquement
   *  les items des slots verrouillés — sans ça, un item lock sans carac
   *  pertinente serait pruned et son bonus serait perdu côté solveur. */
  pinnedItemIds: ReadonlySet<number> = new Set(),
): Promise<Snapshot> {
  const [allItems, effectsRows, allSets, allChars] = await Promise.all([
    db.items.where('level').belowOrEqual(params.maxLevel).toArray(),
    db.effects.toArray(),
    db.itemSets.toArray(),
    db.characteristics.toArray(),
  ])
  const effectsById = new Map(effectsRows.map((e) => [e.id, e]))
  const charNamesById: Record<number, string> = {}
  for (const c of allChars) {
    if (c.name) charNamesById[c.id] = c.name
  }

  // Index items par superType, en filtrant ce qui n'est pas équipable.
  // Exception : les items pinnés (= items des slots locked) sont conservés
  // même s'ils sont au-dessus de `maxLevel`, sinon le user verrait son item
  // lock disparaître après run.
  const pinnedItems = pinnedItemIds.size > 0
    ? await db.items.where('id').anyOf([...pinnedItemIds]).toArray()
    : []
  const allItemsWithPinned = [
    ...allItems,
    ...pinnedItems.filter((p) => !allItems.some((a) => a.id === p.id)),
  ]
  const itemsBySuperType = new Map<number, typeof allItemsWithPinned>()
  for (const item of allItemsWithPinned) {
    if (item.superTypeId == null) continue
    // Items pinnés : on garde même les items "impossible" (l'utilisateur a
    // explicitement choisi de les verrouiller, on respecte ce choix).
    if (!pinnedItemIds.has(item.id) && isImpossibleItem(item)) continue
    const list = itemsBySuperType.get(item.superTypeId)
    if (list) list.push(item)
    else itemsBySuperType.set(item.superTypeId, [item])
  }

  // Charac IDs "pertinents" pour ce run = ceux référencés dans byChar
  // (poids ou min). Un item qui n'apporte rien sur ces caracs sera élagué
  // *sauf* s'il appartient à une panoplie avec ≥ 2 items dans le pool global
  // (potentiel d'activation de tier).
  const relevantCharIds = new Set<number>()
  for (const charIdStr in params.byChar) {
    relevantCharIds.add(Number(charIdStr))
  }

  // Pour chaque slot, construit la liste de candidats avec leur bonus pré-calculé.
  // On filtre par `isTypeAllowedAtSlot` pour respecter les overrides typeId
  // (ex: une Prysmaradite typeId 217 a superTypeId 13 mais ne peut occuper
  // QUE le slot dofus1 — cf. `TYPE_POSITION_OVERRIDE` côté slots.ts).
  // Pré-passe : on garde tous les items, on note les sets ayant des items.
  // On élaguera dans une 2e passe une fois qu'on connaît les sets "potentiels".
  const candidatesBySlot: Record<StuffSlotId, CandidateItem[]> =
    {} as Record<StuffSlotId, CandidateItem[]>
  const itemCountBySet = new Map<number, number>()
  for (const slotDef of SLOTS) {
    const raw = itemsBySuperType.get(slotDef.acceptedSuperTypeId) ?? []
    const cands: CandidateItem[] = []
    for (const item of raw) {
      if (!isTypeAllowedAtSlot(item.typeId, slotDef.id)) continue
      const effects = (item.raw as { effects?: RawItemEffect[] } | undefined)?.effects
      const bonus: BonusVector = {}
      accumulateEffects(bonus, effects, effectsById)
      const criterion = (item.raw as { criterions?: string } | undefined)?.criterions
      cands.push({
        id: item.id,
        name: item.name ?? `#${item.id}`,
        level: item.level ?? 0,
        superTypeId: item.superTypeId!,
        typeId: item.typeId,
        itemSetId: item.itemSetId,
        bonus,
        criterion: criterion?.trim() || undefined,
        passifBonus: item.typeId === TYPE_DOFUS ? DOFUS_PASSIF_BONUS : 0,
      })
      if (item.itemSetId != null && item.itemSetId > 0) {
        itemCountBySet.set(item.itemSetId, (itemCountBySet.get(item.itemSetId) ?? 0) + 1)
      }
    }
    candidatesBySlot[slotDef.id] = cands
  }

  // Sets "potentiels" = ≥ 2 items accessibles dans le pool global. En-dessous,
  // aucune chance d'activer un tier (tier 2 = bonus à 2 items minimum).
  const setsWithPotential = new Set<number>()
  for (const [setId, count] of itemCountBySet) {
    if (count >= 2) setsWithPotential.add(setId)
  }

  // Élagage : on retire les items qui n'apportent RIEN — ni bonus sur une
  // carac demandée (poids/cible), ni appartenance à une panoplie potentielle.
  // Si l'utilisateur n'a aucune carac demandée (cas dégénéré), on saute le filtre.
  // Exception : les items pinnés (slots locked) sont TOUJOURS gardés.
  if (relevantCharIds.size > 0) {
    for (const slotDef of SLOTS) {
      const cands = candidatesBySlot[slotDef.id]
      const kept: CandidateItem[] = []
      for (const c of cands) {
        // 0. Item pinné (lock user) → toujours conservé.
        if (pinnedItemIds.has(c.id)) {
          kept.push(c)
          continue
        }
        // 1. Bonus sur au moins une carac demandée ?
        let hasRelevantBonus = false
        for (const k in c.bonus) {
          if (relevantCharIds.has(Number(k))) {
            hasRelevantBonus = true
            break
          }
        }
        if (hasRelevantBonus) {
          kept.push(c)
          continue
        }
        // 2. Appartient à une panoplie potentielle ?
        if (c.itemSetId != null && c.itemSetId > 0 && setsWithPotential.has(c.itemSetId)) {
          kept.push(c)
          continue
        }
        // 3. Sinon : drop. L'item ne pourra apporter aucune valeur au build.
      }
      candidatesBySlot[slotDef.id] = kept
    }
  }

  // Snapshots de sets (tiers pré-calculés).
  const setsById = new Map<number, SetSnapshot>()
  const setNamesById: Record<number, string> = {}
  for (const set of allSets) {
    const tiersRaw = (set.raw as { effects?: RawItemEffect[][] } | undefined)?.effects ?? []
    const tiers: BonusVector[] = []
    // DofusDB : effects[k] correspond à count = k+1 items historiquement, mais
    // aggregate.ts utilise tier = effects[count - 1], donc effects[0] = tier
    // à 1 item (jamais actif). On démarre à effects[1] (bonus à 2 items),
    // indexé tiers[0].
    for (let k = 0; k < tiersRaw.length; k++) {
      if (k < 1) continue
      const v: BonusVector = {}
      accumulateEffects(v, tiersRaw[k], effectsById)
      tiers.push(v)
    }
    setsById.set(set.id, {
      setId: set.id,
      tiers,
      totalItems: set.itemIds?.length ?? 0,
    })
    if (set.name) setNamesById[set.id] = set.name
  }

  return { candidatesBySlot, setsById, params, charNamesById, setNamesById }
}
