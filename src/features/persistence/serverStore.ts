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

// --------- API binaire (/api/blob) : sauvegarde disque des Blobs -----------
// Utilisé par monster-images pour que les rendus HD survivent à un clear du
// browser / fermeture éventuelle de DofusDB. Chaque blob = un fichier PNG
// dans ./data/<dir>/<id>.png.

const BLOB_API = '/api/blob'

/** True si le plugin dev est joignable — évite de balancer des PUT qui échouent. */
export async function isBlobStoreAvailable(): Promise<boolean> {
  return (await getPersistStatus()).enabled
}

/** Écrit un Blob PNG sur disque. No-op silencieux si le plugin n'est pas là. */
export async function writeBlobToDisk(
  dir: 'monster-images',
  id: number,
  blob: Blob,
): Promise<void> {
  const buf = await blob.arrayBuffer()
  const res = await fetch(`${BLOB_API}/${dir}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: buf,
  })
  if (!res.ok) throw new Error(`writeBlob ${dir}/${id} HTTP ${res.status}`)
}

/** Liste les ids de blobs présents sur disque pour un dossier donné. */
export async function listBlobIds(dir: 'monster-images'): Promise<number[]> {
  const res = await fetch(`${BLOB_API}/${dir}`, { method: 'GET' })
  if (!res.ok) throw new Error(`listBlobs ${dir} HTTP ${res.status}`)
  const body = (await res.json()) as { ids: number[] }
  return body.ids
}

/** Lit un Blob depuis le disque. Renvoie null si absent. */
export async function readBlobFromDisk(
  dir: 'monster-images',
  id: number,
): Promise<Blob | null> {
  const res = await fetch(`${BLOB_API}/${dir}/${id}`, { method: 'GET' })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`readBlob ${dir}/${id} HTTP ${res.status}`)
  return await res.blob()
}
