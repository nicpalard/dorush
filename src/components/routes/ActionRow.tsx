// Rendu compact d'une action sur la timeline.
// Chaque kind a sa mise en forme : horizontale, minimale, sans container
// parchment superflu — on laisse la ligne de la timeline orchestrer la verticalité.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type StepAction } from '@/db/schema'
import { useAchievementRewards, useBossMap } from '@/features/resolvers/hooks'
import { StuffCard } from '@/components/stuffs/StuffCard'
import { DungeonPickerModal } from './DungeonPickerModal'
import { StuffPickerModal } from './StuffPickerModal'
import { BreedPickerModal } from './BreedPickerModal'
import { SpellsPanel } from './SpellsPanel'
import { BestBreedsPanel } from './BestBreedsPanel'
import { getActionHeader, getActionIcon, getActionLabel } from '@/features/routes/actionIcons'
import {
  computeKamasReward,
  computeXpReward,
  formatAmount,
} from '@/features/achievements/rewardFormulas'
import { useCharacterLevel } from '@/features/character/settings'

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
}

export function ActionRow({
  action,
  onRemove,
  onUpdate,
  contextLevel,
  contextBreedId,
}: Props) {
  return (
    <div className="group relative">
      {/* Marqueur de l'action sur le rail de la timeline (aligné à gauche). */}
      <div
        className="absolute -left-[42px] top-0.5 h-7 w-7 rounded-sm border-2 border-arcane-500/50 bg-ink-900 flex items-center justify-center p-1 z-10"
        title={getActionLabel(action.kind)}
      >
        <img
          src={getActionIcon(action.kind)}
          alt=""
          className="w-full h-full object-contain"
        />
      </div>

      <div className="space-y-1.5">
        <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-white/40">
          {getActionHeader(action.kind)}
        </div>
        <ActionContent
          action={action}
          onUpdate={onUpdate}
          contextLevel={contextLevel}
          contextBreedId={contextBreedId}
        />
        {action.note && (
          <p className="text-[11px] italic text-white/50 leading-snug pl-1">
            {action.note}
          </p>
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

function ActionContent({
  action,
  onUpdate,
  contextLevel,
  contextBreedId,
}: {
  action: StepAction
  onUpdate?: (patch: Partial<StepAction>) => void
  contextLevel?: number
  contextBreedId?: number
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
      return <FarmAreaContent action={action} />
    case 'travel-to':
      return <TravelToContent action={action} />
    case 'reach-level':
      return <ReachLevelContent action={action} />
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
          {boss?.img ? (
            <img
              src={boss.img}
              alt={boss.name ?? ''}
              className="absolute bottom-1 left-1 h-[85%] w-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] pointer-events-none"
            />
          ) : (
            <span className="absolute bottom-2 left-3 text-6xl opacity-40 pointer-events-none">⚔</span>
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

        {/* XP estimée (pour l'instant non calculée, placeholder structuré) */}
        <span className="ml-auto text-[11px] font-mono uppercase tracking-wider text-white/40">
          XP esti · à venir
        </span>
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
}: {
  action: Extract<StepAction, { kind: 'farm-area' }>
}) {
  const subarea = useLiveQuery(() => db.subareas.get(action.subareaId), [action.subareaId])
  return (
    <div className="text-sm flex items-baseline gap-2 flex-wrap">
      <span className="text-white/60">Farm zone</span>
      <span className="font-display text-base text-gold-200">
        {subarea?.name ?? `#${action.subareaId}`}
      </span>
      {action.durationMin != null && (
        <span className="text-[11px] font-mono text-arcane-300">
          ~{action.durationMin} min
        </span>
      )}
    </div>
  )
}

/* --------- Travel to --------- */

function TravelToContent({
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
  return (
    <div className="text-sm flex items-baseline gap-2 flex-wrap">
      <span className="text-white/60">Déplacer →</span>
      <span className="font-display text-base text-gold-200">
        {parts.length > 0 ? parts.join(' · ') : 'destination à préciser'}
      </span>
    </div>
  )
}

/* --------- Reach level --------- */

function ReachLevelContent({
  action,
}: {
  action: Extract<StepAction, { kind: 'reach-level' }>
}) {
  return (
    <div className="text-sm flex items-baseline gap-2">
      <span className="text-white/60">Atteindre</span>
      <span className="font-display font-black text-xl text-gold-200 tabular-nums leading-none">
        Lv {action.level}
      </span>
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
  const playerLevel = useCharacterLevel()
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
