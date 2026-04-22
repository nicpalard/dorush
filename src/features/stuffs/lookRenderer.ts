// Avatar Dofus rendu via le renderer DofusDB.
//
// Pipeline :
//   1. POST/GET sur https://api.dofusdb.fr/look?breedId=X&sexe=f&itemIds[]=...
//      → renvoie une chaîne base64 signée par le backend DofusDB
//   2. Hex-encode cette chaîne
//   3. URL finale : https://renderer.dofusdb.fr/kool/{hex}/full/1/{W}_{H}.png
//
// La signature est opaque : on ne peut pas la reconstruire côté client, il
// faut passer par l'endpoint /look. On cache le résultat dans `kvStore` pour
// éviter de refetch à chaque render.

import { useEffect, useMemo, useState } from 'react'
import { db, type Stuff } from '@/db/schema'
import { SLOT_POSITION, type StuffSlotId } from '@/features/stuffs/slots'

const LOOK_ENDPOINT = 'https://api.dofusdb.fr/look'
const RENDERER_BASE = 'https://renderer.dofusdb.fr/kool'

export interface LookSpec {
  breedId: number
  sexe: 'm' | 'f'
  itemIds: number[]
}

/** Hex-encode ASCII/base64 string (renderer attend le base64 encodé en hex). */
function toHex(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    out += s.charCodeAt(i).toString(16).padStart(2, '0')
  }
  return out
}

/** Clé stable pour le cache kv. */
function cacheKey(spec: LookSpec): string {
  const ids = [...spec.itemIds].sort((a, b) => a - b).join(',')
  return `look:${spec.breedId}:${spec.sexe}:${ids}`
}

/** Récupère (ou fetch+cache) la signature pour un look donné. */
export async function fetchSignedLook(spec: LookSpec): Promise<string> {
  const key = cacheKey(spec)
  const hit = await db.kvStore.get(key)
  if (hit && typeof hit.value === 'string' && hit.value.length > 0) {
    return hit.value
  }

  const params = new URLSearchParams()
  params.set('breedId', String(spec.breedId))
  params.set('sexe', spec.sexe)
  for (const id of spec.itemIds) params.append('itemIds[]', String(id))
  params.set('lang', 'fr')

  const res = await fetch(`${LOOK_ENDPOINT}?${params.toString()}`)
  if (!res.ok) throw new Error(`look endpoint: ${res.status}`)
  const body = await res.text()
  // L'endpoint renvoie la string entre guillemets ("abc=") → strip.
  const signed = body.trim().replace(/^"|"$/g, '')
  if (!signed) throw new Error('look endpoint: empty signature')

  await db.kvStore.put({ key, value: signed })
  return signed
}

export function buildRendererUrl(
  signed: string,
  size: number = 600,
): string {
  const hex = toHex(signed)
  return `${RENDERER_BASE}/${hex}/full/1/${size}_${size}.png`
}

/** Tous les slots d'un stuff (triés par position canonique) qui contiennent
 *  un itemId résolu. Utilisé pour construire la liste pour l'endpoint /look. */
function stuffItemIds(stuff: Stuff): number[] {
  const slots = Object.keys(stuff.slots) as StuffSlotId[]
  slots.sort((a, b) => (SLOT_POSITION[a] ?? 99) - (SLOT_POSITION[b] ?? 99))
  const ids: number[] = []
  for (const s of slots) {
    const v = stuff.slots[s]
    if (typeof v === 'number') ids.push(v)
  }
  return ids
}

/** Hook : renvoie l'URL du render pour un stuff, ou null si pas assez d'info.
 *
 *  `fallbackBreedId` est utilisé quand le stuff n'a pas de `renderBreedId`
 *  explicite (ex: 1 par défaut sur la page /stuffs, dernière classe choisie
 *  dans la timeline pour les actions equip-stuff). */
export function useStuffRenderUrl(
  stuff: Stuff,
  size: number = 600,
  opts: { fallbackBreedId?: number; overrideBreedId?: number } = {},
): string | null {
  const itemIds = useMemo(() => stuffItemIds(stuff), [stuff])
  const breedId = opts.overrideBreedId ?? stuff.renderBreedId ?? opts.fallbackBreedId
  const sexe: 'm' | 'f' = stuff.renderSexe ?? 'f'
  const key = breedId != null ? `${breedId}:${sexe}:${itemIds.join(',')}` : null

  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    if (breedId == null || itemIds.length === 0) {
      setUrl(null)
      return
    }
    fetchSignedLook({ breedId, sexe, itemIds })
      .then((signed) => {
        if (!cancelled) setUrl(buildRendererUrl(signed, size))
      })
      .catch(() => {
        if (!cancelled) setUrl(null)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size])

  return url
}
