// Hook React qui branche `filterItems` (pure) sur la base Dexie live.
//
// Sépare la charge d'I/O (lecture items + effets) du moteur de filtre, qui
// reste testable sans DOM via `filterItems(items, spec)`.

import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import {
  filterItems,
  enrichItem,
  type FilterResult,
  type ItemFilterSpec,
  type ItemWithStats,
} from './filterSpec'

/**
 * Filtre live les items de la base Dexie selon un `ItemFilterSpec`.
 * Se re-run automatiquement quand la table `items`, la table `effects` ou le
 * spec change.
 *
 * ⚠ Pour éviter des invalidations inutiles dues à l'identité des objets du
 * spec, on sérialise en JSON pour la clé de mémoïsation. Le spec est déjà
 * JSON-serializable par design.
 */
export function useItemsFilter(spec: ItemFilterSpec): FilterResult {
  const items = useLiveQuery(() => db.items.toArray(), [], [])
  const effects = useLiveQuery(() => db.effects.toArray(), [], [])

  const enriched = useMemo<ItemWithStats[]>(() => {
    const byId = new Map(effects.map((e) => [e.id, e]))
    return items.map((it) => enrichItem(it, byId))
  }, [items, effects])

  const specKey = useMemo(() => JSON.stringify(spec), [spec])

  return useMemo(
    () => filterItems(enriched, spec),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enriched, specKey],
  )
}
