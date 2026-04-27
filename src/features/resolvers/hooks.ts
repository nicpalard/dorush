// Hooks pour résoudre des IDs DofusDB vers leurs entités (via Dexie live queries).

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

export function useMonster(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.monsters.get(id) : undefined),
    [id],
  )
}

export function useMonsters(ids: number[] | undefined) {
  const key = ids?.join(',') ?? ''
  return useLiveQuery(
    async () => {
      if (!ids || ids.length === 0) return []
      const rows = await db.monsters.where('id').anyOf(ids).toArray()
      const byId = new Map(rows.map((m) => [m.id, m]))
      return ids.map((i) => byId.get(i)).filter((x): x is NonNullable<typeof x> => x != null)
    },
    [key],
    [],
  )
}

export function useItem(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.items.get(id) : undefined),
    [id],
  )
}

export function useItems(ids: number[] | undefined) {
  const key = ids?.join(',') ?? ''
  return useLiveQuery(
    async () => {
      if (!ids || ids.length === 0) return []
      const rows = await db.items.where('id').anyOf(ids).toArray()
      const byId = new Map(rows.map((it) => [it.id, it]))
      return ids.map((i) => byId.get(i)).filter((x): x is NonNullable<typeof x> => x != null)
    },
    [key],
    [],
  )
}

export function useItemType(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.itemTypes.get(id) : undefined),
    [id],
  )
}

export function useMonsterRace(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.monsterRaces.get(id) : undefined),
    [id],
  )
}

export function useSubArea(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.subareas.get(id) : undefined),
    [id],
  )
}

export function useSubAreas(ids: number[] | undefined) {
  const key = ids?.join(',') ?? ''
  return useLiveQuery(
    async () => {
      if (!ids || ids.length === 0) return []
      const rows = await db.subareas.where('id').anyOf(ids).toArray()
      const byId = new Map(rows.map((s) => [s.id, s]))
      return ids.map((i) => byId.get(i)).filter((x): x is NonNullable<typeof x> => x != null)
    },
    [key],
    [],
  )
}

export function useSpells(ids: number[] | undefined) {
  const key = ids?.join(',') ?? ''
  return useLiveQuery(
    async () => {
      if (!ids || ids.length === 0) return []
      const rows = await db.spells.where('id').anyOf(ids).toArray()
      const byId = new Map(rows.map((s) => [s.id, s]))
      return ids.map((i) => byId.get(i)).filter((x): x is NonNullable<typeof x> => x != null)
    },
    [key],
    [],
  )
}

export function useSpell(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.spells.get(id) : undefined),
    [id],
  )
}

export function useSpellLevels(spellId: number | undefined) {
  return useLiveQuery(
    async () => {
      if (typeof spellId !== 'number') return []
      const levels = await db.spellLevels.where('spellId').equals(spellId).toArray()
      levels.sort((a, b) => (a.grade ?? 0) - (b.grade ?? 0))
      return levels
    },
    [spellId],
    [],
  )
}

export function useDungeon(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.dungeons.get(id) : undefined),
    [id],
  )
}

/** Récompenses liées à un succès (items/kamas/xp/titres/…). */
export function useAchievementRewards(achievementId: number | undefined) {
  return useLiveQuery(
    async () => {
      if (achievementId == null) return []
      return db.achievementRewards.where('achievementId').equals(achievementId).toArray()
    },
    [achievementId],
    [],
  )
}

export function useItemSet(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.itemSets.get(id) : undefined),
    [id],
  )
}

export function useBreed(id: number | undefined) {
  return useLiveQuery(
    () => (typeof id === 'number' ? db.breeds.get(id) : undefined),
    [id],
  )
}

export function useBreeds() {
  return useLiveQuery(() => db.breeds.orderBy('id').toArray(), [], [])
}

/**
 * Map des boss par ID (tous les monstres marqués `isBoss`).
 * Utile pour retrouver rapidement le boss d'un donjon à partir de ses monsterIds.
 */
export function useBossMap() {
  return useLiveQuery(
    async () => {
      const all = await db.monsters.where('isBoss').equals(1).toArray().catch(() => [])
      // Fallback si l'index booleen pose pb : filter à la main
      if (all.length === 0) {
        const fallback = await db.monsters.filter((m) => m.isBoss === true).toArray()
        return new Map(fallback.map((m) => [m.id, m]))
      }
      return new Map(all.map((m) => [m.id, m]))
    },
    [],
    new Map<number, import('@/db/schema').Monster>(),
  )
}

