// Filtre "farmable en zone" : exclut les monstres qui n'apparaissent pas
// naturellement quand on farme une subarea (ils sont invoqués séparément,
// événementiels, scriptés, etc.).
//
// Exclusions :
//   - Boss de donjon (`isBoss`) — uniquement en salle de boss
//   - Monstres de quête (`isQuestMonster` ou race "Monstres de quête*") —
//     scriptés, ne pop pas en farm normal
//   - Archimonstres — apparitions aléatoires rares
//   - Avis de recherche (toutes variantes : standard, Frigost, Dimensions…)
//     — invoqués via parchemin
//   - Monstres événementiels (Nowel, Vulkania…) — fenêtres de farm fermées
//   - Poutchs — événementiels
//   - Mobs de l'Île de Pwâk — événement Pâques (chocolaterie), pas de farm
//
// Les noms de races/areas sont matchés en clair pour rester data-driven :
// si DofusDB renomme/réordonne, on suit.

import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Area, type Monster, type MonsterRace, type SubArea } from '@/db/schema'

const EXCLUDED_RACE_NAMES = [
  'Archimonstres',
  'Poutchs',
  'Monstres événementiels',
] as const
const EXCLUDED_RACE_NAME_PREFIXES = [
  'Avis de recherche',
  'Monstres de quête',
  'Monstres de Nowel',
  'Monstres de Vulkania',
  'Invocations',
] as const
const EXCLUDED_AREA_NAMES = ['Île de Pwâk'] as const

function nameMatches(
  name: string | undefined,
  exact: readonly string[],
  prefixes: readonly string[],
): boolean {
  if (!name) return false
  if (exact.includes(name as never)) return true
  return prefixes.some((p) => name.startsWith(p))
}

/**
 * Hook tout-en-un : renvoie un prédicat `isFarmable(monster)` qui consulte
 * les races et areas exclues en mémoire (hydratées via Dexie). Utiliser dans
 * tous les composants qui listent ou agrègent des mobs de zone.
 */
export function useIsMonsterFarmable(): (m: Monster) => boolean {
  const races = useLiveQuery(() => db.monsterRaces.toArray(), [], [] as MonsterRace[])
  const areas = useLiveQuery(() => db.areas.toArray(), [], [] as Area[])
  const subareas = useLiveQuery(() => db.subareas.toArray(), [], [] as SubArea[])

  return useMemo(() => {
    const excludedRaceIds = new Set<number>()
    for (const r of races ?? []) {
      if (nameMatches(r.name, EXCLUDED_RACE_NAMES, EXCLUDED_RACE_NAME_PREFIXES)) {
        excludedRaceIds.add(r.id)
      }
    }
    const excludedAreaIds = new Set<number>()
    for (const a of areas ?? []) {
      if (a.name && (EXCLUDED_AREA_NAMES as readonly string[]).includes(a.name)) {
        excludedAreaIds.add(a.id)
      }
    }
    const excludedSubareaIds = new Set<number>()
    for (const s of subareas ?? []) {
      if (s.areaId != null && excludedAreaIds.has(s.areaId)) {
        excludedSubareaIds.add(s.id)
      }
    }

    return (m: Monster): boolean => {
      if (m.isBoss) return false
      if (m.isQuestMonster) return false
      if (m.raceId != null && excludedRaceIds.has(m.raceId)) return false
      // Si le mob a au moins une subarea exclue → exclu globalement
      // (les mobs des îles événementielles n'ont pas vocation à être farmés).
      if (m.subareaIds?.some((sid) => excludedSubareaIds.has(sid))) return false
      return true
    }
  }, [races, areas, subareas])
}
