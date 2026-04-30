// Calcule la sagesse totale d'un stuff (base + parcho + items + panoplies).
// Pure / synchrone : prend en argument toutes les maps déjà chargées (items,
// effects, itemSets), pour pouvoir être appelée dans une boucle (ex: route
// walker qui calcule l'XP en propageant la sagesse du dernier stuff équipé).

import type { Effect, Item, ItemSet, Stuff } from '@/db/schema'
import { type RawItemEffect } from '@/features/items/effects'
import { CHAR_ID_OF, clampParcho } from '@/features/stuffs/stats'
import { accumulateEffects } from '@/features/stuffs/aggregate'

const WISDOM_CHAR_ID = CHAR_ID_OF.wisdom

/**
 * Sagesse totale du stuff = `base.wisdom + parcho.wisdom + items.wisdom`.
 * Les bonus de panoplies (≥ 2 items du même set) sont inclus dans la part
 * items, comme partout ailleurs dans l'app.
 */
export function computeStuffWisdom(
  stuff: Stuff,
  itemsById: Map<number, Item>,
  effectsById: Map<number, Effect>,
  itemSetsById: Map<number, ItemSet>,
): number {
  const equippedIds = Object.values(stuff.slots).filter(
    (n): n is number => typeof n === 'number',
  )
  const items = equippedIds
    .map((id) => itemsById.get(id))
    .filter((i): i is Item => !!i)

  const itemsByCharId: Record<number, number> = {}
  for (const item of items) {
    const rawEffects = (item.raw as { effects?: RawItemEffect[] } | undefined)?.effects
    accumulateEffects(itemsByCharId, rawEffects, effectsById)
  }

  // Panoplies actives. DofusDB encode "pas de panoplie" via `itemSetId = -1`
  // (ou 0) — on les filtre, sinon ces items sont aggrégés en une fausse pano.
  const setCounts = new Map<number, number>()
  for (const item of items) {
    if (item.itemSetId == null || item.itemSetId <= 0) continue
    setCounts.set(item.itemSetId, (setCounts.get(item.itemSetId) ?? 0) + 1)
  }
  for (const [setId, count] of setCounts) {
    if (count < 2) continue
    const set = itemSetsById.get(setId)
    if (!set) continue
    const tier = (set.raw as { effects?: RawItemEffect[][] } | undefined)?.effects?.[count - 1]
    accumulateEffects(itemsByCharId, tier, effectsById)
  }

  const base = Math.max(0, stuff.base?.wisdom ?? 0)
  const parcho = clampParcho(stuff.parcho?.wisdom ?? 0)
  const fromItems = itemsByCharId[WISDOM_CHAR_ID] ?? 0
  return base + parcho + fromItems
}
