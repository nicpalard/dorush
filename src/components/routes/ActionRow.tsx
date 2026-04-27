// Rendu compact d'une action sur la timeline.
// Chaque kind a sa mise en forme : horizontale, minimale, sans container
// parchment superflu — on laisse la ligne de la timeline orchestrer la verticalité.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import type { DraggableAttributes } from '@dnd-kit/core'
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities'
import { db, type Monster, type MonsterGrade, type StepAction } from '@/db/schema'
import { useAchievementRewards, useBossMap, useMonsters } from '@/features/resolvers/hooks'
import { useMonsterImageUrl } from '@/features/monsters/image'
import { computeDungeonXpByGrade } from '@/features/dungeons/xp'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { StuffCard } from '@/components/stuffs/StuffCard'
import { DungeonPickerModal } from './DungeonPickerModal'
import { StuffPickerModal } from './StuffPickerModal'
import { BreedPickerModal } from './BreedPickerModal'
import { ZonePickerModal } from './ZonePickerModal'
import { SpellsPanel } from './SpellsPanel'
import { BestBreedsPanel } from './BestBreedsPanel'
import { getActionHeader, getActionIcon, getActionLabel } from '@/features/routes/actionIcons'
import {
  computeKamasReward,
  computeXpReward,
  formatAmount,
} from '@/features/achievements/rewardFormulas'
import { ACHIEVEMENT_REFERENCE_LEVEL, useCharacterSettings } from '@/features/character/settings'
import { ActionXpWidget } from './ActionXpWidget'
import { MonsterThumb } from '@/components/monsters/MonsterThumb'
import { useIsMonsterFarmable } from '@/features/monsters/farmable'
import type { ActionLevelEstimate } from '@/features/routes/xpEstimation'
import { computeFarmStats } from '@/features/routes/farmStats'

interface Props {
  action: StepAction
  onRemove: () => void
  /** Patch d'une action existante (partial sur la variante du kind courant). */
  onUpdate?: (patch: Partial<StepAction>) => void
  /** Contexte niveau pour pré-remplir les modales d'édition. */
  contextLevel?: number
  /** Dernière classe sélectionnée dans la route avant cette action
   *  (fallback pour l'avatar equip-stuff si le stuff n'a pas de `renderBreedId`). */
  contextBreedId?: number
  /** Sagesse en vigueur au début de cette action (= rolling depuis le dernier
   *  `equip-stuff`). Sert au calcul de l'XP/combat sur les `farm-area`. */
  contextWisdom?: number
  /** Estimation XP/niveau pour cette action (entrée → sortie + sources).
   *  Undefined pour les actions qui ne rapportent pas d'XP. */
  xpEstimate?: ActionLevelEstimate
  /** Si fourni, transforme le marqueur de gauche en poignée de drag.
   *  Câblé par `SortableActionRow` (dnd-kit) — `setActivatorNodeRef` cible
   *  le bouton pour que le pointer-down soit considéré comme début de drag. */
  dragHandleProps?: {
    attributes: DraggableAttributes
    listeners: SyntheticListenerMap | undefined
    setActivatorNodeRef?: (el: HTMLElement | null) => void
  }
}

