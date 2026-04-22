// Lit les JSONs du serveur de persistance et re-peuple IndexedDB.
// Utilisé au boot (si IDB vide) ou à la demande.

import { db } from '@/db/schema'
import { RESOURCES, tableFor } from '@/features/sync/resources'
import { getPersistStatus, readResourceJson } from './serverStore'

export interface HydrateReport {
  resource: string
  hydrated: number
  skipped: boolean
  reason?: string
}

export async function hydrateResource(
  resourceKey: string,
  { overwrite = false }: { overwrite?: boolean } = {},
): Promise<HydrateReport> {
  const spec = RESOURCES.find((r) => r.key === resourceKey)
  if (!spec) return { resource: resourceKey, hydrated: 0, skipped: true, reason: 'spec introuvable' }
  const table = tableFor(spec)

  const existing = await table.count()
  if (existing > 0 && !overwrite) {
    return { resource: resourceKey, hydrated: 0, skipped: true, reason: `${existing} déjà en base` }
  }

  const payload = await readResourceJson(resourceKey)
  if (!payload) return { resource: resourceKey, hydrated: 0, skipped: true, reason: 'fichier absent' }

  const rows = Array.isArray(payload.data) ? (payload.data as unknown[]) : []
  if (rows.length === 0) return { resource: resourceKey, hydrated: 0, skipped: true, reason: 'fichier vide' }

  await table.bulkPut(rows as never)
  await db.syncMeta.put({
    resource: resourceKey,
    lastFullSyncAt: new Date(payload.exportedAt).getTime() || Date.now(),
    total: payload.count,
    fetched: payload.count,
  })
  return { resource: resourceKey, hydrated: rows.length, skipped: false }
}

export async function hydrateAll(
  options: { overwrite?: boolean } = {},
): Promise<HydrateReport[]> {
  const status = await getPersistStatus(true)
  if (!status.enabled) return []
  const keysPresent = new Set(status.resources.map((r) => r.key))
  const reports: HydrateReport[] = []
  for (const spec of RESOURCES) {
    if (!keysPresent.has(spec.key)) continue
    reports.push(await hydrateResource(spec.key, options))
  }
  return reports
}

/** Au boot : hydrate silencieusement les ressources dont IDB est vide mais JSON présent. */
export async function autoHydrateOnBoot(): Promise<HydrateReport[] | null> {
  const status = await getPersistStatus(true)
  if (!status.enabled) return null
  const keysPresent = new Set(status.resources.map((r) => r.key))
  const reports: HydrateReport[] = []
  for (const spec of RESOURCES) {
    if (!keysPresent.has(spec.key)) continue
    const table = tableFor(spec)
    const count = await table.count()
    if (count === 0) {
      reports.push(await hydrateResource(spec.key))
    }
  }
  return reports.length > 0 ? reports : null
}
