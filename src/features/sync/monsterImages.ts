// Pré-génération et stockage local des rendus HD de monstres.
//
// Pipeline :
//   1. Monster.raw.look = string `{gfxId|sex|skin|angle}` (ex: `{4907|||130}`)
//   2. hex-encode la string en ASCII → `7b343930377c7c7c3133307d`
//   3. GET renderer.dofusdb.fr/look/{hex}/full/1/{size}_{size}.png
//   4. Store le Blob dans `db.monsterImages` (clé = monsterId)
//
// Pas de signature (endpoint /look/… publique sans auth, vs /kool/… qui
// nécessite un signed look pour les personnages). L'approche dump-first :
// on aspire une fois au sync, plus jamais besoin de taper DofusDB à l'affichage.
//
// Les consumers lisent via `useMonsterImageUrl(id)` → ObjectURL local,
// avec fallback sur `monster.img` (sprite gfxId bas-res) tant que la sync
// d'images n'a pas tourné.

import { db } from '@/db/schema'
import {
  getPersistStatus,
  listBlobIds,
  readBlobFromDisk,
  writeBlobToDisk,
} from '@/features/persistence/serverStore'
import type { SyncProgress, SyncProgressCallback } from './syncEngine'

const RENDERER_BASE = 'https://renderer.dofusdb.fr/look'
const DEFAULT_SIZE = 300
const RESOURCE_KEY = 'monster-images'
const CONCURRENCY = 6
const FETCH_TIMEOUT_MS = 20_000

/** Hex-encode ASCII (le renderer attend la look string encodée en hex). */
function hexEncode(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    out += s.charCodeAt(i).toString(16).padStart(2, '0')
  }
  return out
}

export function rendererUrl(look: string, size: number = DEFAULT_SIZE): string {
  return `${RENDERER_BASE}/${hexEncode(look)}/full/1/${size}_${size}.png`
}

/** Fetch + store un monstre (IndexedDB + disque si persist actif). */
async function fetchOne(id: number, look: string, persistToDisk: boolean): Promise<void> {
  // Timeout strict — certains renders se perdent côté serveur et bloquent la
  // connection ad vitam (4890/5082 pending observé IRL sans ça).
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS)
  let blob: Blob
  try {
    const res = await fetch(rendererUrl(look), { signal: ctl.signal })
    if (!res.ok) throw new Error(`renderer ${res.status} on ${look}`)
    blob = await res.blob()
  } finally {
    clearTimeout(timer)
  }
  await Promise.all([
    db.monsterImages.put({ id, blob }),
    persistToDisk
      ? writeBlobToDisk('monster-images', id, blob)
      : Promise.resolve(),
  ])
}

/** Worker simple : consomme une queue en parallèle jusqu'à épuisement.
 *  Le callback `worker` doit gérer ses propres erreurs pour pouvoir les
 *  compter côté appelant — le pool lui ne logge plus rien. */
async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  let idx = 0
  async function next(): Promise<void> {
    while (true) {
      if (signal?.aborted) return
      const myIdx = idx++
      if (myIdx >= items.length) return
      await worker(items[myIdx])
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => next()))
}

/**
 * Itère sur tous les monstres avec un `look`, fetch le render et store en local
 * (IndexedDB + `./data/monster-images/{id}.png` si le plugin dev est actif).
 * Skip les monstres déjà présents dans `db.monsterImages` (re-run idempotent).
 */
