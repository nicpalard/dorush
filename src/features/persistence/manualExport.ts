// Fallback pour les browsers sans File System Access API (Firefox) :
// export d'un JSON via téléchargement, import depuis un file picker.

import { db } from '@/db/schema'
import { RESOURCES, tableFor } from '@/features/sync/resources'
import { getPersistStatus, writeResourceJson } from './serverStore'
import type { PersistedResource } from './serverStore'

function download(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export async function exportResourceJson(resourceKey: string): Promise<void> {
  const spec = RESOURCES.find((r) => r.key === resourceKey)
  if (!spec) throw new Error(`Ressource inconnue : ${resourceKey}`)
  const table = tableFor(spec)
  const data = await table.toArray()
  const payload: PersistedResource = {
    resource: resourceKey,
    exportedAt: new Date().toISOString(),
    count: data.length,
    data,
  }
  download(`${resourceKey}.json`, JSON.stringify(payload))
}

/**
 * Écrit tous les JSONs non vides vers ./data/ via le plugin Vite.
 * Retourne un rapport par ressource (écrit / skippé / erreur).
 */
export async function exportAllToDisk(
  onProgress?: (p: { resource: string; done: boolean; wrote: boolean; error?: string }) => void,
): Promise<{ wrote: number; skipped: number; failed: number }> {
  const status = await getPersistStatus(true)
  if (!status.enabled) {
    throw new Error('Plugin data-persist injoignable — es-tu bien en npm run dev ?')
  }
  let wrote = 0
  let skipped = 0
  let failed = 0
  for (const spec of RESOURCES) {
    const table = tableFor(spec)
    const count = await table.count()
    if (count === 0) {
      skipped += 1
      onProgress?.({ resource: spec.key, done: true, wrote: false })
      continue
    }
    try {
      const data = await table.toArray()
      await writeResourceJson(spec.key, data)
      await db.syncMeta.update(spec.key, { lastPersistAt: Date.now() })
      wrote += 1
      onProgress?.({ resource: spec.key, done: true, wrote: true })
    } catch (err) {
      failed += 1
      onProgress?.({
        resource: spec.key,
        done: true,
        wrote: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return { wrote, skipped, failed }
}

/**
 * Télécharge tous les JSONs non vides comme fichiers séparés (fallback sans plugin).
 * Le navigateur va t'autoriser/bloquer les downloads multiples — autorise-les si prompt.
 */
export async function downloadAllAsJson(
  onProgress?: (p: { resource: string; done: boolean; skipped: boolean }) => void,
): Promise<{ downloaded: number; skipped: number }> {
  let downloaded = 0
  let skipped = 0
  for (const spec of RESOURCES) {
    const table = tableFor(spec)
    const count = await table.count()
    if (count === 0) {
      skipped += 1
      onProgress?.({ resource: spec.key, done: true, skipped: true })
      continue
    }
    await exportResourceJson(spec.key)
    downloaded += 1
    onProgress?.({ resource: spec.key, done: true, skipped: false })
    // Petit délai entre les téléchargements pour ne pas se faire bloquer par le navigateur
    await new Promise((r) => setTimeout(r, 150))
  }
  return { downloaded, skipped }
}

export async function importResourceJson(file: File): Promise<{ resource: string; count: number }> {
  const text = await file.text()
  const payload = JSON.parse(text) as PersistedResource
  const spec = RESOURCES.find((r) => r.key === payload.resource)
  if (!spec) throw new Error(`Ressource du fichier inconnue : ${payload.resource}`)
  const table = tableFor(spec)
  const rows = Array.isArray(payload.data) ? (payload.data as unknown[]) : []
  await table.bulkPut(rows as never)
  await db.syncMeta.put({
    resource: payload.resource,
    lastFullSyncAt: new Date(payload.exportedAt).getTime() || Date.now(),
    total: payload.count,
    fetched: payload.count,
  })
  return { resource: payload.resource, count: rows.length }
}
