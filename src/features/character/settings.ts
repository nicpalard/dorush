// Réglages du personnage joueur, persistés dans le kvStore Dexie.
// Un seul "perso actif" pour l'instant, utilisé pour les calculs de rewards
// (XP/kamas), de scaling, et plus tard pour filtrer les succès déjà faits.

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

/** Côté d'alignement DofusDB (champ `Ps`). */
export type AlignmentSide = 0 | 1 | 2 | 3 // 0=Neutre, 1=Bontarien, 2=Brakmarien, 3=Sufokien

/** Sexe DofusDB (champ `PS`). */
export type CharacterSex = 0 | 1 // 0=masculin, 1=féminin

export interface CharacterSettings {
  breedId?: number       // classe jouée — `PG` criterion
  /** Bonus % global d'XP (Almanax + zone hebdo + abo). Ex: 5 = +5 %. */
  xpBonus?: number
  /** Sexe — `PS` criterion (0=M, 1=F). */
  sex?: CharacterSex
  /** Côté d'alignement — `Ps` criterion (0=Neutre, 1=Bonta, 2=Brakmar, 3=Sufokia). */
  alignmentSide?: AlignmentSide
  /** Niveau d'alignement — `Pa` criterion (0-100). */
  alignmentLevel?: number
  /** Compte abonné — `PE` criterion. */
  subscribed?: boolean
  /** Niveaux de métier — `PJ` criterion. Clé = jobId DofusDB, valeur = niveau (0-200). */
  jobLevels?: Record<number, number>
}

const KEY = 'character.settings'

function readSettings(v: Partial<CharacterSettings> | null | undefined): CharacterSettings {
  return {
    breedId: v?.breedId as number | undefined,
    xpBonus: clampNonNeg(v?.xpBonus as number | undefined),
    sex: clampSex(v?.sex as number | undefined),
    alignmentSide: clampAlignmentSide(v?.alignmentSide as number | undefined),
    alignmentLevel: clampAlignmentLevel(v?.alignmentLevel as number | undefined),
    subscribed: typeof v?.subscribed === 'boolean' ? v.subscribed : undefined,
    jobLevels: readJobLevels(v?.jobLevels as Record<string | number, unknown> | undefined),
  }
}

function clampSex(n: number | undefined): CharacterSex | undefined {
  if (n === 0 || n === 1) return n
  return undefined
}

function clampAlignmentSide(n: number | undefined): AlignmentSide | undefined {
  if (n === 0 || n === 1 || n === 2 || n === 3) return n
  return undefined
}

function clampAlignmentLevel(n: number | undefined): number | undefined {
  if (n == null || !Number.isFinite(n)) return undefined
  return Math.max(0, Math.min(100, Math.floor(n)))
}

function readJobLevels(
  raw: Record<string | number, unknown> | undefined,
): Record<number, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const out: Record<number, number> = {}
  for (const [k, v] of Object.entries(raw)) {
    const id = Number(k)
    const lvl = Number(v)
    if (!Number.isFinite(id) || id <= 0) continue
    if (!Number.isFinite(lvl) || lvl <= 0) continue
    out[id] = Math.max(0, Math.min(200, Math.floor(lvl)))
  }
  return Object.keys(out).length > 0 ? out : undefined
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