export function ActionRow({
  action,
  onRemove,
  onUpdate,
  contextLevel,
  contextBreedId,
  contextWisdom,
  xpEstimate,
  dragHandleProps,
}: Props) {
  const handleClass =
    'absolute -left-[42px] top-0.5 h-7 w-7 rounded-sm border-2 border-arcane-500/50 bg-ink-900 flex items-center justify-center p-1 z-10'
  const collapsed = action.collapsed === true
  const toggleCollapsed = () =>
    onUpdate?.({ collapsed: !collapsed } as Partial<StepAction>)
  return (
    <div className="group relative">
      {/* Marqueur de l'action sur le rail de la timeline (aligné à gauche).
       *  Devient bouton drag-handle quand `dragHandleProps` est fourni. */}
      {dragHandleProps ? (
        <button
          ref={dragHandleProps.setActivatorNodeRef}
          {...dragHandleProps.attributes}
          {...dragHandleProps.listeners}
          type="button"
          className={`${handleClass} cursor-grab active:cursor-grabbing hover:border-gold-500 hover:bg-ink-800 touch-none`}
          title={`${getActionLabel(action.kind)} — glisser pour réordonner`}
          aria-label={`Réordonner ${getActionLabel(action.kind)}`}
        >
          <img
            src={getActionIcon(action.kind)}
            alt=""
            className="w-full h-full object-contain pointer-events-none"
          />
        </button>
      ) : (
        <div className={handleClass} title={getActionLabel(action.kind)}>
          <img
            src={getActionIcon(action.kind)}
            alt=""
            className="w-full h-full object-contain"
          />
        </div>
      )}

      <div className="space-y-1.5">
        {/* Header cliquable : chevron + kind label, et (en mode replié) un
         *  identifiant utile (nom du donjon, classe, stuff, zone, niveau…)
         *  pour reconnaître l'action sans la déplier. */}
        <button
          type="button"
          onClick={toggleCollapsed}
          className="flex items-baseline gap-2 text-left hover:opacity-80 transition-opacity"
          aria-label={collapsed ? 'Déplier l\'action' : 'Replier l\'action'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Déplier' : 'Replier'}
        >
          <span className="text-gold-300/50 text-[10px] leading-none">
            {collapsed ? '▸' : '▾'}
          </span>
          <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-white/40">
            {getActionHeader(action.kind)}
          </span>
          {collapsed && (
            <span className="text-sm text-gold-200/90">
              <ActionSummary action={action} />
            </span>
          )}
        </button>

        {!collapsed && (
          <>
            <ActionContent
              action={action}
              onUpdate={onUpdate}
              contextLevel={contextLevel}
              contextBreedId={contextBreedId}
              contextWisdom={contextWisdom}
            />
            {action.note && (
              <p className="text-[11px] italic text-white/50 leading-snug pl-1">
                {action.note}
              </p>
            )}
            {xpEstimate && xpEstimate.xpGained > 0 && (
              <ActionXpWidget estimate={xpEstimate} />
            )}
          </>
        )}
      </div>

      <button
        onClick={onRemove}
        className="absolute top-0 right-0 text-white/30 hover:text-blood-400 text-sm opacity-0 group-hover:opacity-100 transition-opacity px-1"
        title="Retirer l'action"
        aria-label="Retirer"
      >
        ✕
      </button>
    </div>
  )
}

/* --------- Résumé compact (mode replié) --------- */

/**
 * Identifiant lisible de l'action quand elle est repliée. Lookup minimal
 * via Dexie pour résoudre l'entité référencée (donjon, classe, stuff, zone).
 * Fallback sur l'id si pas encore chargé.
 */
function ActionSummary({ action }: { action: StepAction }) {
  switch (action.kind) {
    case 'dungeon-achievements':
      return <DungeonAchievementsSummary action={action} />
    case 'change-breed':
      return <ChangeBreedSummary action={action} />
    case 'equip-stuff':
      return <EquipStuffSummary action={action} />
    case 'farm-area':
      return <FarmAreaSummary action={action} />
    case 'travel-to':
      return <TravelToSummary action={action} />
    case 'reach-level':
      return <span className="tabular-nums">Lv {action.level}</span>
  }
}

function DungeonAchievementsSummary({
  action,
}: {
  action: Extract<StepAction, { kind: 'dungeon-achievements' }>
}) {
  const dungeon = useLiveQuery(() => db.dungeons.get(action.dungeonId), [action.dungeonId])
  const n = action.achievementIds.length
  return (
    <>
      {dungeon?.name ?? `Donjon #${action.dungeonId}`}
      {n > 0 && (
        <span className="text-white/40 text-[11px] font-mono ml-2">
          · {n} succès
        </span>
      )}
    </>
  )
}

function ChangeBreedSummary({
  action,
}: {
  action: Extract<StepAction, { kind: 'change-breed' }>
}) {
  const breed = useLiveQuery(() => db.breeds.get(action.breedId), [action.breedId])
  return <>{breed?.name ?? `Classe #${action.breedId}`}</>
}

function EquipStuffSummary({
  action,
}: {
  action: Extract<StepAction, { kind: 'equip-stuff' }>
}) {
  const stuff = useLiveQuery(() => db.stuffs.get(action.stuffId), [action.stuffId])
  return <>{stuff?.name ?? 'Stuff'}</>
}

function FarmAreaSummary({
  action,
}: {
  action: Extract<StepAction, { kind: 'farm-area' }>
}) {
  const subarea = useLiveQuery(() => db.subareas.get(action.subareaId), [action.subareaId])
  return (
    <>
      {subarea?.name ?? `Zone #${action.subareaId}`}
      {action.targetLevel != null && (
        <span className="text-amber-300/80 text-[11px] font-mono ml-2 tabular-nums">
          · jusqu'à Lv {action.targetLevel}
        </span>
      )}
    </>
  )
}

function TravelToSummary({
  action,
}: {
  action: Extract<StepAction, { kind: 'travel-to' }>
}) {
  const subarea = useLiveQuery(
    () => (action.subareaId != null ? db.subareas.get(action.subareaId) : undefined),
    [action.subareaId],
  )
  const parts: string[] = []
  if (subarea?.name) parts.push(subarea.name)
  if (action.coords) parts.push(`(${action.coords.x}, ${action.coords.y})`)
  if (action.mapId != null && parts.length === 0) parts.push(`map #${action.mapId}`)
  return <>{parts.length > 0 ? parts.join(' · ') : '—'}</>
}

function ActionContent({
  action,
  onUpdate,
  contextLevel,
  contextBreedId,
  contextWisdom,
}: {
  action: StepAction
  onUpdate?: (patch: Partial<StepAction>) => void
  contextLevel?: number
  contextBreedId?: number
  contextWisdom?: number
}) {
  switch (action.kind) {
    case 'dungeon-achievements':
      return (
        <DungeonAchievementsContent
          action={action}
          onUpdate={onUpdate}
          contextLevel={contextLevel}
        />
      )
    case 'change-breed':
      return <ChangeBreedContent action={action} onUpdate={onUpdate} />
    case 'equip-stuff':
      return (
        <EquipStuffContent
          action={action}
          onUpdate={onUpdate}
          contextLevel={contextLevel}
          contextBreedId={contextBreedId}
        />
      )
    case 'farm-area':
      return (
        <FarmAreaContent
          action={action}
          onUpdate={onUpdate}
          contextLevel={contextLevel}
          contextWisdom={contextWisdom}
        />
      )
    case 'travel-to':
      return <TravelToContent action={action} onUpdate={onUpdate} />
    case 'reach-level':
      return <ReachLevelContent action={action} onUpdate={onUpdate} />
  }
}

/* --------- Dungeon + achievements --------- */

function DungeonAchievementsContent({
  action,
  onUpdate,
  contextLevel,
}: {
  action: Extract<StepAction, { kind: 'dungeon-achievements' }>
  onUpdate?: (patch: Partial<StepAction>) => void
  contextLevel?: number
}) {
  const [editOpen, setEditOpen] = useState(false)
  const dungeon = useLiveQuery(() => db.dungeons.get(action.dungeonId), [action.dungeonId])
  const bossMap = useBossMap()
  const achievements = useLiveQuery(
    () =>
      action.achievementIds.length
        ? db.achievements.where('id').anyOf(action.achievementIds).toArray()
        : [],
    [action.achievementIds.join(',')],
    [],
  )
  const boss = (dungeon?.monsterIds ?? [])
    .map((id) => bossMap.get(id))
    .find((m) => m != null)

  // Monstres du donjon (pour avg trash XP) + URL image HD du boss.
  const monsterList = useMonsters(dungeon?.monsterIds)
  const monsterMap = useMemo(() => {
    const m = new Map<number, Monster>()
    for (const mon of monsterList ?? []) m.set(mon.id, mon)
    return m
  }, [monsterList])
  const bossImgUrl = useMonsterImageUrl(boss?.id, boss?.img)
  // B4 = grade min (1), B8 = grade max (5, ou le dernier dispo si le boss
  // a moins de 5 grades). Affiche B4 par défaut, bascule en B8 au hover.
  const grades = boss?.grades ?? []
  const b4Grade: MonsterGrade | undefined = grades[0]
  const b8Grade: MonsterGrade | undefined = grades[grades.length - 1]
  const [hoverStats, setHoverStats] = useState(false)
  const refGrade: MonsterGrade | undefined = hoverStats ? b8Grade : b4Grade
  const refLabel = hoverStats ? 'B8' : 'B4'
  const xpByGrade = useMemo(
    () => (dungeon ? computeDungeonXpByGrade(dungeon, boss, monsterMap) : []),
    [dungeon, boss, monsterMap],
  )

  return (
    <div className="space-y-2">
      {/* Modale d'édition — s'ouvre au clic sur l'image du boss */}
      {editOpen && (
        <DungeonPickerModal
          contextLevel={contextLevel}
          initial={{
            dungeonId: action.dungeonId,
            achievementIds: action.achievementIds,
            strategyVideoUrl: action.strategyVideoUrl,
          }}
          onCancel={() => setEditOpen(false)}
          onConfirm={({ dungeonId, achievementIds, strategyVideoUrl }) => {
            onUpdate?.({
              kind: 'dungeon-achievements',
              dungeonId,
              achievementIds,
              strategyVideoUrl,
            } as Partial<StepAction>)
            setEditOpen(false)
          }}
        />
      )}

      {/* Titre donjon — garde la navigation vers la page dédiée */}
      <div className="flex items-baseline gap-2 flex-wrap">
        <Link
          to={`/dungeons/${action.dungeonId}`}
          className="font-display text-base text-gold-200 hover:text-gold-100 transition-colors"
        >
          {dungeon?.name ?? `Donjon #${action.dungeonId}`}
        </Link>
        {dungeon?.optimalPlayerLevel != null && dungeon.optimalPlayerLevel > 0 && (
          <span className="text-[11px] font-mono text-white/50">
            Lv {dungeon.optimalPlayerLevel}
          </span>
        )}
      </div>

      {/* Ligne horizontale : carte + boss (clic = éditer) + succès + note XP */}
      <div className="flex items-start gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => setEditOpen(true)}
          className="relative h-60 w-96 shrink-0 rounded-sm overflow-hidden bg-ink-900/80 border-2 border-blood-500/50 hover:border-blood-400 hover:shadow-glow transition-all cursor-pointer group"
          title={`Éditer — ${boss?.name ? `Boss : ${boss.name}` : 'donjon'}`}
        >
          {dungeon?.entranceMapId != null ? (
            <img
              src={`https://api.dofusdb.fr/img/maps/1/${dungeon.entranceMapId}.jpg`}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-blood-900/40 to-ink-900" />
          )}
          {/* Voile pour lisibilité */}
          <div className="absolute inset-0 bg-gradient-to-tr from-ink-950/70 via-ink-950/20 to-transparent pointer-events-none" />
          {/* Boss bien visible, ancré en bas à gauche */}
          {bossImgUrl ? (
            <img
              src={bossImgUrl}
              alt={boss?.name ?? ''}
              className="absolute bottom-1 left-1 h-[85%] w-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] pointer-events-none"
            />
          ) : (
            <span className="absolute bottom-2 left-3 text-6xl opacity-40 pointer-events-none">⚔</span>
          )}

          {/* Overlay stats du boss : B4 par défaut, B8 au hover. Label visible
              pour que l'utilisateur sache ce qu'il regarde. */}
          {refGrade && (
            <div
              className="absolute top-1.5 right-1.5 flex flex-col items-end gap-1.5 pointer-events-auto"
              onMouseEnter={(e) => {
                e.stopPropagation()
                setHoverStats(true)
              }}
              onMouseLeave={() => setHoverStats(false)}
            >
              <div className="flex flex-col items-end gap-0.5 rounded-sm bg-ink-950/60 border border-amber-500/20 px-1.5 py-1">
                <div className="text-[9px] uppercase tracking-wider text-amber-300/80 leading-none mb-0.5 self-end">
                  {refLabel}
                </div>
                <StatChip charId={11} value={refGrade.lifePoints} />
                <StatChip charId={1} value={refGrade.actionPoints} />
                <StatChip charId={23} value={refGrade.movementPoints} />
              </div>
              <div className="flex flex-col items-end gap-0.5 rounded-sm bg-ink-950/60 border border-amber-500/20 px-1.5 py-1">
                <ResChip charId={37} value={refGrade.neutralResistance} />
                <ResChip charId={33} value={refGrade.earthResistance} />
                <ResChip charId={34} value={refGrade.fireResistance} />
                <ResChip charId={35} value={refGrade.waterResistance} />
                <ResChip charId={36} value={refGrade.airResistance} />
              </div>
            </div>
          )}
        </button>

        {/* Succès ciblés : max 3 par colonne, puis wrap sur une nouvelle colonne */}
        {(achievements ?? []).length > 0 && (
          <ul
            className="grid grid-flow-col auto-cols-max grid-rows-3 gap-x-4 gap-y-1.5 self-start"
          >
            {(achievements ?? []).map((a) => (
              <li key={a.id}>
                <Link
                  to={`/achievements/${a.id}`}
                  className="flex items-center gap-3 rounded-sm border border-transparent hover:border-amber-500/40 hover:bg-amber-900/10 transition-colors pr-3"
                >
                  <span className="h-16 w-16 shrink-0 rounded-sm overflow-hidden bg-ink-900 border-2 border-amber-500/70 flex items-center justify-center">
                    {a.img ? (
                      <img src={a.img} alt="" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-xl opacity-30">🏆</span>
                    )}
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm text-white truncate">{a.name}</span>
                    <AchievementRewardSummary
                      achievementId={a.id}
                      achievementLevel={a.level}
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {/* XP théorique par butin (B4..B8 selon taille du groupe). */}
        {xpByGrade.length > 0 && (
          <div className="ml-auto self-start space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-white/50 text-right">
              XP théorique
            </div>
            <ul className="flex flex-col gap-1">
              {xpByGrade.map((x) => (
                <li
                  key={x.grade}
                  className="rounded-sm border border-amber-500/20 bg-ink-950/40 px-2 py-0.5 text-[11px] flex items-baseline gap-1.5"
                  title={`B${x.mobs} = ${x.mobs} mobs/salle × ${(dungeon?.mapIds ?? []).length} salles — trash ${x.trashXp.toLocaleString('fr-FR')} + boss ${x.bossXp.toLocaleString('fr-FR')}`}
                >
                  <span className="text-amber-300/80">B{x.mobs}</span>
                  <span className="text-white/90 tabular-nums ml-auto">
                    {x.totalXp.toLocaleString('fr-FR')}
                  </span>
                  <span className="text-white/40 text-[10px]">XP</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Vidéo stratégie (embed compact si YouTube) */}
      {action.strategyVideoUrl && <StrategyVideo url={action.strategyVideoUrl} />}
    </div>
  )
}

/** Résout un stuff par id puis rend la carte complète en mode "clic = éditer".
 *  Largeur contrainte pour ne pas étirer la carte sur toute la colonne du step. */
function StuffCardInline({
  stuffId,
  onEdit,
  overrideBreedId,
}: {
  stuffId: string
  onEdit: () => void
  overrideBreedId?: number
}) {
  const stuff = useLiveQuery(() => db.stuffs.get(stuffId), [stuffId])
  if (!stuff) {
    return (
      <div className="rounded-sm border border-arcane-500/30 bg-ink-900/40 p-3 text-[12px] italic text-white/40">
        Stuff introuvable
      </div>
    )
  }
  return (
    <div className="max-w-[460px]">
      <StuffCard
        stuff={stuff}
        onClick={onEdit}
        noRounded
        overrideBreedId={overrideBreedId}
        fallbackBreedId={1}
        caracsMode="compact"
      />
    </div>
  )
}

/** Résout un stuff par id puis rend le panneau des meilleurs sorts
 *  pour la classe courante de la route. */
function StuffSpellsPanel({
  stuffId,
  breedId,
}: {
  stuffId: string
  breedId: number | undefined
}) {
  const stuff = useLiveQuery(() => db.stuffs.get(stuffId), [stuffId])
  if (!stuff) return null
  return <SpellsPanel stuff={stuff} breedId={breedId} />
}

/** Idem mais pour le panneau "quelle autre classe taperait plus fort avec
 *  ce stuff". Exclut la classe courante de la liste. */
function StuffBestBreedsPanel({
  stuffId,
  currentBreedId,
}: {
  stuffId: string
  currentBreedId: number | undefined
}) {
  const stuff = useLiveQuery(() => db.stuffs.get(stuffId), [stuffId])
  if (!stuff) return null
  return <BestBreedsPanel stuff={stuff} currentBreedId={currentBreedId} />
}

/* --------- Change breed --------- */

function ChangeBreedContent({
  action,
  onUpdate,
}: {
  action: Extract<StepAction, { kind: 'change-breed' }>
  onUpdate?: (patch: Partial<StepAction>) => void
}) {
  const [editOpen, setEditOpen] = useState(false)
  const breed = useLiveQuery(() => db.breeds.get(action.breedId), [action.breedId])
  return (
    <div>
      {editOpen && (
        <BreedPickerModal
          initial={{ breedId: action.breedId }}
          onCancel={() => setEditOpen(false)}
          onConfirm={({ breedId }) => {
            onUpdate?.({ kind: 'change-breed', breedId } as Partial<StepAction>)
            setEditOpen(false)
          }}
        />
      )}
      <button
        type="button"
        onClick={() => setEditOpen(true)}
        className="flex items-center gap-3 rounded-sm border border-transparent hover:border-gold-500/40 hover:bg-gold-500/5 transition-colors p-2 -m-2 text-left"
        title="Changer la classe"
      >
        <span className="h-12 w-12 shrink-0 rounded-sm overflow-hidden bg-ink-900/80 border border-arcane-500/40 flex items-center justify-center">
          {breed?.img ? (
            <img src={breed.img} alt={breed.name ?? ''} className="w-full h-full object-contain" />
          ) : (
            <span className="text-xl opacity-30">🎭</span>
          )}
        </span>
        <span className="font-display text-base text-gold-200">
          {breed?.name ?? `#${action.breedId}`}
        </span>
      </button>
    </div>
  )
}

/* --------- Equip stuff --------- */

function EquipStuffContent({
  action,
  onUpdate,
  contextLevel,
  contextBreedId,
}: {
  action: Extract<StepAction, { kind: 'equip-stuff' }>
  onUpdate?: (patch: Partial<StepAction>) => void
  contextLevel?: number
  contextBreedId?: number
}) {
  const [editOpen, setEditOpen] = useState(false)
  return (
    <div>
      {editOpen && (
        <StuffPickerModal
          contextLevel={contextLevel}
          initial={{ stuffId: action.stuffId }}
          onCancel={() => setEditOpen(false)}
          onConfirm={({ stuffId }) => {
            onUpdate?.({ kind: 'equip-stuff', stuffId } as Partial<StepAction>)
            setEditOpen(false)
          }}
        />
      )}
      {/* StuffCard + panneau des meilleurs sorts côte à côte. */}
      <div className="flex gap-3 flex-wrap items-start">
        <StuffCardInline
          stuffId={action.stuffId}
          onEdit={() => setEditOpen(true)}
          overrideBreedId={contextBreedId}
        />
        <StuffSpellsPanel stuffId={action.stuffId} breedId={contextBreedId} />
        <StuffBestBreedsPanel stuffId={action.stuffId} currentBreedId={contextBreedId} />
      </div>
    </div>
  )
}

/* --------- Farm area --------- */

function FarmAreaContent({
  action,
  onUpdate,
  contextLevel,
  contextWisdom,
}: {
  action: Extract<StepAction, { kind: 'farm-area' }>
  onUpdate?: (patch: Partial<StepAction>) => void
  contextLevel?: number
  /** Sagesse rolling depuis le dernier `equip-stuff` de la route. Default 100
   *  si pas encore d'equip-stuff posé. */
  contextWisdom?: number
}) {
  const [editOpen, setEditOpen] = useState(false)
  const subarea = useLiveQuery(() => db.subareas.get(action.subareaId), [action.subareaId])
  // Tous les monstres farmables dont la subarea recouvre celle de l'action.
  // Indexé `*subareaIds` côté Dexie → requête rapide via `equals`. Filtre
  // boss / quêtes / archis / avis / événementiels / Pwâk (cf. `farmable.ts`).
  const isFarmable = useIsMonsterFarmable()
  const monsters = useLiveQuery(
    async () => {
      const all = await db.monsters.where('subareaIds').equals(action.subareaId).toArray()
      return all.filter(isFarmable)
    },
    [action.subareaId, isFarmable],
    [] as Monster[],
  )

  // Tri par niveau croissant (utile pour visualiser la plage).
  const sortedMonsters = useMemo(
    () => [...(monsters ?? [])].sort((a, b) => (a.levelMin ?? 0) - (b.levelMin ?? 0)),
    [monsters],
  )

  // Plage de niveau de la zone (min/max sur tous les mobs farmables).
  const allLvls = (monsters ?? []).flatMap((m) =>
    [m.levelMin, m.levelMax].filter((l): l is number => typeof l === 'number' && l > 0),
  )
  const lvlMin = allLvls.length > 0 ? Math.min(...allLvls) : undefined
  const lvlMax = allLvls.length > 0 ? Math.max(...allLvls) : undefined

  // Stats de farm calculées via la formule XP officielle :
  //   - taille de groupe optimale (= où coefDiffLvl = 1)
  //   - XP par combat à cette taille (avec multiplicateur global XP appliqué)
  //   - nombre de combats jusqu'à `targetLevel` si défini (avec propagation
  //     de level-up pour ne pas surévaluer l'XP en surniveau)
  const charSettings = useCharacterSettings()
  const farmStats = useMemo(
    () =>
      contextLevel != null && monsters && monsters.length > 0
        ? computeFarmStats({
            monsters,
            playerLevel: contextLevel,
            targetLevel: action.targetLevel,
            wisdom: contextWisdom,
            mapRewardRate: charSettings.xpBonus,
          })
        : null,
    [monsters, contextLevel, contextWisdom, action.targetLevel, charSettings.xpBonus],
  )

  return (
    <div className="space-y-2">
      {editOpen && (
        <ZonePickerModal
          contextLevel={contextLevel}
          initial={{
            subareaId: action.subareaId,
            durationMin: action.durationMin,
            targetLevel: action.targetLevel,
          }}
          onCancel={() => setEditOpen(false)}
          onConfirm={({ subareaId, durationMin, targetLevel }) => {
            onUpdate?.({
              kind: 'farm-area',
              subareaId,
              ...(durationMin != null ? { durationMin } : { durationMin: undefined }),
              ...(targetLevel != null ? { targetLevel } : { targetLevel: undefined }),
            } as Partial<StepAction>)
            setEditOpen(false)
          }}
        />
      )}
      <button
        type="button"
        onClick={() => setEditOpen(true)}
        className="text-sm flex items-baseline gap-2 flex-wrap text-left rounded-sm border border-transparent hover:border-gold-500/40 hover:bg-gold-500/5 transition-colors px-1 -mx-1"
        title="Modifier la zone / niveau cible / durée"
      >
        <span className="font-display text-base text-gold-200">
          {subarea?.name ?? `#${action.subareaId}`}
        </span>
        {lvlMin != null && lvlMax != null && (
          <span className="text-[11px] text-white/50 tabular-nums">
            Lv {lvlMin === lvlMax ? lvlMin : `${lvlMin}-${lvlMax}`}
          </span>
        )}
        {sortedMonsters.length > 0 && (
          <span className="text-[11px] text-white/50">
            · {sortedMonsters.length} monstre{sortedMonsters.length > 1 ? 's' : ''}
          </span>
        )}
        {action.targetLevel != null && (
          <span className="text-[11px] text-amber-300 tabular-nums">
            🎯 jusqu'à Lv {action.targetLevel}
          </span>
        )}
        {action.durationMin != null && (
          <span className="text-[11px] text-arcane-300">~{action.durationMin} min</span>
        )}
      </button>

      {/* Stats farm calculées : taille de groupe optimale + XP/combat
       *  + nombre de combats si cible définie. Bandeau compact, n'apparaît
       *  que si on a un contextLevel (sinon impossible de calculer). */}
      {farmStats && (
        <div className="text-[11px] flex items-baseline gap-3 flex-wrap font-mono text-white/70">
          <span>
            <span className="text-arcane-300">{farmStats.optimalMobsPerFight}</span>
            {' mobs/combat'}
            <span className="text-white/35"> (pour Lv {contextLevel})</span>
          </span>
          <span className="text-white/30">·</span>
          <span>
            <span className="text-moss-300">
              +{formatAmount(farmStats.xpPerFight)}
            </span>
            {' XP/combat'}
          </span>
          {farmStats.fightsToTarget != null && (
            <>
              <span className="text-white/30">·</span>
              <span>
                <span className="text-amber-300">
                  {farmStats.fightsToTarget.toLocaleString('fr-FR')}
                </span>
                {' combats'}
                <span className="text-white/35"> jusqu'à Lv {action.targetLevel}</span>
              </span>
            </>
          )}
        </div>
      )}

      {sortedMonsters.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {sortedMonsters.map((m) => (
            <MonsterThumb key={m.id} monster={m} size="xl" showRace showBadges />
          ))}
        </div>
      )}
    </div>
  )
}

/* --------- Travel to ---------
 *  Édition inline : x/y/note s'auto-saventau changement. Pas de modal —
 *  3 inputs simples à côté du label. La subarea n'est pas exposée à l'édition
 *  (le picker n'est pas trivial et le create-flow ne le permet pas non plus). */

function TravelToContent({
  action,
  onUpdate,
}: {
  action: Extract<StepAction, { kind: 'travel-to' }>
  onUpdate?: (patch: Partial<StepAction>) => void
}) {
  const subarea = useLiveQuery(
    () => (action.subareaId != null ? db.subareas.get(action.subareaId) : undefined),
    [action.subareaId],
  )

  const setCoord = (axis: 'x' | 'y', raw: string) => {
    // Tolère "-" en cours de saisie (signe négatif sans chiffre derrière).
    if (raw === '' || raw === '-') {
      const x = axis === 'x' ? undefined : action.coords?.x
      const y = axis === 'y' ? undefined : action.coords?.y
      const coords = x != null && y != null ? { x, y } : undefined
      onUpdate?.({ kind: 'travel-to', coords } as Partial<StepAction>)
      return
    }
    const n = Number(raw)
    if (!Number.isFinite(n)) return
    const x = axis === 'x' ? n : action.coords?.x
    const y = axis === 'y' ? n : action.coords?.y
    onUpdate?.({
      kind: 'travel-to',
      coords: { x: x ?? 0, y: y ?? 0 },
    } as Partial<StepAction>)
  }

  return (
    <div className="text-sm flex items-baseline gap-2 flex-wrap">
      <span className="text-white/60">Déplacer →</span>
      {subarea?.name && (
        <span className="font-display text-base text-gold-200">{subarea.name}</span>
      )}
      <span className="text-white/40">(</span>
      <CoordInput
        value={action.coords?.x}
        onChange={(raw) => setCoord('x', raw)}
        title="Coordonnée X"
      />
      <span className="text-white/40">,</span>
      <CoordInput
        value={action.coords?.y}
        onChange={(raw) => setCoord('y', raw)}
        title="Coordonnée Y"
      />
      <span className="text-white/40">)</span>
      {action.mapId != null && action.coords == null && (
        <span className="text-[11px] font-mono text-white/40">map #{action.mapId}</span>
      )}
    </div>
  )
}

function CoordInput({
  value,
  onChange,
  title,
}: {
  value: number | undefined
  onChange: (raw: string) => void
  title?: string
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      title={title}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value.replace(/[^\d-]/g, ''))}
      placeholder="—"
      className="w-12 bg-ink-900/60 border border-gold-800/40 rounded-sm px-1.5 py-0.5 text-center tabular-nums text-gold-100 placeholder:text-white/20 focus:outline-none focus:border-gold-500"
    />
  )
}

/* --------- Reach level ---------
 *  Édition inline : un seul champ, le niveau cible. Auto-save à la frappe. */

function ReachLevelContent({
  action,
  onUpdate,
}: {
  action: Extract<StepAction, { kind: 'reach-level' }>
  onUpdate?: (patch: Partial<StepAction>) => void
}) {
  return (
    <div className="text-sm flex items-baseline gap-2">
      <span className="text-white/60">Atteindre</span>
      <span className="font-display font-black text-xl text-gold-200 tabular-nums leading-none">
        Lv
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={action.level || ''}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, '')
          const n = raw === '' ? 1 : Math.min(200, Math.max(1, Number(raw)))
          onUpdate?.({ kind: 'reach-level', level: n } as Partial<StepAction>)
        }}
        placeholder="—"
        className="w-16 bg-ink-900/60 border border-gold-800/40 rounded-sm px-1.5 py-0.5 text-center tabular-nums font-display font-black text-xl text-gold-200 placeholder:text-white/20 focus:outline-none focus:border-gold-500"
      />
    </div>
  )
}

/* --------- Chips stat/res utilisés dans l'overlay du boss --------- */

function StatChip({ charId, value }: { charId: number; value: number | undefined }) {
  const icon = getCharacteristicIcon(charId)
  if (value == null) return null
  return (
    <div className="flex items-center gap-1.5">
      {icon && <img src={icon} alt="" className="h-4 w-4 object-contain" />}
      <span className="text-[11px] text-white tabular-nums font-semibold">{value}</span>
    </div>
  )
}

function ResChip({ charId, value }: { charId: number; value: number | undefined }) {
  const icon = getCharacteristicIcon(charId)
  if (value == null) return null
  const cls =
    value < 0 ? 'text-red-500' : value >= 50 ? 'text-moss-300' : 'text-white'
  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className={`text-[10px] tabular-nums ${cls}`}>{value}%</span>
      {icon && <img src={icon} alt="" className="h-3.5 w-3.5 object-contain" />}
    </div>
  )
}

/* --------- Récompenses XP + Kamas (format succès view) --------- */

/**
 * Somme des XP et Kamas gagnés en complétant un succès, d'après ses rewards
 * DofusDB et les formules officielles (`rewardFormulas.ts`). Même logique que
 * la section "Récompenses" d'un succès, version inline compacte.
 */
function AchievementRewardSummary({
  achievementId,
  achievementLevel,
}: {
  achievementId: number
  achievementLevel?: number
}) {
  const rewards = useAchievementRewards(achievementId)
  const playerLevel = ACHIEVEMENT_REFERENCE_LEVEL
  const lvl = achievementLevel ?? 1

  let totalXp = 0
  let totalKamas = 0
  for (const r of rewards ?? []) {
    if ((r.experienceRatio ?? 0) > 0) {
      totalXp += computeXpReward(playerLevel, lvl, r.experienceRatio ?? 0)
    }
    if ((r.kamasRatio ?? 0) > 0) {
      totalKamas += computeKamasReward(
        r.kamasScaleWithPlayerLevel ?? false,
        lvl,
        r.kamasRatio ?? 0,
        1,
        playerLevel,
      )
    }
  }

  if (totalXp === 0 && totalKamas === 0) return null

  return (
    <span className="text-[11px] font-mono text-white/60 flex items-center gap-2 mt-0.5">
      {totalXp > 0 && (
        <span className="text-moss-300" title="XP du succès">
          ✦ {formatAmount(totalXp)} XP
        </span>
      )}
      {totalKamas > 0 && (
        <span className="text-amber-300" title="Kamas du succès">
          🪙 {formatAmount(totalKamas)} K
        </span>
      )}
    </span>
  )
}


/* --------- Vidéo stratégie --------- */

function StrategyVideo({ url }: { url: string }) {
  const embed = toYoutubeEmbedUrl(url)
  return (
    <div className="rounded-sm border border-blood-500/30 bg-blood-900/10 p-2">
      <a
        href={url}
        target="_blank"
        rel="noreferrer noopener"
        className="text-[11px] font-mono uppercase tracking-widest text-blood-300 hover:text-blood-200"
      >
        🎬 Stratégie →
      </a>
      {embed && (
        <div className="relative w-full max-w-md aspect-video rounded-sm overflow-hidden bg-black mt-2">
          <iframe
            src={embed}
            title="Stratégie donjon"
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}
    </div>
  )
}

function toYoutubeEmbedUrl(raw: string): string | null {
  try {
    const u = new URL(raw)
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '')
      if (id) return `https://www.youtube.com/embed/${id}`
    }
    if (u.hostname.endsWith('youtube.com')) {
      const id = u.searchParams.get('v')
      if (id) return `https://www.youtube.com/embed/${id}`
      if (u.pathname.startsWith('/embed/')) return raw
      if (u.pathname.startsWith('/shorts/')) {
        const sid = u.pathname.split('/').filter(Boolean)[1]
        if (sid) return `https://www.youtube.com/embed/${sid}`
      }
    }
  } catch {
    return null
  }
  return null
}
