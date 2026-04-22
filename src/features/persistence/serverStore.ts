// Persistance côté client via le plugin Vite dev server (/api/data).
// Écrit/lit des JSONs sur disque dans ./data/ du projet.
// Remplace l'approche File System Access API (qui nécessitait Chrome + gesture user).

export interface PersistedResource<T = unknown> {
  resource: string
  exportedAt: string
  count: number
  data: T[]
}

export interface PersistStatus {
  enabled: boolean
  folder?: string
  resources: Array<{ key: string; size: number; modified: number }>
}

const API = '/api/data'

let cachedStatus: { status: PersistStatus; at: number } | null = null
const STATUS_TTL = 30_000

export async function getPersistStatus(force = false): Promise<PersistStatus> {
  if (!force && cachedStatus && Date.now() - cachedStatus.at < STATUS_TTL) {
    return cachedStatus.status
  }
  try {
    const res = await fetch(API, { method: 'GET' })
    if (!res.ok) {
      const s: PersistStatus = { enabled: false, resources: [] }
      cachedStatus = { status: s, at: Date.now() }
      return s
    }
    const body = (await res.json()) as PersistStatus
    cachedStatus = { status: body, at: Date.now() }
    return body
  } catch {
    const s: PersistStatus = { enabled: false, resources: [] }
    cachedStatus = { status: s, at: Date.now() }
    return s
  }
}

export function invalidateStatus(): void {
  cachedStatus = null
}

export async function writeResourceJson(
  resourceKey: string,
  data: unknown[],
): Promise<void> {
  const payload: PersistedResource = {
    resource: resourceKey,
    exportedAt: new Date().toISOString(),
    count: data.length,
    data,
  }
  const res = await fetch(`${API}/${encodeURIComponent(resourceKey)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    throw new Error(`Persist ${resourceKey} HTTP ${res.status}`)
  }
  invalidateStatus()
}

export async function readResourceJson<T = unknown>(
  resourceKey: string,
): Promise<PersistedResource<T> | null> {
  const res = await fetch(`${API}/${encodeURIComponent(resourceKey)}`, { method: 'GET' })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Read ${resourceKey} HTTP ${res.status}`)
  return (await res.json()) as PersistedResource<T>
}

export async function deleteResourceJson(resourceKey: string): Promise<void> {
  const res = await fetch(`${API}/${encodeURIComponent(resourceKey)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Delete ${resourceKey} HTTP ${res.status}`)
  invalidateStatus()
}
