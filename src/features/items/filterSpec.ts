// Couche pure et JSON-sérialisable de filtrage/tri d'items.
//
// Pensée pour servir à la fois :
//   - l'UI (ItemPickerModal, future ItemsPage avancée) via `useItemsFilter`
//   - un tool LLM (tool-use / function calling) qui consommerait directement
//     `filterItems(items, spec)` pour optimiser un stuff.
//
// Tout le filtre et le tri s'expriment dans un `ItemFilterSpec` sérialisable.
// Pas de Date, pas de Set, pas de Map en entrée — uniquement des types JSON
// classiques. Le résultat est également sérialisable.

import { inferEffectSign, type RawItemEffect } from '@/features/items/effects'
import type { Effect, Item } from '@/db/schema'
import {
  evaluateCriterion,
  type CriterionContext,
  type CriterionStatus,
} from '@/features/criterions/evaluate'

// ---------- Types d'entrée ----------

/**
 * Item "pré-digéré" pour le filtre : on précompute ses stats agrégées par
 * characteristic DofusDB id, et on extrait les champs souvent lus pour éviter
 * de refaire le travail à chaque appel du filtre.
 */
export interface ItemWithStats {
  id: number
  name: string
  level: number
  superTypeId?: number
  typeId?: number
  itemSetId?: number
  dropMonsterIds?: number[]
  criterions?: string
  /**
   * Stats totales de l'item par char DofusDB id. Valeur = max(|from|, |to|) × sign,
   * cohérent avec l'agrégation de stuff (on raisonne sur le jet max forgé).
   */
  statsByCharId: Record<number, number>
}

// ---------- ItemFilterSpec (le contrat JSON) ----------

/**
 * Spécification de filtre + tri + pagination. JSON-serializable, utilisable en
 * input d'un tool LLM.
 *
 * Convention : tous les champs sont OPTIONNELS. Un spec vide ({}) renvoie tous
 * les items. Les listes (`*Ids`) matchent en "OR" (item OK si dans la liste).
 * Les contraintes (`requires`, `minLevel`/`maxLevel`) s'appliquent en "AND".
 */
export interface ItemFilterSpec {
  /** Recherche par nom (case-insensitive, substring). */
  query?: string

  /** Niveau de l'item, inclusif des bornes. */
  minLevel?: number
  maxLevel?: number

  /**
   * Filtre par superType (slot) DofusDB. Ex : [1] = amulette, [2] = arme,
   * [3] = anneau, [10] = chapeau, [13] = dofus, etc.
   */
  superTypeIds?: number[]

  /**
   * Filtre par typeId (sous-type précis). Ex dans superTypeId 2 : 2=arc,
   * 3=baguette, 4=bâton, 5=épée, etc. Permet de chercher "uniquement arcs".
   */
  typeIds?: number[]

  /** Filtre par itemSetId (panoplies). */
  itemSetIds?: number[]

  /**
   * Contraintes sur les stats. Chaque entrée = l'item doit donner au moins
   * `minValue` (ou au plus `maxValue`) de la caractéristique `characteristicId`.
   * Toutes les contraintes sont combinées en AND.
   *
   * Ex : `[{ characteristicId: 10, minValue: 50 }, { characteristicId: 12, minValue: 20 }]`
   * → items donnant ≥ 50 Force ET ≥ 20 Sagesse.
   */
  requires?: Array<{
    characteristicId: number
    minValue?: number
    maxValue?: number
  }>

  /**
   * Contexte pour ne garder que les items "équipables" selon les critères.
   * Si fourni, on évalue `item.criterions` via `evaluateCriterion` — items
   * "failed" sont exclus. Items `unknown` sont conservés (bénéfice du doute).
   *
   * ⚠ `occupiedPositions` passé en `number[]` pour rester JSON-sérialisable.
   */
  equippableFor?: Omit<CriterionContext, 'occupiedPositions'> & {
    occupiedPositions?: number[]
  }

  /** Filtre par monstres droppers — item doit être droppé par l'un d'eux. */
  dropMonsterIds?: number[]

  /** Tri du résultat. */
  sort?: SortSpec