export async function syncMonsterImages(
  onProgress: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<void> {
  // `force` : ne se fie pas au cache 30s — après restart du dev server on
  // veut la valeur actuelle, pas celle d'avant restart.
  const persistToDisk = (await getPersistStatus(true)).enabled
  // Healthcheck de la route /api/blob — détecte le cas "plugin pas à jour"
  // (vite-plugins/*.ts ne HMR pas, besoin de restart `npm run dev`).
  let blobEndpointAlive = false
  if (persistToDisk) {
    try {
      const res = await fetch('/api/blob/monster-images', { method: 'GET' })
      blobEndpointAlive = res.ok
    } catch {
      blobEndpointAlive = false
    }
  }
  const willWriteDisk = persistToDisk && blobEndpointAlive
  console.log(
    `[monster-images] sync start · persistToDisk=${persistToDisk} blobEndpointAlive=${blobEndpointAlive} → writeDisk=${willWriteDisk}`,
  )
  if (persistToDisk && !blobEndpointAlive) {
    console.warn(
      '[monster-images] /api/blob injoignable — restart `npm run dev` requis pour charger les nouvelles routes du plugin dataPersist.',
    )
  }

  const monsters = await db.monsters.toArray()
  const withLook = monsters.filter((m) => typeof m.look === 'string' && m.look.length > 0)
  const existing = new Set(await db.monsterImages.toCollection().primaryKeys())
  const todo = withLook.filter((m) => !existing.has(m.id))

  const total = withLook.length
  let fetched = existing.size
  let errors = 0
  const errorSamples: string[] = []

  const emit = (partial: Partial<SyncProgress> = {}) =>
    onProgress({
      resource: RESOURCE_KEY,
      total,
      // Avance le compteur sur OK *et* KO pour que la barre termine à 100%
      // même si certains renders manquent serveur-side.
      fetched: fetched + errors,
      done: false,
      phase: 'fetch',
      error: errors > 0 ? `${errors} échec(s)` : undefined,
      ...partial,
    })

  emit()

  try {
    await runPool(
      todo,
      CONCURRENCY,
      async (m) => {
        if (signal?.aborted) return
        try {
          await fetchOne(m.id, m.look!, willWriteDisk)
          fetched += 1
        } catch (err) {
          errors += 1
          if (errorSamples.length < 5) {
            errorSamples.push(`${m.id}: ${(err as Error).message}`)
          }
        }
        emit()
      },
      signal,
    )
    await db.syncMeta.put({
      resource: RESOURCE_KEY,
      lastFullSyncAt: Date.now(),
      total,
      fetched,
    })
    onProgress({
      resource: RESOURCE_KEY,
      total,
      fetched: fetched + errors,
      done: true,
      phase: 'fetch',
      error:
        errors > 0
          ? `${errors} échec(s) · ${errorSamples.slice(0, 3).join(' · ')}`
          : undefined,
    })
  } catch (err) {
    onProgress({
      resource: RESOURCE_KEY,
      total,
      fetched: fetched + errors,
      done: true,
      error: err instanceof Error ? err.message : String(err),
      phase: 'fetch',
    })
    throw err
  }
}

/**
 * Dump IndexedDB → disque sans refetch : pour les Blobs déjà cachés en IDB
 * (ex: sync lancée avant l'ajout du pipe disque), les écrit sur disque.
 * Utile pour rattraper les images pré-existantes. Idempotent (skip ceux déjà
 * présents sur disque).
 */
export async function dumpMonsterImagesToDisk(
  onProgress?: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<{ written: number; skipped: number; errors: number }> {
  const status = await getPersistStatus(true)
  if (!status.enabled) {
    throw new Error('Plugin data-persist injoignable — restart `npm run dev` ?')
  }
  const onDisk = new Set(await listBlobIds('monster-images'))
  const all = await db.monsterImages.toArray()
  const todo = all.filter((row) => !onDisk.has(row.id))

  const total = all.length
  let written = onDisk.size
  let errors = 0
  const errorSamples: string[] = []

  const emit = (done = false) =>
    onProgress?.({
      resource: RESOURCE_KEY,
      total,
      fetched: written + errors,
      done,
      phase: 'fetch',
      error: errors > 0 ? `${errors} échec(s) · ${errorSamples.slice(0, 3).join(' · ')}` : undefined,
    })
  emit()

  await runPool(
    todo,
    CONCURRENCY,
    async (row) => {
      if (signal?.aborted) return
      try {
        await writeBlobToDisk('monster-images', row.id, row.blob)
        written += 1
      } catch (err) {
        errors += 1
        if (errorSamples.length < 5) errorSamples.push(`${row.id}: ${(err as Error).message}`)
      }
      emit()
    },
    signal,
  )
  emit(true)
  return { written: written - onDisk.size, skipped: onDisk.size, errors }
}

/**
 * Hydrate IndexedDB depuis `./data/monster-images/*.png`. Utilisé au boot
 * (ou manuellement) quand on arrive sur une machine vierge mais que le dump
 * disque est présent dans le repo. Skip les blobs déjà en IndexedDB.
 */
export async function hydrateMonsterImagesFromDisk(
  onProgress?: SyncProgressCallback,
  signal?: AbortSignal,
): Promise<{ hydrated: number; skipped: number }> {
  const status = await getPersistStatus()
  if (!status.enabled) return { hydrated: 0, skipped: 0 }

  const diskIds = await listBlobIds('monster-images')
  const existing = new Set(await db.monsterImages.toCollection().primaryKeys())
  const todo = diskIds.filter((id) => !existing.has(id))

  const total = diskIds.length
  let fetched = existing.size
  const emit = () =>
    onProgress?.({
      resource: RESOURCE_KEY,
      total,
      fetched,
      done: false,
      phase: 'fetch',
    })
  emit()

  let hydrated = 0
  await runPool(
    todo,
    CONCURRENCY,
    async (id) => {
      if (signal?.aborted) return
      const blob = await readBlobFromDisk('monster-images', id)
      if (blob) {
        await db.monsterImages.put({ id, blob })
        hydrated += 1
        fetched += 1
        emit()
      }
    },
    signal,
  )
  onProgress?.({ resource: RESOURCE_KEY, total, fetched, done: true, phase: 'fetch' })
  return { hydrated, skipped: existing.size }
}
