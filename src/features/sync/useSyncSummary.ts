import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

export function useSyncSummary() {
  const monsters = useLiveQuery(() => db.monsters.count(), [], 0) ?? 0
  const items = useLiveQuery(() => db.items.count(), [], 0) ?? 0
  const dungeons = useLiveQuery(() => db.dungeons.count(), [], 0) ?? 0
  const routes = useLiveQuery(() => db.routes.count(), [], 0) ?? 0
  return { monsters, items, dungeons, routes }
}