  /** Pagination. Appliqués APRÈS le tri. `total` dans le résultat est pré-pagination. */
  limit?: number
  offset?: number
}

/**
 * Modes de tri supportés.
 *   - `level`     : trie sur `item.level`
 *   - `name`      : alphabétique
 *   - `stat`      : trie sur la valeur d'une seule caractéristique
 *   - `objective` : trie sur une somme pondérée de stats — permet des objectifs
 *                   composites type "maximise intel + sagesse" ou "force et PA
 *                   (pondérés)"
 */
export type SortSpec =
  | { by: 'level'; dir?: 'asc' | 'desc' }
  | { by: 'name'; dir?: 'asc' | 'desc' }
  | { by: 'stat'; characteristicId: number; dir?: 'asc' | 'desc' }
  | {
      by: 'objective'
      weights: Array<{ characteristicId: number; weight: number }>
      dir?: 'asc' | 'desc'
    }

// ---------- Résultat ----------

export interface FilteredItem {
  id: number
  name: string
  level: number
  superTypeId?: number
  typeId?: number
  itemSetId?: number
  /** Snapshot léger des stats pour pouvoir consommer sans retaper `statsByCharId`. */
  statsByCharId: Record<number, number>
  /** Score objectif — rempli uniquement quand `sort.by === 'objective'`. */
  score?: number
}

export interface FilterResult {
  /** Nombre total d'items matchant le filtre AVANT pagination. */
  total: number
  /** Items paginés (après offset/limit). */
  items: FilteredItem[]
}

// ---------- Fonction pure principale ----------

/**
 * Filtre + trie + pagine une liste d'items pré-digérés.
 * Pure, déterministe, testable. Aucune dépendance Dexie/React.
 */
export function filterItems(items: ItemWithStats[], spec: ItemFilterSpec): FilterResult {
  // 1) Matching
  const matched = items.filter((it) => matchesSpec(it, spec))

  // 2) Annotation score (si tri par objective)
  const scored = annotateScore(matched, spec.sort)

  // 3) Tri
  sortInPlace(scored, spec.sort)

  // 4) Total + pagination
  const total = scored.length
  const offset = Math.max(0, spec.offset ?? 0)
  const sliced =
    spec.limit != null ? scored.slice(offset, offset + spec.limit) : scored.slice(offset)

  return {
    total,
    items: sliced.map(({ score, ...rest }) => ({
      id: rest.id,
      name: rest.name,
      level: rest.level,
      superTypeId: rest.superTypeId,
      typeId: rest.typeId,
      itemSetId: rest.itemSetId,
      statsByCharId: rest.statsByCharId,
      ...(score !== undefined ? { score } : {}),
    })),
  }
}

// ---------- Helpers de matching ----------

function matchesSpec(item: ItemWithStats, spec: ItemFilterSpec): boolean {
  // Query (substring, case-insensitive)
  if (spec.query && spec.query.trim()) {
    const q = spec.query.trim().toLowerCase()
    if (!item.name.toLowerCase().includes(q)) return false
  }

  // Level range
  if (spec.minLevel != null && item.level < spec.minLevel) return false
  if (spec.maxLevel != null && item.level > spec.maxLevel) return false

  // Super types
  if (spec.superTypeIds && spec.superTypeIds.length > 0) {
    if (item.superTypeId == null || !spec.superTypeIds.includes(item.superTypeId)) return false
  }

  // Types précis
  if (spec.typeIds && spec.typeIds.length > 0) {
    if (item.typeId == null || !spec.typeIds.includes(item.typeId)) return false
  }

  // Item sets
  if (spec.itemSetIds && spec.itemSetIds.length > 0) {
    if (item.itemSetId == null || !spec.itemSetIds.includes(item.itemSetId)) return false
  }

  // Drop monsters (match "au moins un des monsterIds est dans dropMonsterIds")
  if (spec.dropMonsterIds && spec.dropMonsterIds.length > 0) {
    const drops = item.dropMonsterIds ?? []
    if (!drops.some((id) => spec.dropMonsterIds!.includes(id))) return false
  }

  // Contraintes de stats
  if (spec.requires && spec.requires.length > 0) {
    for (const req of spec.requires) {
      const v = item.statsByCharId[req.characteristicId] ?? 0
      if (req.minValue != null && v < req.minValue) return false
      if (req.maxValue != null && v > req.maxValue) return false
    }
  }

  // Équipabilité : si contexte fourni, on rejette les items dont le critère
  // est explicitement failed. Les "unknown" passent (on n'a pas assez d'info).
  if (spec.equippableFor) {
    const ctx: CriterionContext = {
      ...spec.equippableFor,
      occupiedPositions: spec.equippableFor.occupiedPositions
        ? new Set(spec.equippableFor.occupiedPositions)
        : undefined,
    }
    const status: CriterionStatus = evaluateCriterion(item.criterions, ctx)
    if (status === 'failed') return false
  }

  return true
}

