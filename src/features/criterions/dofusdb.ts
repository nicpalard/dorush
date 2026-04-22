// Résolution des criterions via l'endpoint officiel DofusDB :
//   GET https://api.dofusdb.fr/criterion/<criterion_url_encoded>?lang=fr
// Retourne une structure tokenisée, ex:
//   "CP<12|CM<6"  →  [["PA < ","12"],"|",["PM < ","6"]]
//   "HA=50&HS=3383" →  [["Succès obtenu ", {achievement...}], "&", ...]
//
// On cache en Dexie (criterionReadables) pour éviter de re-fetch le même criterion
// (ils se répètent beaucoup sur les drops et items).

import { db } from '@/db/schema'
import { DOFUSDB_BASE } from '@/api/dofusdb/client'

const inflight = new Map<string, Promise<unknown>>()

/** Cache mémoire immédiat + fallback Dexie + fetch DofusDB. */
export async function getReadableCriterion(criterion: string): Promise<unknown> {
  const key = criterion.trim()
  if (!key) return null

  // 1. Dexie cache
  const cached = await db.criterionReadables.get(key).catch(() => undefined)
  if (cached) return cached.data

  // 2. Dédup des requêtes concurrentes pour le même criterion
  const existing = inflight.get(key)
  if (existing) return existing

  const promise = (async () => {
    try {
      const res = await fetch(
        `${DOFUSDB_BASE}/criterion/${encodeURIComponent(key)}?lang=fr`,
        { headers: { Accept: 'application/json' } },
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      await db.criterionReadables.put({
        criterion: key,
        data,
        fetchedAt: Date.now(),
      })
      return data
    } catch (err) {
      console.warn(`[criterion] échec fetch "${key}" :`, err)
      return null
    } finally {
      inflight.delete(key)
    }
  })()

  inflight.set(key, promise)
  return promise
}

/** Pré-charge plusieurs criterions en parallèle (utile avant d'afficher une liste). */
export async function preloadCriterions(criterions: Iterable<string>): Promise<void> {
  const uniq = [...new Set([...criterions].filter(Boolean))]
  await Promise.all(uniq.map((c) => getReadableCriterion(c)))
}
