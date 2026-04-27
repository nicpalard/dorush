// URL locale pour le rendu HD d'un monstre (pré-fetch au sync, stocké comme
// Blob dans IndexedDB `monsterImages`).
//
// Optim clé : cache module-level des ObjectURL (un seul par monstre, jamais
// révoqué). La ressource est immuable après première sync, donc la
// réactivité `useLiveQuery` est inutile et coûteuse à l'échelle de ~60
// cartes × 6 miniatures.
//
// Consequence : si on re-sync et qu'un Blob change, il faut un refresh pour
// voir le nouveau (acceptable vu la stratégie dump-first).

import { useEffect, useState } from 'react'
import { db } from '@/db/schema'

const urlCache = new Map<number, string>()
// Promesses en cours pour dédupliquer les concurrent accès sur le même id.
const inflight = new Map<number, Promise<string | undefined>>()

async function loadMonsterUrl(id: number): Promise<string | undefined> {
  const cached = urlCache.get(id)
  if (cached) return cached
  const pending = inflight.get(id)
  if (pending) return pending

  const promise = (async () => {
    const row = await db.monsterImages.get(id)
    if (!row?.blob) return undefined
    const url = URL.createObjectURL(row.blob)
    urlCache.set(id, url)
    return url
  })()
  inflight.set(id, promise)
  try {
    return await promise
  } finally {
    inflight.delete(id)
  }
}

/** Accès synchrone au cache — retourne l'URL si déjà résolue, sinon undefined.
 *  Pour éviter une resolution async dans les listes où on peut se contenter
 *  du fallback sprite tant que pas chargé. */
export function peekMonsterImageUrl(id: number | undefined): string | undefined {
  return typeof id === 'number' ? urlCache.get(id) : undefined
}

/** Hook : retourne l'URL locale (Blob) ou le `fallback` passé (sprite gfxId
 *  DofusDB typiquement). Déclenche un state update une seule fois quand le
 *  blob est résolu — aucune re-subscription live-query par instance. */
export function useMonsterImageUrl(
  id: number | undefined,
  fallback?: string,
): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() =>
    typeof id === 'number' ? urlCache.get(id) : undefined,
  )

  useEffect(() => {
    if (typeof id !== 'number') {
      setUrl(undefined)
      return
    }
    const cached = urlCache.get(id)
    if (cached) {
      setUrl(cached)
      return
    }
    let cancelled = false
    void loadMonsterUrl(id).then((resolved) => {
      if (!cancelled) setUrl(resolved)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  return url ?? fallback
}
