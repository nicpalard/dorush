import Dexie, { type Table } from 'dexie'
import type { StuffSlotId } from '@/features/stuffs/slots'
import type { StuffBaseStats, StuffParchoStats } from '@/features/stuffs/stats'

// ---------- Types DofusDB ----------

export interface DofusEntity {
  id: number
  slug?: string
  name?: string          // normalisé FR au moment du sync
  description?: string   // idem
  img?: string
  updatedAt?: string
  raw: unknown
}

export interface MonsterDrop {
  objectId: number
  percentDropForGrade1?: number
  percentDropForGrade2?: number
  percentDropForGrade3?: number
  percentDropForGrade4?: number
  percentDropForGrade5?: number
  criterions?: string
  hasCriterions?: boolean
  count?: number
}

export interface MonsterGrade {
  grade: number
  level: number
  lifePoints: number
  actionPoints: number
  movementPoints: number
  initiative?: number
  wisdom?: number
  earthResistance?: number
  airResistance?: number
  fireResistance?: number
  waterResistance?: number
  neutralResistance?: number
  gradeXp?: number
  strength?: number
  intelligence?: number
  chance?: number
  agility?: number
}

export interface Monster extends DofusEntity {
  isBoss?: boolean
  isMiniBoss?: boolean
  isQuestMonster?: boolean
  raceId?: number
  levelMin?: number
  levelMax?: number
  subareaIds?: number[]
  spellIds?: number[]
  drops?: MonsterDrop[]
  grades?: MonsterGrade[]
  /** Chaîne "look" DofusDB (ex: `{4907|||130}`), consommée par le renderer
   *  `renderer.dofusdb.fr/look/{hex}/full/1/{W}_{H}.png` pour obtenir un rendu
   *  HD unique au monstre (là où `img` retombe sur le sprite du gfxId partagé). */
  look?: string
}

/** Render HD d'un monstre (pré-fetch au sync, servi localement depuis
 *  IndexedDB via `useMonsterImageUrl`). */
export interface MonsterImage {
  id: number
  blob: Blob
}

export interface Item extends DofusEntity {
  typeId?: number
  level?: number
  itemSetId?: number
  dropMonsterIds?: number[]
  // Dénormalisé au sync pour filtrage rapide (valeurs héritées de item-types)
  categoryId?: number    // 0=Équipement, 1=Consommable, 2=Ressource, 3=Quête, 4=Divers
  superTypeId?: number   // ex: 1=Amulette, 2=Arme, 3=Anneau...
}

export interface Dungeon extends DofusEntity {
  optimalPlayerLevel?: number
  monsterIds?: number[]
  mapIds?: number[]
  subareaId?: number
  entranceMapId?: number
}

export interface Spell extends DofusEntity {
  typeId?: number
  spellLevelIds?: number[]
}

/**
 * État de sort (SpellStateData DofusDB). C'est ce qu'un sort peut appliquer
 * sur une cible (ex: "Armé", "Reprise de Volée"). Référencé par :
 *   - `effect.value` des effets `État #3` / `Enlève l'état` / `Désactive l'état`
 *   - `statesCriterion` d'un grade ("HS=3360" = être dans l'état 3360)
 *
 * On stocke local pour ne pas dépendre d'un fetch DofusDB à chaque rendu.
 */
export interface SpellState extends DofusEntity {
  /** Liste d'effectIds permanents que l'état applique tant qu'actif. */
  effectsIds?: number[]
  /** Flags de contrôle — preventsSpellCast, invulnerable, cantBeMoved, etc. */
  preventsSpellCast?: boolean
  preventsFight?: boolean
  invulnerable?: boolean
  invulnerableMelee?: boolean
  invulnerableRange?: boolean
  cantBeMoved?: boolean
  cantBePushed?: boolean
  cantDealDamage?: boolean
  cantSwitchPosition?: boolean
  cantTackle?: boolean
  cantBeTackled?: boolean
  incurable?: boolean
  isSilent?: boolean
  isMainState?: boolean
}

/**
 * Un "grade" de sort (rang 1-6 typique dans Dofus). Chaque grade a son propre
 * coût PA, sa portée, sa proba de CC, ses effets normaux et critiques.
 */
