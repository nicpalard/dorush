// Niveau d'un stuff = max du niveau des items équipés.
//
// Pas de stockage : le niveau est dérivé à la volée à partir des items.

import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item, type Stuff } from '@/db/schema'

/** Pure : items déjà chargés en map. Renvoie 0 si aucun item équipé. */
export function effectiveStuffLevel(
  stuff: Stuff | undefined,
  itemsById: Map<number, Item>,
): number {
  if (!stuff) return 0
  let max = 0
  for (const v of Object.values(stuff.slots)) {
    if (typeof v !== 'number') continue
    const lvl = itemsById.get(v)?.level ?? 0
    if (lvl > max) max = lvl
  }
  return max
}

/** Hook live : recalcule quand les items équipés changent. */
export function useEffectiveStuffLevel(stuff: Stuff | undefined): number {
  const slotsKey = JSON.stringify(stuff?.slots ?? {})
  return useLiveQuery(
    async () => {
      if (!stuff) return 0
      const equippedIds = Object.values(stuff.slots).filter(
        (n): n is number => typeof n === 'number',
      )
      if (equippedIds.length === 0) return 0
      const items = await db.items.where('id').anyOf(equippedIds).toArray()
      return effectiveStuffLevel(stuff, new Map(items.map((it) => [it.id, it])))
    },
    [slotsKey],
    0,
  )
}
