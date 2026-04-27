import { db, type DofusEntity, type MonsterDrop, type MonsterGrade } from '@/db/schema'
import { toFr } from '@/lib/i18n'
import { stripEntityPlaceholders } from '@/features/entities/placeholders'

type AnyRecord = Record<string, unknown>

export interface ResourceSpec {
  key: string
  endpoint: string
  table: string
  icon: string
  getRow: (raw: AnyRecord) => DofusEntity
}

function base(raw: AnyRecord): DofusEntity {
  // Certaines ressources DofusDB n'ont pas de champ `name` et utilisent
  // `shortName` / `longName` (ex: breeds = classes, spell-types).
  const rawName =
    toFr(raw.name as never) ??
    toFr(raw.shortName as never) ??
    toFr(raw.longName as never)
  return {
    id: Number(raw.id),
    slug: raw.slug as string | undefined,
    // Strip des placeholders `{{meta::text}}` → texte nu, au sync (UI reste
    // agnostique de cette syntaxe DofusDB).
    name: stripEntityPlaceholders(rawName),
    description: stripEntityPlaceholders(toFr(raw.description as never)),
    img: raw.img as string | undefined,
    updatedAt: raw.updatedAt as string | undefined,
    raw,
  }
}

function asNumberArray(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
}

function asGrades(v: unknown): MonsterGrade[] {
  if (!Array.isArray(v)) return []
  return v.map((g: AnyRecord) => ({
    grade: Number(g.grade ?? 0),
    level: Number(g.level ?? 0),
    lifePoints: Number(g.lifePoints ?? 0),
    actionPoints: Number(g.actionPoints ?? 0),
    movementPoints: Number(g.movementPoints ?? 0),
    initiative: g.initiative as number | undefined,
    wisdom: g.wisdom as number | undefined,
    earthResistance: g.earthResistance as number | undefined,
    airResistance: g.airResistance as number | undefined,
    fireResistance: g.fireResistance as number | undefined,
    waterResistance: g.waterResistance as number | undefined,
    neutralResistance: g.neutralResistance as number | undefined,
    gradeXp: g.gradeXp as number | undefined,
    strength: g.strength as number | undefined,
    intelligence: g.intelligence as number | undefined,
    chance: g.chance as number | undefined,
    agility: g.agility as number | undefined,
  }))
}

function asDrops(v: unknown): MonsterDrop[] {
  if (!Array.isArray(v)) return []
  return v.map((d: AnyRecord) => ({
    objectId: Number(d.objectId ?? 0),
    percentDropForGrade1: d.percentDropForGrade1 as number | undefined,
    percentDropForGrade2: d.percentDropForGrade2 as number | undefined,
    percentDropForGrade3: d.percentDropForGrade3 as number | undefined,
    percentDropForGrade4: d.percentDropForGrade4 as number | undefined,
    percentDropForGrade5: d.percentDropForGrade5 as number | undefined,
    criterions: d.criterions as string | undefined,
    hasCriterions: d.hasCriterions as boolean | undefined,
    count: d.count as number | undefined,
  }))
}