export interface SpellLevel extends DofusEntity {
  spellId?: number
  grade?: number
  apCost?: number
  minRange?: number
  range?: number
  criticalHitProbability?: number
  maxStack?: number
  maxCastPerTurn?: number
  maxCastPerTarget?: number
  /** Tours min entre deux incantations (0 = aucun). */
  minCastInterval?: number
  /** Cooldown partagé global (tours). */
  globalCooldown?: number
  /** Cooldown initial au début du combat (tours). */
  initialCooldown?: number
  /** Niveau requis du personnage pour débloquer ce rang. */
  minPlayerLevel?: number
  /** ID de classe à laquelle ce grade est rattaché (1=Féca, 9=Huppermage…). */
  spellBreed?: number
  /** Criterion d'état requis pour lancer ce rang (ex: buff actif). */
  statesCriterion?: string
  castInLine?: boolean
  castInDiagonal?: boolean
  castTestLos?: boolean
  needFreeCell?: boolean
  effects?: unknown[]
  criticalEffect?: unknown[]
}
export interface Quest extends DofusEntity {}
export interface Npc extends DofusEntity {}
export interface Area extends DofusEntity {}
export interface SubArea extends DofusEntity {
  areaId?: number
  level?: number
}
export interface ItemSet extends DofusEntity {
  itemIds?: number[]
  level?: number
}
export interface ItemType extends DofusEntity {
  superTypeId?: number
  categoryId?: number
}
export interface ItemSuperType extends DofusEntity {}
export interface MonsterRace extends DofusEntity {
  superRaceId?: number
}
export interface Job extends DofusEntity {}

export interface Effect extends DofusEntity {
  characteristic?: number
  category?: number
  characteristicOperator?: string
  isInPercent?: boolean
  boost?: boolean
  active?: boolean
  effectPowerRate?: number
  /**
   * Discriminant clé : `true` = range de dégâts (weapon damage line, roll
   * from-to), `false` = effet utilitaire à valeur fixe (Attire, Repousse…).
   * Sans ce champ, les pulls/pushes étaient faussement rendus comme lignes
   * de dégâts multi-élément dans la section "Dommages".
   */
  useDice?: boolean
  /**
   * Élément de l'effet : 0=Neutre, 1=Terre, 2=Feu, 3=Eau, 4=Air, -1=aucun.
   * Lu par le morph pour alimenter `WeaponDamageEffect.elementId` sans avoir
   * à replonger dans `effect.raw`.
   */
  elementId?: number
}

export interface Breed extends DofusEntity {
  shortName?: string
  breedSpellsId?: number[]
}

export interface Characteristic extends DofusEntity {
  keyword?: string
  categoryId?: number
}

export interface Achievement extends DofusEntity {
  categoryId?: number
  level?: number
  points?: number
  objectiveIds?: number[]
  rewardIds?: number[]
  /**
   * Liste des autres succès dont la complétion est *requise* pour valider
   * celui-ci. Source : `raw.need.achievements` côté DofusDB. Présent sur les
   * "méta-succès" (ex: 771 "Quelques poils au menton" qui agrège 487/571/574).
   * Vide ou undefined = succès atomique. Indexé multi-entry pour requêter
   * "quels métas dépendent de X" en O(1).
   */
  needsAchievementIds?: number[]
}

export interface AchievementObjective extends DofusEntity {
  achievementId?: number
  criterion?: string
  /**
   * Version lisible fournie directement par DofusDB. C'est un tableau externe
   * contenant une liste de segments, où chaque segment est soit une string (FR)
   * soit un objet entité (monstre, item…) avec ses propres champs multilingues.
   * Ex: [["Avoir tué ", { id: 147, name: {...} }, " en ", "donjon"]]
   */
  readableCriterion?: unknown
  subareas?: number[]
  monsterRefs?: number[]        // pattern EM>\d+ (tous contextes)
  monsterDungeonRefs?: number[] // pattern EM>\d+,grade,d (kill en donjon uniquement)
  itemRefs?: number[]           // pattern HD>\d+
}

/**
 * Variante de sort (depuis Dofus 2.66+). Chaque entrée pointe vers une paire
 * [sort_standard, sort_variante] que le joueur choisit.
 */
export interface SpellVariant extends DofusEntity {
  breedId?: number
  spellIds?: number[]
}

/**
 * Récompense d'un succès. Un achievement peut avoir plusieurs rewards
 * (items, xp, kamas, titres, emotes, etc.). Une reward a son propre critère
 * (ex: "Ob!37" = "Si pas encore obtenu #37").
 */