// ---------- Score / tri ----------

type Scored = ItemWithStats & { score?: number }

function annotateScore(items: ItemWithStats[], sort: SortSpec | undefined): Scored[] {
  if (!sort || sort.by !== 'objective') return items as Scored[]
  return items.map((it) => ({
    ...it,
    score: computeObjectiveScore(it, sort.weights),
  }))
}

function computeObjectiveScore(
  item: ItemWithStats,
  weights: Array<{ characteristicId: number; weight: number }>,
): number {
  let score = 0
  for (const w of weights) {
    score += (item.statsByCharId[w.characteristicId] ?? 0) * w.weight
  }
  return score
}

function sortInPlace(items: Scored[], sort: SortSpec | undefined): void {
  if (!sort) {
    // Tri par défaut : niveau desc (le plus fréquemment voulu)
    items.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))
    return
  }
  const dirMul = sort.dir === 'asc' ? 1 : -1
  switch (sort.by) {
    case 'level':
      items.sort((a, b) => dirMul * (a.level - b.level) || a.name.localeCompare(b.name))
      break
    case 'name':
      items.sort((a, b) => dirMul * a.name.localeCompare(b.name))
      break
    case 'stat': {
      const c = sort.characteristicId
      items.sort(
        (a, b) =>
          dirMul * ((a.statsByCharId[c] ?? 0) - (b.statsByCharId[c] ?? 0)) ||
          a.name.localeCompare(b.name),
      )
      break
    }
    case 'objective':
      items.sort(
        (a, b) => dirMul * ((a.score ?? 0) - (b.score ?? 0)) || a.name.localeCompare(b.name),
      )
      break
  }
}

// ---------- Enrichissement : Item → ItemWithStats ----------

/**
 * Transforme un `Item` Dexie brut en `ItemWithStats` prêt à être consommé par
 * `filterItems`. Précompute `statsByCharId` via la même logique que
 * `aggregate.ts::accumulateEffects` (max(|from|, |to|) * sign).
 */
export function enrichItem(item: Item, effectsById: Map<number, Effect>): ItemWithStats {
  const raw = item.raw as Record<string, unknown> | undefined
  const rawEffects = (raw?.effects as RawItemEffect[] | undefined) ?? []
  const criterions = (raw?.criterions as string | undefined) ?? undefined

  const statsByCharId: Record<number, number> = {}
  for (const e of rawEffects) {
    const ef = e.effectId != null ? effectsById.get(e.effectId) : undefined
    // Filtre miroir d'`aggregate.ts::accumulateEffects` : les effets d'arme
    // offensifs (category=2) ne sont pas des bonus de stat.
    if (ef?.category === 2) continue
    const charId = e.characteristic ?? ef?.characteristic
    if (charId == null || charId <= 0) continue
    const amount = Math.max(Math.abs(e.from ?? 0), Math.abs(e.to ?? 0))
    if (amount === 0) continue
    const sign = inferEffectSign(ef)
    statsByCharId[charId] = (statsByCharId[charId] ?? 0) + amount * sign
  }

  return {
    id: item.id,
    name: item.name ?? `Item #${item.id}`,
    level: item.level ?? 0,
    superTypeId: item.superTypeId,
    typeId: item.typeId,
    itemSetId: item.itemSetId,
    dropMonsterIds: item.dropMonsterIds,
    criterions,
    statsByCharId,
  }
}
