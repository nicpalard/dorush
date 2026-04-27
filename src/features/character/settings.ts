// Réglages du personnage joueur, persistés dans le kvStore Dexie.
// Un seul "perso actif" pour l'instant, utilisé pour les calculs de rewards
// (XP/kamas), de scaling, et plus tard pour filtrer les succès déjà faits.

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

export interface CharacterSettings {
  breedId?: number       // classe jouée (optionnel)
  /** Bonus % global d'XP (Almanax + zone hebdo + abo). Ex: 5 = +5 %. */
  xpBonus?: number
}

const KEY = 'character.settings'

function readSettings(v: Partial<CharacterSettings> | null | undefined): CharacterSettings {
  return {
    breedId: v?.breedId as number | undefined,
    xpBonus: clampNonNeg(v?.xpBonus as number | undefined),
  }
}

export async function getCharacterSettings(): Promise<CharacterSettings> {
  const entry = await db.kvStore.get(KEY)
  return readSettings(entry?.value as Partial<CharacterSettings> | null)
}

export async function setCharacterSettings(patch: Partial<CharacterSettings>): Promise<void> {
  const current = await getCharacterSettings()
  const next: CharacterSettings = readSettings({ ...current, ...patch })
  await db.kvStore.put({ key: KEY, value: next })
}

function clampNonNeg(n: number | undefined): number {
  if (n == null || !Number.isFinite(n) || n < 0) return 0
  return Math.floor(n)
}

/** Hook live : re-render quand les réglages changent. */
export function useCharacterSettings(): CharacterSettings {
  const entry = useLiveQuery(() => db.kvStore.get(KEY), [])
  return readSettings(entry?.value as Partial<CharacterSettings> | null)
}

/**
 * Niveau utilisé pour le calcul d'XP des succès. Toujours 200 (max) :
 * on affiche le potentiel max des récompenses, indépendamment du niveau
 * réel du perso (qui n'est plus stocké globalement).
 */
export const ACHIEVEMENT_REFERENCE_LEVEL = 200
