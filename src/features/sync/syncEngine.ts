import { db } from '@/db/schema'
import { iteratePages } from '@/api/dofusdb/client'
import { RESOURCES, tableFor, type ResourceSpec } from './resources'
import { getPersistStatus, writeResourceJson } from '@/features/persistence/serverStore'

export interface SyncProgress {
  resource: string
  total: number
  fetched: number
  done: boolean
  error?: string
  phase?: 'fetch' | 'morph'
}

export type SyncProgressCallback = (progress: SyncProgress) => void

const PAGE_SIZE = 50
const MORPH_BATCH = 500

/** Si le serveur de persistance répond, écrit le contenu actuel de la table en JSON sur disque. */
async function persistResourceIfConfigured(spec: ResourceSpec): Promise<boolean> {
  try {
    const status = await getPersistStatus()
    if (!status.enabled) return false
    const table = tableFor(spec)
    const all = await table.toArray()
    await writeResourceJson(spec.key, all)
    await db.syncMeta.update(spec.key, { lastPersistAt: Date.now() })
    return true
  } catch (err) {
    console.warn(`[persist] ${spec.key} échec :`, err)
    return false
  }
}

/** Sync une ressource en paginant jusqu'à l'épuisement. */
export async function syncResource(
  spec: ResourceSpec,
  onProgress: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<void> {
  let fetched = 0
  let total = 0
  const table = tableFor(spec)

  try {
    for await (const { page } of iteratePages(spec.endpoint, { limit: PAGE_SIZE }, signal)) {
      total = page.total
      const rows = page.data.map((raw) => spec.getRow(raw as Record<string, unknown>))
      if (rows.length > 0) {
        await table.bulkPut(rows)
      }
      fetched += page.data.length
      onProgress({ resource: spec.key, total, fetched, done: false, phase: 'fetch' })
      if (signal?.aborted) break
    }
    await db.syncMeta.put({
      resource: spec.key,
      lastFullSyncAt: Date.now(),
      total,
      fetched,
    })
    // Auto-persist vers le dossier FSA si configuré
    await persistResourceIfConfigured(spec)
    onProgress({ resource: spec.key, total, fetched, done: true, phase: 'fetch' })
  } catch (err) {
    onProgress({
      resource: spec.key,
      total,
      fetched,
      done: true,
      error: err instanceof Error ? err.message : String(err),
      phase: 'fetch',
    })
    throw err
  }
}

/**
 * Ré-applique le mapping `getRow` sur tous les `raw` déjà stockés en base.
 * Aucun appel réseau — utile quand le code de transformation change mais que la
 * data brute est encore valide.
 */
export async function morphResource(
  spec: ResourceSpec,
  onProgress: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<void> {
  const table = tableFor(spec)
  const total = await table.count()
  let processed = 0
  let skipped = 0

  try {
    // Itération par batches via primaryKeys + get (stable et efficace)
    let offset = 0
    while (true) {
      if (signal?.aborted) return
      const batch = await table.offset(offset).limit(MORPH_BATCH).toArray()
      if (batch.length === 0) break

      const transformed: unknown[] = []
      for (const row of batch) {
        const r = row as Record<string, unknown>
        if (r.raw && typeof r.raw === 'object') {
          try {
            transformed.push(spec.getRow(r.raw as Record<string, unknown>))
          } catch {
            skipped += 1
          }
        } else {
          skipped += 1
        }
      }
      if (transformed.length > 0) {
        await table.bulkPut(transformed as never)
      }
      processed += batch.length
      onProgress({ resource: spec.key, total, fetched: processed, done: false, phase: 'morph' })
      offset += MORPH_BATCH
    }
    // Après un morph, les champs dénormalisés ont changé → on re-persiste aussi
    await persistResourceIfConfigured(spec)
    onProgress({
      resource: spec.key,
      total,
      fetched: processed,
      done: true,
      phase: 'morph',
      error: skipped > 0 ? `${skipped} sans raw` : undefined,
    })
  } catch (err) {
    onProgress({
      resource: spec.key,
      total,
      fetched: processed,
      done: true,
      error: err instanceof Error ? err.message : String(err),
      phase: 'morph',
    })
    throw err
  }
}

export async function morphAll(
  onProgress: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<void> {
  for (const spec of RESOURCES) {
    if (signal?.aborted) return
    await morphResource(spec, onProgress, signal)
  }
}

/** Sync séquentielle de toutes les ressources. */
export async function syncAll(
  onProgress: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<void> {
  for (const spec of RESOURCES) {
    if (signal?.aborted) return
    await syncResource(spec, onProgress, signal)
  }
}