export interface AchievementReward extends DofusEntity {
  achievementId?: number
  criterions?: string
  kamasRatio?: number
  experienceRatio?: number
  kamasScaleWithPlayerLevel?: boolean
  itemsReward?: number[]
  itemsQuantityReward?: number[]
  emotesReward?: number[]
  spellsReward?: number[]
  titlesReward?: number[]
  ornamentsReward?: number[]
  guildPoints?: number
}

// ---------- Types utilisateur (routes de rush) ----------

/**
 * Une "action" dans une étape de rush. Union discriminante — ajouter un kind
 * = ajouter une branche + un petit patch UI, pas de migration nécessaire.
 * Chaque action porte un `id` propre pour être réordonnable et éditable.
 */
export type StepAction =
  | {
      id: string
      kind: 'dungeon-achievements'
      dungeonId: number
      /** Succès du donjon à viser pendant la run. */
      achievementIds: number[]
      /**
       * URL d'une vidéo de stratégie pour réussir le donjon de façon optimale.
       * Typiquement YouTube, Twitch VOD ou un MP4 auto-hébergé. Lu comme une
       * ressource intégrée dans la timeline (preview embed quand possible).
       */
      strategyVideoUrl?: string
      note?: string
      /** Action repliée dans l'éditeur (UI persisté). Default = dépliée. */
      collapsed?: boolean
    }
  | {
      id: string
      kind: 'change-breed'
      breedId: number
      note?: string
      collapsed?: boolean
    }
  | {
      id: string
      kind: 'equip-stuff'
      stuffId: string
      note?: string
      collapsed?: boolean
    }
  | {
      id: string
      kind: 'farm-area'
      subareaId: number
      /** Durée estimée de farm en minutes (optionnel). */
      durationMin?: number
      /** Niveau cible à atteindre en farmant la zone (optionnel). Sert de cap
       *  inférieur dans le calcul d'XP de la route — équivalent à un
       *  `reach-level` implicite après le farm. */
      targetLevel?: number
      note?: string
      collapsed?: boolean
    }
  | {
      id: string
      kind: 'travel-to'
      mapId?: number
      subareaId?: number
      /** Coordonnées Dofus (ex: { x: 4, y: -19 }). */
      coords?: { x: number; y: number }
      note?: string
      collapsed?: boolean
    }
  | {
      id: string
      kind: 'reach-level'
      level: number
      note?: string
      collapsed?: boolean
    }

export type StepActionKind = StepAction['kind']

/**
 * `Omit` distributif pour une union discriminante : applique Omit sur chaque
 * branche individuellement au lieu d'opérer sur l'union (qui ne garderait que
 * les clés communes). Utile pour décrire un payload "sans id".
 */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** Payload de création d'une action (sans le `id`, généré côté action creator). */
export type StepActionInput = DistributiveOmit<StepAction, 'id'>

export interface StepResource {
  id: string
  kind: 'image' | 'video' | 'link'
  url: string
  caption?: string
}

/**
 * Une étape de rush = bloc narratif dans la route.
 * Contient une liste ordonnée d'actions (équiper, donjon, farm, …).
 */
export interface Step {
  id: string
  routeId: string
  order: number
  title: string
  description?: string
  /** Niveau attendu en entrée de l'étape (pour rollup / sanity check). */
  estimatedLevelStart?: number
  /** Niveau attendu en sortie. */
  estimatedLevelEnd?: number
  /** Meilleur temps pour cette étape seule (ms). */
  bestStepTimeMs?: number
  actions: StepAction[]
  /** Ressources libres (images, liens, vidéos) attachées à l'étape. */
  resources: StepResource[]
  done?: boolean
  /** Étape repliée dans l'éditeur (UI). Persisté pour survivre aux reloads
   *  et au passage entre routes — un même `Step` reste plié si l'utilisateur
   *  l'a explicitement replié. Default = déplié. */
  collapsed?: boolean
  createdAt: number
  updatedAt: number
}

/**
 * Marqueur narratif dans la timeline d'une route.
 *
 * Diffère d'une étape :
 *   - pas d'actions, pas de contribution XP
 *   - juste un repère visuel ("fin d'Incarnam", "palier lvl 50", "fin grind kamas")
 *
 * Partage l'échelle `order` avec `Step` : la timeline d'une route est le
 * merge trié de ses steps + milestones sur `order`.
 */
