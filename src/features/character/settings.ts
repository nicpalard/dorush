// Réglages du personnage joueur, persistés dans le kvStore Dexie.
// Un seul "perso actif" pour l'instant, utilisé pour les calculs de rewards
// (XP/kamas), de scaling, et plus tard pour filtrer les succès déjà faits.

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

export interface CharacterSettings {
  level: number          // niveau actuel, 1-200
  breedId?: number       // classe jouée (optionnel)
}

const KEY = 'character.settings'
const DEFAULT: CharacterSettings = { level: 200 }

export async function getCharacterSettings(): Promise<CharacterSettings> {
  const entry = await db.kvStore.get(KEY)
  if (!entry) return DEFAULT
  const v = entry.value as Partial<CharacterSettings> | null
  return {
    level: clampLevel((v?.level as number | undefined) ?? DEFAULT.level),
    breedId: v?.breedId as number | undefined,
  }
}

export async function setCharacterSettings(patch: Partial<CharacterSettings>): Promise<void> {
  const current = await getCharacterSettings()
  const next: CharacterSettings = {
    ...current,
    ...patch,
    level: clampLevel(patch.level ?? current.level),
  }
  await db.kvStore.put({ key: KEY, value: next })
}

function clampLevel(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT.level
  return Math.max(1, Math.min(200, Math.floor(n)))
}

/** Hook live : re-render quand les réglages changent. */
export function useCharacterSettings(): CharacterSettings {
  const entry = useLiveQuery(() => db.kvStore.get(KEY), [])
  const v = entry?.value as Partial<CharacterSettings> | null | undefined
  if (!v) return DEFAULT
  return {
    level: clampLevel((v.level as number | undefined) ?? DEFAULT.level),
    breedId: v.breedId as number | undefined,
  }
}

/** Shortcut : niveau courant uniquement. */
export function useCharacterLevel(): number {
  return useCharacterSettings().level
}