/** Retrouve le boss d'un donjon parmi ses monstres. */
export function useDungeonBoss(dungeonMonsterIds: number[] | undefined) {
  const monsters = useMonsters(dungeonMonsterIds)
  return monsters?.find((m) => m.isBoss === true) ?? monsters?.[monsters.length - 1]
}

/**
 * Succès liés à un donjon.
 *
 * Stratégie par subarea : on considère qu'un succès "appartient" à un donjon
 * si un de ses objectives cible (via `EM>X`) un monstre dont une des subareas
 * recoupe la subarea du donjon. Ça rattrape tous les succès sur les mobs de la
 * crypte (y compris ceux sans flag `d` dans le criterion).
 *
 * Fallback sur `dungeonMonsterIds` si le donjon n'a pas de subareaId.
 *
 * **Méta-succès** : on enrichit ensuite la liste avec les succès agrégés
 * (`needsAchievementIds.length > 0`) dont *toutes* les dépendances tombent
 * dans le pool atomique trouvé. Règle stricte : un méta cross-donjon n'est
 * jamais surfacé dans aucun des donjons individuels (évite le bruit). Les
 * métas sont concaténés à la fin, identifiables côté consommateur via
 * `needsAchievementIds`.
 */
export function useDungeonAchievements(dungeon: {
  monsterIds?: number[]
  subareaId?: number
} | undefined) {
  const subareaId = dungeon?.subareaId
  const monsterIdsKey = (dungeon?.monsterIds ?? []).join(',')
  return useLiveQuery(
    async () => {
      // 1. Résoudre l'ensemble des monstres "du donjon" au sens large.
      let candidateMonsterIds: number[] = []
      if (subareaId != null) {
        const monsters = await db.monsters
          .where('subareaIds')
          .equals(subareaId)
          .toArray()
          .catch(() => [])
        candidateMonsterIds = monsters.map((m) => m.id)
      }
      // Toujours inclure les monstres listés dans le donjon, au cas où la
      // subarea soit absente ou incomplète.
      for (const id of dungeon?.monsterIds ?? []) {
        if (!candidateMonsterIds.includes(id)) candidateMonsterIds.push(id)
      }
      if (candidateMonsterIds.length === 0) return []

      // 2. Objectives qui ciblent un de ces monstres (sans exiger le flag `d`).
      const objs = await db.achievementObjectives
        .where('monsterRefs')
        .anyOf(candidateMonsterIds)
        .toArray()

      const atomicIds = [
        ...new Set(
          objs.map((o) => o.achievementId).filter((x): x is number => x != null),
        ),
      ]
      if (atomicIds.length === 0) return []

      const atomicAchs = await db.achievements.where('id').anyOf(atomicIds).toArray()
      atomicAchs.sort(
        (a, b) => (b.points ?? 0) - (a.points ?? 0) || (b.level ?? 0) - (a.level ?? 0),
      )

      // 3. Méta-succès — uniquement ceux dont *toutes* les deps appartiennent
      //    au pool atomique. Indexé sur `*needsAchievementIds`, donc anyOf est
      //    rapide ; le filtre subset post-query est en O(deps × atomicIds.size).
      //    ⚠ `anyOf` sur un index multi-entry renvoie la *même* row une fois
      //    par clé qui match : un méta avec 3 deps toutes présentes apparaît
      //    3 fois. On dédupe par id avant le filtre.
      const atomicSet = new Set(atomicIds)
      const metaCandidatesRaw = await db.achievements
        .where('needsAchievementIds')
        .anyOf(atomicIds)
        .toArray()
        .catch(() => [])
      const metaCandidatesById = new Map<number, (typeof metaCandidatesRaw)[number]>()
      for (const m of metaCandidatesRaw) metaCandidatesById.set(m.id, m)
      const metas = [...metaCandidatesById.values()].filter((m) => {
        const needs = m.needsAchievementIds
        // Doit avoir au moins 1 dep ET toutes les deps doivent être dans le pool.
        if (!needs || needs.length === 0) return false
        // Évite de retourner un méta déjà présent dans les atomiques.
        if (atomicSet.has(m.id)) return false
        return needs.every((id) => atomicSet.has(id))
      })
      metas.sort((a, b) => (b.points ?? 0) - (a.points ?? 0) || (b.level ?? 0) - (a.level ?? 0))

      return [...atomicAchs, ...metas]
    },
    [subareaId, monsterIdsKey],
    [],
  )
}