export interface Milestone {
  id: string
  routeId: string
  order: number
  label: string
  /** Niveau attendu au moment de franchir le milestone (optionnel). */
  targetLevel?: number
  description?: string
  createdAt: number
  updatedAt: number
}

/** Un essai / run d'une route entière, enregistré pour historiser les perfs. */
export interface RouteAttempt {
  id: string
  ranAt: number
  durationMs: number
  finalLevel?: number
  notes?: string
}

export interface RushRoute {
  id: string
  name: string
  description?: string
  /** Niveau de départ visé. */
  targetLevelStart?: number
  /** Niveau d'arrivée visé. */
  targetLevelEnd?: number
  tags: string[]
  /** Meilleur temps total tous essais confondus (ms). */
  bestTimeMs?: number
  /** Historique des runs. */
  attempts: RouteAttempt[]
  createdAt: number
  updatedAt: number
}

/**
 * Un "stuff" = un build d'équipement Dofus.
 * Indépendant d'une classe (un même stuff peut être utilisé par plusieurs persos).
 * La classe sera attachée plus tard, côté simulation (calcul de dégâts par sort),
 * pas sur le stuff lui-même.
 *
 * `slots` = map slotId → itemId. Slots vides = clé absente. On n'encode pas
 * les 16 clés systématiquement, ça évite de balayer l'existence de chaque slot.
 */
export interface Stuff {
  id: string
  name: string
  /** Niveau visé (optionnel). Sert à filtrer les items éligibles dans le picker. */
  targetLevel?: number
  slots: Partial<Record<StuffSlotId, number>>
  /** Points investis par caractéristique (colonne "Base"). */
  base?: StuffBaseStats
  /** Parchotage par caractéristique, 0-100 (colonne "Parch."). */
  parcho?: StuffParchoStats
  /**
   * Altération de forgemagie : donne +1 PA / +1 PM / +1 PO.
   * Active par défaut (comportement typique d'un stuff forgé au max).
   * `false` = explicitement désactivée, `true` / undefined = active.
   */
  alterationEnabled?: boolean
  /** Classe utilisée pour le rendu de l'avatar (renderer DofusDB). */
  renderBreedId?: number
  /** Sexe du modèle pour le rendu, 'f' par défaut. */
  renderSexe?: 'm' | 'f'
  createdAt: number
  updatedAt: number
}

export interface SyncMeta {
  resource: string
  lastFullSyncAt?: number
  lastPersistAt?: number
  total?: number
  fetched?: number
}

/** Stockage clé-valeur (utilisé pour le handle de dossier FSA et la config app). */
export interface KvEntry {
  key: string
  value: unknown
}

/** Cache des criterions déjà résolus via /criterion/<string> de DofusDB. */
export interface CriterionReadable {
  criterion: string         // clé primaire = la chaîne criterion brute
  data: unknown             // tokens retournés par DofusDB
  fetchedAt: number
}

// ---------- Dexie DB ----------

export class SpeedRushDB extends Dexie {
  monsters!: Table<Monster, number>
  items!: Table<Item, number>
  dungeons!: Table<Dungeon, number>
  spells!: Table<Spell, number>
  quests!: Table<Quest, number>
  npcs!: Table<Npc, number>
  areas!: Table<Area, number>
  subareas!: Table<SubArea, number>
  itemSets!: Table<ItemSet, number>
  itemTypes!: Table<ItemType, number>
  itemSuperTypes!: Table<ItemSuperType, number>
  monsterRaces!: Table<MonsterRace, number>
  jobs!: Table<Job, number>
  effects!: Table<Effect, number>
  breeds!: Table<Breed, number>
  characteristics!: Table<Characteristic, number>
  achievements!: Table<Achievement, number>
  achievementObjectives!: Table<AchievementObjective, number>
  achievementRewards!: Table<AchievementReward, number>
  spellVariants!: Table<SpellVariant, number>
  spellLevels!: Table<SpellLevel, number>
  spellStates!: Table<SpellState, number>
  monsterImages!: Table<MonsterImage, number>

  kvStore!: Table<KvEntry, string>
  criterionReadables!: Table<CriterionReadable, string>

  routes!: Table<RushRoute, string>
  steps!: Table<Step, string>
  milestones!: Table<Milestone, string>
  stuffs!: Table<Stuff, string>

  syncMeta!: Table<SyncMeta, string>