export const RESOURCES: ResourceSpec[] = [
  {
    key: 'monsters',
    endpoint: 'monsters',
    table: 'monsters',
    icon: '🐉',
    getRow: (raw) => {
      const grades = asGrades(raw.grades)
      const levels = grades.map((g) => g.level).filter((l) => l > 0)
      return {
        ...base(raw),
        isBoss: raw.isBoss as boolean | undefined,
        isMiniBoss: raw.isMiniBoss as boolean | undefined,
        isQuestMonster: raw.isQuestMonster as boolean | undefined,
        raceId: raw.race as number | undefined,
        levelMin: levels.length > 0 ? Math.min(...levels) : undefined,
        levelMax: levels.length > 0 ? Math.max(...levels) : undefined,
        subareaIds: asNumberArray(raw.subareas),
        spellIds: asNumberArray(raw.spells),
        drops: asDrops(raw.drops),
        grades,
        look: raw.look as string | undefined,
      }
    },
  },
  {
    key: 'items',
    endpoint: 'items',
    table: 'items',
    icon: '🗡',
    getRow: (raw) => {
      // `type` est parfois populé en direct par DofusDB (jointure serveur)
      const t = raw.type as AnyRecord | undefined
      const tSuperTypeId = t?.superTypeId as number | undefined
      const tCategoryId = t?.categoryId as number | undefined
      return {
        ...base(raw),
        typeId: raw.typeId as number | undefined,
        level: raw.level as number | undefined,
        itemSetId: raw.itemSetId as number | undefined,
        dropMonsterIds: asNumberArray(raw.dropMonsterIds),
        superTypeId: tSuperTypeId,
        categoryId: tCategoryId,
      }
    },
  },
  {
    key: 'dungeons',
    endpoint: 'dungeons',
    table: 'dungeons',
    icon: '🏰',
    getRow: (raw) => {
      const sub = raw.subarea as AnyRecord | number | undefined
      const subareaId =
        typeof sub === 'number'
          ? sub
          : sub && typeof sub === 'object' && typeof sub.id === 'number'
            ? (sub.id as number)
            : undefined
      return {
        ...base(raw),
        optimalPlayerLevel: raw.optimalPlayerLevel as number | undefined,
        monsterIds: asNumberArray(raw.monsters),
        mapIds: asNumberArray(raw.mapIds),
        subareaId,
        entranceMapId: raw.entranceMapId as number | undefined,
      }
    },
  },
  {
    key: 'spells',
    endpoint: 'spells',
    table: 'spells',
    icon: '✨',
    getRow: (raw) => ({
      ...base(raw),
      typeId: raw.typeId as number | undefined,
      spellLevelIds: asNumberArray(raw.spellLevels),
    }),
  },
  {
    key: 'spell-levels',
    endpoint: 'spell-levels',
    table: 'spellLevels',
    icon: '🎚',
    getRow: (raw) => ({
      ...base(raw),
      spellId: raw.spellId as number | undefined,
      grade: raw.grade as number | undefined,
      apCost: raw.apCost as number | undefined,
      minRange: raw.minRange as number | undefined,
      range: raw.range as number | undefined,
      criticalHitProbability: raw.criticalHitProbability as number | undefined,
      maxStack: raw.maxStack as number | undefined,
      maxCastPerTurn: raw.maxCastPerTurn as number | undefined,
      maxCastPerTarget: raw.maxCastPerTarget as number | undefined,
      minCastInterval: raw.minCastInterval as number | undefined,
      globalCooldown: raw.globalCooldown as number | undefined,
      initialCooldown: raw.initialCooldown as number | undefined,
      /** Niveau du perso requis pour débloquer ce grade (rang). */
      minPlayerLevel: raw.minPlayerLevel as number | undefined,
      /** ID de classe à laquelle est rattaché ce grade (1=Féca…). */
      spellBreed: raw.spellBreed as number | undefined,
      /** Criterion d'état pour pouvoir lancer ce grade. Ex: buff requis. */
      statesCriterion: raw.statesCriterion as string | undefined,
      castInLine: raw.castInLine as boolean | undefined,
      castInDiagonal: raw.castInDiagonal as boolean | undefined,
      castTestLos: raw.castTestLos as boolean | undefined,
      needFreeCell: raw.needFreeCell as boolean | undefined,
      effects: Array.isArray(raw.effects) ? (raw.effects as unknown[]) : [],
      criticalEffect: Array.isArray(raw.criticalEffect) ? (raw.criticalEffect as unknown[]) : [],
    }),
  },
  { key: 'quests', endpoint: 'quests', table: 'quests', icon: '📜', getRow: (r) => base(r) },
  { key: 'npcs', endpoint: 'npcs', table: 'npcs', icon: '🧑', getRow: (r) => base(r) },
  { key: 'areas', endpoint: 'areas', table: 'areas', icon: '🗺', getRow: (r) => base(r) },
  {
    key: 'subareas',
    endpoint: 'subareas',
    table: 'subareas',
    icon: '📍',
    getRow: (raw) => ({
      ...base(raw),
      areaId: raw.areaId as number | undefined,
      level: raw.level as number | undefined,
    }),
  },
  {
    key: 'item-sets',
    endpoint: 'item-sets',
    table: 'itemSets',
    icon: '🛡',
    getRow: (raw) => {
      // raw.items peut être array de numbers (IDs) ou d'objets populés.
      const items = raw.items as Array<number | AnyRecord> | undefined
      const itemIds: number[] = []
      if (Array.isArray(items)) {
        for (const it of items) {
          if (typeof it === 'number') itemIds.push(it)
          else if (it && typeof it === 'object' && typeof it.id === 'number') {
            itemIds.push(it.id as number)
          }
        }
      }
      return {
        ...base(raw),
        itemIds,
        level: raw.level as number | undefined,
      }
    },
  },
  {
    key: 'item-types',
    endpoint: 'item-types',
    table: 'itemTypes',
    icon: '🏷',
    getRow: (raw) => ({
      ...base(raw),
      superTypeId: raw.superTypeId as number | undefined,
      categoryId: raw.categoryId as number | undefined,
    }),
  },
  {
    key: 'item-super-types',
    endpoint: 'item-super-types',
    table: 'itemSuperTypes',
    icon: '🗃',
    getRow: (r) => base(r),
  },
  {
    key: 'monster-races',
    endpoint: 'monster-races',
    table: 'monsterRaces',
    icon: '🦊',
    getRow: (raw) => ({ ...base(raw), superRaceId: raw.superRaceId as number | undefined }),
  },
  { key: 'jobs', endpoint: 'jobs', table: 'jobs', icon: '🔨', getRow: (r) => base(r) },
  {
    key: 'effects',
    endpoint: 'effects',
    table: 'effects',
    icon: '🌀',
    getRow: (raw) => ({
      ...base(raw),
      characteristic: raw.characteristic as number | undefined,
      category: raw.category as number | undefined,
      characteristicOperator: raw.characteristicOperator as string | undefined,
      isInPercent: raw.isInPercent as boolean | undefined,
      boost: raw.boost as boolean | undefined,
      active: raw.active as boolean | undefined,
      effectPowerRate: raw.effectPowerRate as number | undefined,
      useDice: raw.useDice as boolean | undefined,
      elementId: raw.elementId as number | undefined,
    }),
  },
  {
    key: 'breeds',
    endpoint: 'breeds',
    table: 'breeds',
    icon: '⚔',
    getRow: (raw) => ({
      ...base(raw),
      shortName: toFr(raw.shortName as never),
      breedSpellsId: asNumberArray(raw.breedSpellsId),
    }),
  },
  {
    key: 'characteristics',
    endpoint: 'characteristics',
    table: 'characteristics',
    icon: '📊',
    getRow: (raw) => ({
      ...base(raw),
      keyword: raw.keyword as string | undefined,
      categoryId: raw.categoryId as number | undefined,
    }),
  },
  {
    key: 'achievements',
    endpoint: 'achievements',
    table: 'achievements',
    icon: '🏆',
    getRow: (raw) => {
      // `raw.need.achievements` = liste des succès dont la complétion est
      // requise pour valider celui-ci. Présent uniquement sur les méta-succès
      // (ex: 771 qui agrège 487/571/574). Stocké à plat pour requêter par
      // index multi-entry sans replonger dans `raw`.
      const need = raw.need as { achievements?: unknown } | undefined
      const needsAchievementIds = asNumberArray(need?.achievements)
      return {
        ...base(raw),
        categoryId: raw.categoryId as number | undefined,
        level: raw.level as number | undefined,
        points: raw.points as number | undefined,
        objectiveIds: asNumberArray(raw.objectiveIds),
        rewardIds: asNumberArray(raw.rewardIds),
        ...(needsAchievementIds.length > 0 ? { needsAchievementIds } : {}),
      }
    },
  },
  {
    key: 'spell-variants',
    endpoint: 'spell-variants',
    table: 'spellVariants',
    icon: '🔀',
    getRow: (raw) => ({
      ...base(raw),
      breedId: raw.breedId as number | undefined,
      spellIds: asNumberArray(raw.spellIds),
    }),
  },
  {
    key: 'spell-states',
    endpoint: 'spell-states',
    table: 'spellStates',
    icon: '🔖',
    getRow: (raw) => ({
      ...base(raw),
      effectsIds: asNumberArray(raw.effectsIds),
      preventsSpellCast: raw.preventsSpellCast as boolean | undefined,
      preventsFight: raw.preventsFight as boolean | undefined,
      invulnerable: raw.invulnerable as boolean | undefined,
      invulnerableMelee: raw.invulnerableMelee as boolean | undefined,
      invulnerableRange: raw.invulnerableRange as boolean | undefined,
      cantBeMoved: raw.cantBeMoved as boolean | undefined,
      cantBePushed: raw.cantBePushed as boolean | undefined,
      cantDealDamage: raw.cantDealDamage as boolean | undefined,
      cantSwitchPosition: raw.cantSwitchPosition as boolean | undefined,
      cantTackle: raw.cantTackle as boolean | undefined,
      cantBeTackled: raw.cantBeTackled as boolean | undefined,
      incurable: raw.incurable as boolean | undefined,
      isSilent: raw.isSilent as boolean | undefined,
      isMainState: raw.isMainState as boolean | undefined,
    }),
  },
  {
    key: 'achievement-rewards',
    endpoint: 'achievement-rewards',
    table: 'achievementRewards',
    icon: '🎁',
    getRow: (raw) => ({
      ...base(raw),
      achievementId: raw.achievementId as number | undefined,
      criterions: raw.criterions as string | undefined,
      kamasRatio: raw.kamasRatio as number | undefined,
      experienceRatio: raw.experienceRatio as number | undefined,
      kamasScaleWithPlayerLevel: raw.kamasScaleWithPlayerLevel as boolean | undefined,
      itemsReward: asNumberArray(raw.itemsReward),
      itemsQuantityReward: asNumberArray(raw.itemsQuantityReward),
      emotesReward: asNumberArray(raw.emotesReward),
      spellsReward: asNumberArray(raw.spellsReward),
      titlesReward: asNumberArray(raw.titlesReward),
      ornamentsReward: asNumberArray(raw.ornamentsReward),
      guildPoints: raw.guildPoints as number | undefined,
    }),
  },
  {
    key: 'achievement-objectives',
    endpoint: 'achievement-objectives',
    table: 'achievementObjectives',
    icon: '🎯',
    getRow: (raw) => {
      const criterion = (raw.criterion as string | undefined) ?? ''
      // Patterns du criterion Dofus :
      //   EM>147,0,d  = tuer monstre 147 EN DONJON (flag `d` en pos 3)
      //   EM>147      = tuer monstre 147 (sans contexte dungeon forcé)
      //   HD>33001    = obtenir item 33001
      //   EH>102      = réussir le challenge 102 (le challenge a un targetMonsterId)
      const monsterRefs: number[] = []
      const monsterDungeonRefs: number[] = []
      for (const m of criterion.matchAll(/EM>(\d+)(?:,(-?\d+))?(?:,([a-z]))?/g)) {
        const id = Number(m[1])
        monsterRefs.push(id)
        if (m[3] === 'd') monsterDungeonRefs.push(id)
      }
      const itemRefs: number[] = []
      for (const m of criterion.matchAll(/HD>(\d+)/g)) itemRefs.push(Number(m[1]))

      // Challenges (EH>X) — le readableCriterion embarque le challenge résolu
      // avec un `targetMonsterId`. On walk récursivement pour l'extraire.
      if (/EH>\d+/.test(criterion)) {
        const stack: unknown[] = [raw.readableCriterion]
        while (stack.length) {
          const node = stack.pop()
          if (node == null) continue
          if (Array.isArray(node)) {
            for (const v of node) stack.push(v)
          } else if (typeof node === 'object') {
            const o = node as Record<string, unknown>
            const t = o.targetMonsterId
            if (typeof t === 'number' && !monsterRefs.includes(t)) {
              monsterRefs.push(t)
            }
            // Plonger sur les enfants potentiels
            for (const v of Object.values(o)) {
              if (v && (typeof v === 'object' || Array.isArray(v))) stack.push(v)
            }
          }
        }
      }
      return {
        ...base(raw),
        achievementId: raw.achievementId as number | undefined,
        criterion: criterion || undefined,
        readableCriterion: raw.readableCriterion,
        subareas: asNumberArray(raw.subareas),
        monsterRefs,
        monsterDungeonRefs,
        itemRefs,
      }
    },
  },
]

export function getResource(key: string): ResourceSpec | undefined {
  return RESOURCES.find((r) => r.key === key)
}

// Assure que la table existe sur la DB
export function tableFor(spec: ResourceSpec) {
  const table = (db as unknown as Record<string, import('dexie').Table<unknown, number>>)[spec.table]
  if (!table) throw new Error(`Table Dexie introuvable pour ${spec.key} (${spec.table})`)
  return table
}
