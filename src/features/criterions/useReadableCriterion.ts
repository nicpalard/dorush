import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { getReadableCriterion } from './dofusdb'

/**
 * Retourne les tokens du criterion résolu par DofusDB.
 * Tire depuis le cache Dexie en live, et déclenche un fetch async si absent.
 */
export function useReadableCriterion(criterion: string | undefined | null): unknown {
  const key = (criterion ?? '').trim()
  const cached = useLiveQuery(
    () => (key ? db.criterionReadables.get(key) : undefined),
    [key],
  )
  const [fetched, setFetched] = useState<unknown>(null)

  useEffect(() => {
    if (!key) {
      setFetched(null)
      return
    }
    if (cached?.data !== undefined) {
      setFetched(cached.data)
      return
    }
    let cancelled = false
    void getReadableCriterion(key).then((data) => {
      if (!cancelled) setFetched(data)
    })
    return () => {
      cancelled = true
    }
  }, [key, cached?.data])

  return cached?.data ?? fetched
}