  constructor() {
    super('speedrush')

    // v1 — initial
    this.version(1).stores({
      monsters: 'id, slug, name, level, isBoss, *subareaIds',
      items: 'id, slug, name, level, typeId, itemSetId',
      dungeons: 'id, slug, name, optimalPlayerLevel',
      spells: 'id, slug, name',
      quests: 'id, slug, name',
      npcs: 'id, slug, name',
      areas: 'id, slug, name',
      subareas: 'id, slug, name, areaId',
      itemSets: 'id, slug, name',
      jobs: 'id, slug, name',
      routes: 'id, name, updatedAt, *tags',
      steps: 'id, routeId, order, kind, monsterId, dungeonId',
      syncMeta: 'resource, lastFullSyncAt',
    })

    // v2 — ajout référentiels + index level range sur monsters
    // + migration : renormalise les noms multilingues stockés par la v1
    this.version(2)
      .stores({
        monsters: 'id, slug, name, levelMin, levelMax, isBoss, raceId, *subareaIds',
        itemTypes: 'id, slug, name, superTypeId, categoryId',
        monsterRaces: 'id, slug, name, superRaceId',
      })
      .upgrade(async (tx) => {
        const toFrLocal = (v: unknown): string | undefined => {
          if (typeof v === 'string') return v
          if (v && typeof v === 'object') {
            const o = v as Record<string, unknown>
            for (const k of ['fr', 'en', 'es', 'de', 'pt']) {
              if (typeof o[k] === 'string') return o[k] as string
            }
          }
          return undefined
        }
        // Renormalise name/description sur toutes les tables de data Dofus
        for (const t of [
          'monsters', 'items', 'dungeons', 'spells', 'quests',
          'npcs', 'areas', 'subareas', 'itemSets', 'jobs',
        ]) {
          await tx.table(t).toCollection().modify((row) => {
            if (row && typeof row === 'object') {
              const r = row as Record<string, unknown>
              const n = toFrLocal(r.name)
              if (n !== undefined) r.name = n
              const d = toFrLocal(r.description)
              if (d !== undefined) r.description = d
            }
          })
        }
        // Rename race -> raceId sur les monstres (renommage v1 -> v2)
        await tx.table('monsters').toCollection().modify((row) => {
          if (row && typeof row === 'object') {
            const r = row as Record<string, unknown>
            if ('race' in r && !('raceId' in r)) {
              r.raceId = r.race
              delete r.race
            }
          }
        })
      })

    // v3 — ajout item-super-types + colonnes categoryId/superTypeId dénormalisées sur les items
    this.version(3).stores({
      items: 'id, slug, name, level, typeId, itemSetId, categoryId, superTypeId',
      itemSuperTypes: 'id, slug, name',
    })

    // v4 — effects, breeds (classes), characteristics (référentiels pour les stats items + sorts classe)
    this.version(4).stores({
      effects: 'id, characteristic, category',
      breeds: 'id, slug, name',
      characteristics: 'id, name',
    })

    // v5 — kvStore pour FSA handle + config app
    this.version(5).stores({
      kvStore: 'key',
    })

    // v6 — achievements (succès Dofus)
    this.version(6).stores({
      achievements: 'id, slug, name, level, categoryId',
    })

    // v7 — achievement-objectives avec refs multi-entry pour relier aux donjons/items
    this.version(7).stores({
      achievementObjectives: 'id, achievementId, *monsterRefs, *itemRefs, *subareas',
    })

    // v8 — spell-variants (paires de sorts classe standard/variante)
    this.version(8).stores({
      spellVariants: 'id, breedId, *spellIds',
    })

    // v9 — cache DofusDB /criterion/<string>
    this.version(9).stores({
      criterionReadables: 'criterion, fetchedAt',
    })

    // v10 — index dédié monsterDungeonRefs (matching strict donjon-succès)
    this.version(10).stores({
      achievementObjectives:
        'id, achievementId, *monsterRefs, *monsterDungeonRefs, *itemRefs, *subareas',
    })

    // v11 — achievement-rewards (items/xp/kamas reçus à l'obtention d'un succès)
    this.version(11).stores({
      achievementRewards: 'id, achievementId, *itemsReward',
    })

    // v12 — spell-levels (un sort = plusieurs grades avec stats par grade)
    this.version(12).stores({
      spellLevels: 'id, spellId, grade',
    })

    // v13 — stuffs (builds d'équipement, indépendants d'une classe)
    this.version(13).stores({
      stuffs: 'id, name, updatedAt',
    })

    // v14 — routes & steps restructurés pour le rush planner.
    // Steps : abandon du kind + fields plats, passage à `actions: StepAction[]`.
    // Routes : ajout `targetLevelStart` / `targetLevelEnd` / `bestTimeMs` / `attempts`.
    this.version(14).upgrade(async (tx) => {
      const newId = () => crypto.randomUUID()

      // ---- Migration des routes ----
      await tx.table('routes').toCollection().modify((r: Record<string, unknown>) => {
        if (!r.attempts) r.attempts = []
        // Renomme levelFrom/To si présents (ancien modèle)
        if (r.targetLevelStart == null && r.levelFrom != null) {
          r.targetLevelStart = r.levelFrom
        }
        if (r.targetLevelEnd == null && r.levelTo != null) {
          r.targetLevelEnd = r.levelTo
        }
        delete r.levelFrom
        delete r.levelTo
      })

      // ---- Migration des steps ----
      await tx.table('steps').toCollection().modify((s: Record<string, unknown>) => {
        // Déjà migré ? (actions présent + kind absent)
        if (Array.isArray(s.actions) && s.kind == null) return

        const actions: Array<Record<string, unknown>> = []

        // Reconstitue les actions depuis les anciens champs plats.
        if (typeof s.dungeonId === 'number') {
          actions.push({
            id: newId(),
            kind: 'dungeon-achievements',
            dungeonId: s.dungeonId,
            achievementIds: [],
          })
        } else if (typeof s.mapId === 'number' || typeof s.subareaId === 'number') {
          actions.push({
            id: newId(),
            kind: 'travel-to',
            ...(typeof s.mapId === 'number' ? { mapId: s.mapId } : {}),
            ...(typeof s.subareaId === 'number' ? { subareaId: s.subareaId } : {}),
          })
        } else if (typeof s.monsterId === 'number') {
          // On n'a pas de kind "hunt-monster" → note factuelle en fallback
          actions.push({
            id: newId(),
            kind: 'reach-level',
            level: 0,
            note: `Anciennement monstre #${s.monsterId} — à retravailler`,
          })
        }

        if (typeof s.breedId === 'number') {
          actions.push({
            id: newId(),
            kind: 'change-breed',
            breedId: s.breedId,
          })
        }

        // Notes de step libres → note sur la première action ou une action vide-ish
        if (typeof s.notes === 'string' && s.notes.trim() && actions.length > 0) {
          actions[0].note = s.notes.trim()
        }

        s.actions = actions

        // Nettoyage des anciens champs plats
        delete s.kind
        delete s.monsterId
        delete s.dungeonId
        delete s.questId
        delete s.subareaId
        delete s.mapId
        delete s.breedId
        delete s.notes

        if (!Array.isArray(s.resources)) s.resources = []
      })
    })

    // v15 — milestones (marqueurs narratifs sur la timeline d'une route).
    // Pas de migration de données, juste une nouvelle table.
    this.version(15).stores({
      milestones: 'id, routeId, order',
    })

    // v16 — backfill entranceMapId sur les donjons depuis le champ `raw`.
    // Permet d'afficher l'image de la carte d'entrée sans resync complet.
    this.version(16).upgrade(async (tx) => {
      await tx.table('dungeons').toCollection().modify((row) => {
        if (!row || typeof row !== 'object') return
        const r = row as Record<string, unknown>
        if (r.entranceMapId != null) return
        const raw = r.raw as Record<string, unknown> | undefined
        const v = raw?.entranceMapId
        if (typeof v === 'number') r.entranceMapId = v
      })
    })

    // v20 — nettoie les placeholders DofusDB (`{{spell,X,Y::text}}`) dans les
    // champs `name` et `description` de toutes les tables d'entités. Évite
    // de re-sync — on peut stripper en place. Identique à ce que fait désormais
    // `resources.ts::base()` pour tout nouveau sync.
    this.version(20).upgrade(async (tx) => {
      const REF_WITH_META = /\{\{[^}]*?::([^}]*?)\}\}/g
      const REF_BARE = /\{\{([^}]*?)\}\}/g
      const strip = (s: unknown): unknown => {
        if (typeof s !== 'string') return s
        if (!s.includes('{{')) return s
        return s.replace(REF_WITH_META, '$1').replace(REF_BARE, '$1')
      }
      const tables = [
        'monsters', 'items', 'dungeons', 'spells', 'quests', 'npcs', 'areas',
        'subareas', 'itemSets', 'itemTypes', 'itemSuperTypes', 'monsterRaces',
        'jobs', 'effects', 'breeds', 'characteristics', 'achievements',
        'spellVariants', 'spellLevels', 'achievementRewards',
        'achievementObjectives', 'spellStates',
      ]
      for (const t of tables) {
        await tx.table(t).toCollection().modify((row) => {
          if (!row || typeof row !== 'object') return
          const r = row as Record<string, unknown>
          const n = strip(r.name)
          if (n !== r.name) r.name = n
          const d = strip(r.description)
          if (d !== r.description) r.description = d
        })
      }
    })

    // v19 — nouvelle table spellStates (sync depuis DofusDB /spell-states).
    // Permet de résoudre localement les états référencés par les effets
    // "État #3", "Enlève l'état", "Désactive l'état" sans dépendre de l'API.
    this.version(19).stores({
      spellStates: 'id, slug, name',
    })

    // v18 — backfill des nouveaux champs des spellLevels (minPlayerLevel,
    // spellBreed, statesCriterion, cooldowns) depuis le champ `raw`.
    this.version(18).upgrade(async (tx) => {
      await tx.table('spellLevels').toCollection().modify((row) => {
        if (!row || typeof row !== 'object') return
        const r = row as Record<string, unknown>
        const raw = r.raw as Record<string, unknown> | undefined
        if (!raw) return
        const fields = [
          'minPlayerLevel',
          'spellBreed',
          'statesCriterion',
          'minCastInterval',
          'globalCooldown',
          'initialCooldown',
        ] as const
        for (const f of fields) {
          if (r[f] == null && raw[f] != null) r[f] = raw[f]
        }
      })
    })

    // v21 — nouvelle table monsterImages (Blob PNG pré-fetch depuis le
    // renderer DofusDB). On dump tout en local pour ne jamais dépendre de
    // api.dofusdb.fr à l'affichage, et pour survivre à une éventuelle
    // fermeture du site (cf. stratégie dump-first).
    this.version(21).stores({
      monsterImages: 'id',
    })

    // v22 — meta-succès : ajoute l'index multi-entry `*needsAchievementIds`
    // sur `achievements` et backfille depuis `raw.need.achievements`.
    // Permet de matcher en O(1) "quel(s) méta(s) dépend(ent) d'un succès X".
    this.version(22)
      .stores({
        achievements: 'id, slug, name, level, categoryId, *needsAchievementIds',
      })
      .upgrade(async (tx) => {
        await tx.table('achievements').toCollection().modify((row) => {
          if (!row || typeof row !== 'object') return
          const r = row as Record<string, unknown>
          if (Array.isArray(r.needsAchievementIds)) return
          const raw = r.raw as Record<string, unknown> | undefined
          const need = raw?.need as Record<string, unknown> | undefined
          const arr = need?.achievements
          if (Array.isArray(arr) && arr.every((x) => typeof x === 'number')) {
            r.needsAchievementIds = arr as number[]
          }
        })
      })

    // v17 — re-extrait monsterRefs depuis le readableCriterion pour les
    // objectives de type `EH>challengeId` (réussir un challenge). Le challenge
    // est résolu en inline dans readableCriterion avec un `targetMonsterId`.
    // Permet que les succès de type challenge apparaissent dans les donjons.
    this.version(17).upgrade(async (tx) => {
      await tx.table('achievementObjectives').toCollection().modify((row) => {
        if (!row || typeof row !== 'object') return
        const r = row as Record<string, unknown>
        const criterion = (r.criterion as string | undefined) ?? ''
        if (!/EH>\d+/.test(criterion)) return
        const current = Array.isArray(r.monsterRefs) ? [...(r.monsterRefs as number[])] : []
        const raw = r.raw as Record<string, unknown> | undefined
        const stack: unknown[] = [raw?.readableCriterion]
        while (stack.length) {
          const node = stack.pop()
          if (node == null) continue
          if (Array.isArray(node)) {
            for (const v of node) stack.push(v)
          } else if (typeof node === 'object') {
            const o = node as Record<string, unknown>
            const t = o.targetMonsterId
            if (typeof t === 'number' && !current.includes(t)) current.push(t)
            for (const v of Object.values(o)) {
              if (v && (typeof v === 'object' || Array.isArray(v))) stack.push(v)
            }
          }
        }
        r.monsterRefs = current
      })
    })
  }
}

export const db = new SpeedRushDB()
