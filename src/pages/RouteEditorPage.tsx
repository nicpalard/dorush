import { Fragment, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { restrictToVerticalAxis, restrictToParentElement } from '@dnd-kit/modifiers'
import { db, type Achievement, type AchievementReward, type Dungeon, type Milestone, type Monster, type RushRoute, type Step, type StepActionInput } from '@/db/schema'
import { buildTimeline, type TimelineItem } from '@/features/routes/timeline'
import {
  estimateRouteLevels,
  type ActionLevelEstimate,
  type StepXpSummary,
} from '@/features/routes/xpEstimation'
import { useCharacterSettings } from '@/features/character/settings'
import { computeStuffWisdom } from '@/features/stuffs/wisdom'
import {
  addAction,
  addActionAt,
  createMilestone,
  createStep,
  deleteMilestone,
  deleteStep,
  removeAction,
  reorderActions,
  updateAction,
  updateMilestone,
  updateRoute,
  updateStep,
} from '@/features/routes/routeActions'
import { SortableActionRow } from '@/components/routes/SortableActionRow'
import { AddActionMenu } from '@/components/routes/AddActionMenu'

export function RouteEditorPage() {
  const { id } = useParams()
  const routeId = id ?? ''

  const route = useLiveQuery(() => db.routes.get(routeId), [routeId])
  const steps = useLiveQuery(
    () => db.steps.where('routeId').equals(routeId).toArray(),
    [routeId],
    [],
  )
  const milestones = useLiveQuery(
    () => db.milestones.where('routeId').equals(routeId).toArray(),
    [routeId],
    [],
  )

  // ⚠ tous les hooks (useMemo/useLiveQuery) DOIVENT être appelés avant les
  // early returns pour respecter les rules-of-hooks React.
  const dungeonIds = useMemo(() => {
    const set = new Set<number>()
    for (const s of steps ?? []) {
      for (const a of s.actions) {
        if (a.kind === 'dungeon-achievements') set.add(a.dungeonId)
      }
    }
    return [...set]
  }, [steps])
  const achievementIdsUsed = useMemo(() => {
    const set = new Set<number>()
    for (const s of steps ?? []) {
      for (const a of s.actions) {
        if (a.kind === 'dungeon-achievements') {
          for (const aid of a.achievementIds) set.add(aid)
        }
      }
    }
    return [...set]
  }, [steps])

  const dungeons = useLiveQuery(
    () => (dungeonIds.length > 0 ? db.dungeons.where('id').anyOf(dungeonIds).toArray() : []),
    [dungeonIds.join(',')],
    [] as Dungeon[],
  )
  const monsterIds = useMemo(() => {
    const set = new Set<number>()
    for (const d of dungeons ?? []) {
      for (const mid of d.monsterIds ?? []) set.add(mid)
    }
    return [...set]
  }, [dungeons])
  const monsters = useLiveQuery(
    () => (monsterIds.length > 0 ? db.monsters.where('id').anyOf(monsterIds).toArray() : []),
    [monsterIds.join(',')],
    [] as Monster[],
  )
  const achievements = useLiveQuery(
    () => (achievementIdsUsed.length > 0 ? db.achievements.where('id').anyOf(achievementIdsUsed).toArray() : []),
    [achievementIdsUsed.join(',')],
    [] as Achievement[],
  )
  const achievementRewards = useLiveQuery(
    () =>
      achievementIdsUsed.length > 0
        ? db.achievementRewards.where('achievementId').anyOf(achievementIdsUsed).toArray()
        : [],
    [achievementIdsUsed.join(',')],
    [] as AchievementReward[],
  )

  // Stuffs équipés au fil de la route → on calcule la sagesse de chacun pour
  // qu'à chaque `equip-stuff` le walker XP applique la nouvelle sagesse.
  const stuffIdsUsed = useMemo(() => {
    const set = new Set<string>()
    for (const s of steps ?? []) {
      for (const a of s.actions) {
        if (a.kind === 'equip-stuff') set.add(a.stuffId)
      }
    }
    return [...set]
  }, [steps])
  const stuffs = useLiveQuery(
    () => (stuffIdsUsed.length > 0 ? db.stuffs.where('id').anyOf(stuffIdsUsed).toArray() : []),
    [stuffIdsUsed.join(',')],
    [],
  )
  const stuffItemIds = useMemo(() => {
    const set = new Set<number>()
    for (const s of stuffs ?? []) {
      for (const v of Object.values(s.slots)) {
        if (typeof v === 'number') set.add(v)
      }
    }
    return [...set]
  }, [stuffs])
  const stuffItems = useLiveQuery(
    () => (stuffItemIds.length > 0 ? db.items.where('id').anyOf(stuffItemIds).toArray() : []),
    [stuffItemIds.join(',')],
    [],
  )
  const allEffects = useLiveQuery(() => db.effects.toArray(), [], [])
  const stuffSetIds = useMemo(() => {
    const set = new Set<number>()
    for (const it of stuffItems ?? []) {
      if (it.itemSetId != null) set.add(it.itemSetId)
    }
    return [...set]
  }, [stuffItems])
  const itemSets = useLiveQuery(
    () => (stuffSetIds.length > 0 ? db.itemSets.where('id').anyOf(stuffSetIds).toArray() : []),
    [stuffSetIds.join(',')],
    [],
  )
  const wisdomByStuffId = useMemo(() => {
    const itemsById = new Map((stuffItems ?? []).map((it) => [it.id, it]))
    const effectsById = new Map((allEffects ?? []).map((e) => [e.id, e]))
    const setsById = new Map((itemSets ?? []).map((s) => [s.id, s]))
    const out = new Map<string, number>()
    for (const s of stuffs ?? []) {
      out.set(s.id, computeStuffWisdom(s, itemsById, effectsById, setsById))
    }
    return out
  }, [stuffs, stuffItems, allEffects, itemSets])

  const charSettings = useCharacterSettings()
  const xpEstimate = useMemo(() => {
    const dungeonsById = new Map((dungeons ?? []).map((d) => [d.id, d]))
    const monsterMapById = new Map((monsters ?? []).map((m) => [m.id, m]))
    const achievementsById = new Map((achievements ?? []).map((a) => [a.id, a]))
    const rewardsByAchievementId = new Map<number, AchievementReward[]>()
    for (const r of achievementRewards ?? []) {
      if (r.achievementId == null) continue
      const arr = rewardsByAchievementId.get(r.achievementId) ?? []
      arr.push(r)
      rewardsByAchievementId.set(r.achievementId, arr)
    }
    if (!route || !steps) {
      return {
        byAction: new Map<string, ActionLevelEstimate>(),
        byStep: new Map<string, StepXpSummary>(),
        wisdomByActionId: new Map<string, number>(),
      }
    }
    return estimateRouteLevels({
      route,
      steps,
      dungeonsById,
      monsterMapById,
      achievementsById,
      rewardsByAchievementId,
      wisdomByStuffId,
      xpBonus: charSettings.xpBonus,
    })
  }, [route, steps, dungeons, monsters, achievements, achievementRewards, wisdomByStuffId, charSettings.xpBonus])
  const levelEstimates = xpEstimate.byAction
  const wisdomByActionId = xpEstimate.wisdomByActionId

  if (route === undefined) return <p className="text-white/80">Chargement…</p>
  if (!route) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Route introuvable.</p>
        <Link to="/routes" className="btn-ghost mt-4 inline-flex">Retour aux routes</Link>
      </div>
    )
  }

  const timeline = buildTimeline(steps, milestones)
  const totalActions = (steps ?? []).reduce((n, s) => n + s.actions.length, 0)

  return (
    <div className="space-y-6">
      <Link to="/routes" className="text-sm text-gold-300 hover:text-white">
        ← Retour aux routes
      </Link>

      {/* Header route (seul panel-parchment de la page) */}
      <header className="panel-parchment p-6 flex items-start gap-5 flex-wrap">
        <div className="flex-1 min-w-[240px]">
          <input
            value={route.name}
            onChange={(e) => updateRoute(route.id, { name: e.target.value })}
            className="w-full bg-transparent heading-dofus text-3xl text-gold-100 outline-none border-b border-transparent hover:border-gold-800/60 focus:border-gold-500 transition-colors"
          />
          <textarea
            value={route.description ?? ''}
            onChange={(e) => updateRoute(route.id, { description: e.target.value || undefined })}
            placeholder="Description / notes…"
            rows={2}
            className="mt-2 w-full bg-transparent resize-none text-sm text-white/80 placeholder:text-white/30 outline-none border-b border-transparent hover:border-gold-800/40 focus:border-gold-500 transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 text-sm text-gold-300">
          <LevelInput value={route.targetLevelStart} onChange={(v) => updateRoute(route.id, { targetLevelStart: v })} label="Lvl début" />
          <span className="text-white/30">→</span>
          <LevelInput value={route.targetLevelEnd} onChange={(v) => updateRoute(route.id, { targetLevelEnd: v })} label="Lvl fin" />
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono text-white/50 shrink-0">
          <span className="chip">{(steps ?? []).length} étapes</span>
          <span className="chip">{(milestones ?? []).length} milestones</span>
          <span className="chip">{totalActions} actions</span>
        </div>
      </header>

      {/* Timeline : ligne fine à gauche + flow vertical des items */}
      <div className="relative pl-10">
        {/* Rail vertical fin */}
        <div className="absolute left-[14px] top-1 bottom-12 w-px bg-gradient-to-b from-gold-500/60 via-gold-500/30 to-gold-500/10 pointer-events-none" />

        {timeline.length === 0 ? (
          <div className="py-12 text-center text-white/50">
            Aucune étape pour l'instant. Ajoute ta première en bas de page.
          </div>
        ) : (
          <div className="space-y-10">
            {timeline.map((item, idx) =>
              item.kind === 'step' ? (
                <StepBlock
                  key={item.id}
                  step={item}
                  index={countStepsBefore(timeline, idx)}
                  contextLevel={inferContextLevel(timeline, idx, route, xpEstimate.byStep)}
                  contextBreedId={inferContextBreedId(timeline, idx)}
                  levelEstimates={levelEstimates}
                  wisdomByActionId={wisdomByActionId}
                  summary={xpEstimate.byStep.get(item.id)}
                />
              ) : (
                <MilestoneBlock key={item.id} milestone={item} />
              ),
            )}
          </div>
        )}

        {/* Boutons d'ajout en bas de timeline */}
        <div className="mt-10 flex items-center gap-2 flex-wrap">
          <button
            className="btn-gold text-xs"
            onClick={() =>
              createStep({ routeId: route.id, title: `Étape ${(steps ?? []).length + 1}` })
            }
          >
            ⊕ Étape
          </button>
          <button
            className="btn-ghost text-xs"
            onClick={() => createMilestone({ routeId: route.id, label: 'Milestone' })}
          >
            ⬧ Milestone
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Step ---------- */

function StepBlock({
  step,
  index,
  contextLevel,
  contextBreedId,
  levelEstimates,
  wisdomByActionId,
  summary,
}: {
  step: Step
  index: number
  contextLevel?: number
  contextBreedId?: number
  levelEstimates: Map<string, ActionLevelEstimate>
  /** Sagesse en vigueur au début de chaque action — propagée par le walker. */
  wisdomByActionId: Map<string, number>
  /** Résumé XP/level computed pour ce step. Sert de placeholder dans les
   *  inputs `Lv. d'entrée/sortie` quand l'utilisateur ne les a pas saisis. */
  summary?: StepXpSummary
}) {
  const [showAdd, setShowAdd] = useState(false)
  const collapsed = step.collapsed === true
  const toggle = () => updateStep(step.id, { collapsed: !collapsed })

  return (
    <section className="relative">
      {/* Nœud étape : petit cercle numéroté sur le rail. Cliquable = toggle
       *  collapse — UX rapide quand on veut juste replier en survolant le rail. */}
      <button
        type="button"
        onClick={toggle}
        className="absolute -left-10 top-0.5 w-[28px] h-[28px] rounded-full flex items-center justify-center z-10
                   border-2 border-gold-500 bg-ink-900 font-display font-black text-[11px] text-gold-200
                   shadow-[0_0_6px_rgba(245,197,66,0.35)] hover:bg-gold-900/40 transition-colors cursor-pointer"
        title={`Étape ${index + 1} — ${collapsed ? 'déplier' : 'replier'}`}
        aria-label={`Étape ${index + 1} — ${collapsed ? 'déplier' : 'replier'}`}
        aria-expanded={!collapsed}
      >
        {index + 1}
      </button>

      {/* Titre + niveau in/out + delete, tout inline — pas de card englobante */}
      <header className="flex items-baseline gap-3 flex-wrap group/step">
        <button
          type="button"
          onClick={toggle}
          className="text-gold-300/60 hover:text-gold-200 transition-colors text-base leading-none -mr-1 self-center"
          aria-label={collapsed ? 'Déplier l\'étape' : 'Replier l\'étape'}
          title={collapsed ? 'Déplier' : 'Replier'}
        >
          {collapsed ? '▸' : '▾'}
        </button>
        <input
          value={step.title}
          onChange={(e) => updateStep(step.id, { title: e.target.value })}
          className="min-w-[200px] bg-transparent heading-dofus text-xl text-gold-100 outline-none border-b border-transparent hover:border-gold-800/60 focus:border-gold-500 transition-colors"
        />
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-white/60">
          <InlineLevel
            value={step.estimatedLevelStart}
            onChange={(v) => updateStep(step.id, { estimatedLevelStart: v })}
            title="Niv. d'entrée"
            computed={summary?.startLevel}
          />
          <span className="text-white/30">→</span>
          <InlineLevel
            value={step.estimatedLevelEnd}
            onChange={(v) => updateStep(step.id, { estimatedLevelEnd: v })}
            title="Niv. de sortie"
            computed={summary?.endLevel}
          />
        </div>
        {/* Résumé en mode replié — visible uniquement quand collapsed pour
         *  donner un aperçu sans avoir à déplier. */}
        {collapsed && (
          <button
            type="button"
            onClick={toggle}
            className="text-[11px] font-mono text-white/50 hover:text-white/80 transition-colors"
            title="Déplier l'étape"
          >
            {step.actions.length === 0
              ? 'vide'
              : `${step.actions.length} action${step.actions.length > 1 ? 's' : ''}`}
          </button>
        )}
        <button
          onClick={() => {
            if (confirm(`Supprimer « ${step.title} » ?`)) deleteStep(step.id)
          }}
          className="ml-auto text-white/30 hover:text-blood-400 text-sm opacity-0 group-hover/step:opacity-100 transition-opacity px-1"
          aria-label="Supprimer l'étape"
          title="Supprimer l'étape"
        >
          ✕
        </button>
      </header>

      {/* Tout le contenu (description + actions + bouton "ajouter") est masqué
       *  en mode replié. Le state local `showAdd` est réinitialisé via le
       *  re-mount lié au unmount du bloc — pas besoin de reset explicite. */}
      {!collapsed && (
        <>
          {/* Description optionnelle */}
          {(step.description || step.description === '') && step.description.length > 0 ? (
            <textarea
              value={step.description}
              onChange={(e) => updateStep(step.id, { description: e.target.value || undefined })}
              rows={1}
              className="mt-1 w-full bg-transparent resize-none text-[12px] text-white/60 outline-none"
            />
          ) : null}

          {/* Actions — empilées direct, pas de container.
           *  On threade le `breedId courant` : pour chaque action on prend la
           *  classe la plus récente vue depuis le début de la route (change-breed
           *  dans les steps précédents = contextBreedId, puis change-breed dans
           *  ce step au fur et à mesure).
           *  Drag-and-drop intra-step via dnd-kit — chaque step a son propre
           *  contexte (les actions ne traversent pas les étapes pour l'instant). */}
          <SortableActions
            step={step}
            contextLevel={contextLevel}
            contextBreedId={contextBreedId}
            levelEstimates={levelEstimates}
            wisdomByActionId={wisdomByActionId}
            stepStartLevel={summary?.startLevel}
          />

          {/* Le "+" morph en rangée d'icônes Dofus à l'ouverture. */}
          <div className="mt-3">
            {showAdd ? (
              <AddActionMenu
                contextLevel={summary?.endLevel ?? contextLevel}
                onCreate={async (action: StepActionInput) => {
                  await addAction(step.id, action)
                  setShowAdd(false)
                }}
                onCancel={() => setShowAdd(false)}
              />
            ) : (
              <button
                onClick={() => setShowAdd(true)}
                className="flex items-center gap-3 text-white/50 hover:text-gold-200 group/add transition-colors"
                aria-label="Ajouter une action"
              >
                <span className="w-12 h-12 rounded-sm border-2 border-arcane-500/40 group-hover/add:border-gold-500 group-hover/add:bg-gold-500/10 flex items-center justify-center text-2xl font-mono transition-colors">
                  +
                </span>
                <span className="text-[11px] font-mono uppercase tracking-widest">
                  Ajouter une action
                </span>
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

/* ---------- Actions sortables d'une étape ---------- */

/**
 * Liste d'actions d'une étape, drag-and-droppable verticalement.
 * Chaque step a son propre `DndContext` — les actions ne traversent pas les
 * étapes (ça serait une feature séparée plus invasive : il faudrait un
 * contexte au niveau de la route entière + résolution du step de destination).
 *
 * Le `currentBreedId` est re-calculé à chaque rendu depuis `step.actions`
 * dans son ordre courant — quand on drop, `reorderActions` met à jour Dexie,
 * la liveQuery refresh, et le contextBreedId de chaque ligne s'ajuste.
 */
function SortableActions({
  step,
  contextLevel,
  contextBreedId,
  levelEstimates,
  wisdomByActionId,
  stepStartLevel,
}: {
  step: Step
  contextLevel?: number
  contextBreedId?: number
  levelEstimates: Map<string, ActionLevelEstimate>
  /** Sagesse rolling propagée par le walker. */
  wisdomByActionId: Map<string, number>
  /** Niveau computed à l'entrée de ce step (depuis byStep). Sert de point
   *  de départ pour le rolling level position-par-position au sein du step. */
  stepStartLevel?: number
}) {
  // index où le menu d'insertion est ouvert (0 = avant la 1re action,
  // n = après la nème). null = aucun menu ouvert.
  const [insertingAt, setInsertingAt] = useState<number | null>(null)

  const sensors = useSensors(
    // distance: 6px évite que le clic sur l'icône (qui ouvre certaines modales
    // dans les sous-composants) ne déclenche un drag par accident.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const itemIds = step.actions.map((a) => a.id)

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = itemIds.indexOf(String(active.id))
    const newIndex = itemIds.indexOf(String(over.id))
    if (oldIndex === -1 || newIndex === -1) return
    const newOrder = arrayMove(itemIds, oldIndex, newIndex)
    void reorderActions(step.id, newOrder)
  }

  // Threading du breedId : doit suivre l'ordre VISUEL courant (= step.actions).
  let currentBreedId = contextBreedId

  // Rolling level position-par-position : pour chaque action on calcule le
  // niveau au moment où elle se joue (= entryLevel si l'action a une estimate,
  // sinon le niveau "courant" inchangé). Permet de passer aux modals d'édition
  // / d'insertion le BON contextLevel — celui de l'instant de la route, pas
  // l'endLevel global du step.
  const rollingStart = stepStartLevel ?? contextLevel
  const entryLevels: number[] = [] // entryLevels[i] = niveau avant action i
  let rolling = rollingStart
  for (const a of step.actions) {
    entryLevels.push(rolling ?? 0)
    const est = levelEstimates.get(a.id)
    if (est) rolling = est.level // après cette action
  }
  const exitLevelOf = (i: number): number | undefined => {
    // Niveau APRÈS l'action i (= entryLevel de i+1 si existe, sinon recalcul).
    if (i + 1 < entryLevels.length) return entryLevels[i + 1]
    const est = levelEstimates.get(step.actions[i].id)
    return est ? est.level : entryLevels[i]
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
    >
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="mt-3">
          {/* Slot avant la 1re action — uniquement si la liste n'est pas vide
           *  (sinon le bouton "Ajouter une action" en bas de step suffit). */}
          {step.actions.length > 0 && (
            <InsertSlot
              isOpen={insertingAt === 0}
              contextLevel={rollingStart}
              onOpen={() => setInsertingAt(0)}
              onCancel={() => setInsertingAt(null)}
              onCreate={async (a) => {
                await addActionAt(step.id, a, 0)
                setInsertingAt(null)
              }}
            />
          )}
          {step.actions.map((a, i) => {
            const rowBreedId = currentBreedId
            if (a.kind === 'change-breed') currentBreedId = a.breedId
            const insertIndex = i + 1
            const isLast = insertIndex === step.actions.length
            const actionContextLevel = entryLevels[i] ?? contextLevel
            return (
              <Fragment key={a.id}>
                <SortableActionRow
                  id={a.id}
                  action={a}
                  contextLevel={actionContextLevel}
                  contextBreedId={rowBreedId}
                  contextWisdom={wisdomByActionId.get(a.id)}
                  xpEstimate={levelEstimates.get(a.id)}
                  onRemove={() => removeAction(step.id, a.id)}
                  onUpdate={(patch) => updateAction(step.id, a.id, patch)}
                />
                {/* Pas de slot APRÈS la dernière action — le bouton "Ajouter
                 *  une action" en bas de step joue ce rôle.
                 *  contextLevel du slot = niveau APRÈS l'action i (le futur
                 *  insert se joue après celle-ci). */}
                {!isLast && (
                  <InsertSlot
                    isOpen={insertingAt === insertIndex}
                    contextLevel={exitLevelOf(i)}
                    onOpen={() => setInsertingAt(insertIndex)}
                    onCancel={() => setInsertingAt(null)}
                    onCreate={async (action) => {
                      await addActionAt(step.id, action, insertIndex)
                      setInsertingAt(null)
                    }}
                  />
                )}
              </Fragment>
            )
          })}
        </div>
      </SortableContext>
    </DndContext>
  )
}

/**
 * Zone d'insertion entre deux actions. Idle = invisible (juste de l'espace
 * vertical), hover = ligne dorée + pill "+ Insérer". Click = ouvre
 * `AddActionMenu` inline en remplacement.
 *
 * Sa hauteur idle (h-8 = 32px) reproduit l'ancien `space-y-8` entre actions
 * pour que le visuel ne change pas tant qu'aucun slot n'est ouvert.
 */
function InsertSlot({
  isOpen,
  contextLevel,
  onOpen,
  onCancel,
  onCreate,
}: {
  isOpen: boolean
  contextLevel?: number
  onOpen: () => void
  onCancel: () => void
  onCreate: (a: StepActionInput) => Promise<void> | void
}) {
  if (isOpen) {
    return (
      <div className="py-3">
        <AddActionMenu
          contextLevel={contextLevel}
          onCreate={(a) => void onCreate(a)}
          onCancel={onCancel}
        />
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Insérer une action ici"
      title="Insérer une action ici"
      className="group/ins relative block w-full h-8 flex items-center justify-center"
    >
      <span className="absolute left-0 right-0 h-px bg-gold-500/0 group-hover/ins:bg-gold-500/40 transition-colors" />
      <span className="relative z-10 text-[10px] font-mono uppercase tracking-widest text-gold-300/0 group-hover/ins:text-gold-300 bg-ink-950 px-2 py-0.5 rounded-sm border border-gold-500/0 group-hover/ins:border-gold-500/50 transition-colors">
        + Insérer
      </span>
    </button>
  )
}

/* ---------- Milestone ---------- */

function MilestoneBlock({ milestone }: { milestone: Milestone }) {
  return (
    <section className="relative group/ms">
      {/* Losange arcane sur le rail */}
      <div
        className="absolute -left-10 top-1 w-[18px] h-[18px] rotate-45 z-10 ml-[5px]
                   border-2 border-arcane-400 bg-gradient-to-br from-arcane-500/60 to-arcane-800/60
                   shadow-[0_0_6px_rgba(122,101,192,0.5)]"
        title={milestone.label}
      />

      <div className="flex items-center gap-3 py-1 flex-wrap">
        <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-arcane-300 shrink-0">
          ⬧ Milestone
        </span>
        <input
          value={milestone.label}
          onChange={(e) => updateMilestone(milestone.id, { label: e.target.value })}
          className="flex-1 min-w-[160px] bg-transparent text-base font-semibold text-white outline-none border-b border-transparent hover:border-arcane-500/40 focus:border-arcane-400 transition-colors"
        />
        <div className="flex items-center gap-1 text-[11px] font-mono text-white/60 shrink-0">
          <span className="uppercase tracking-wider">Lvl</span>
          <InlineLevel
            value={milestone.targetLevel}
            onChange={(v) => updateMilestone(milestone.id, { targetLevel: v })}
          />
        </div>
        <button
          onClick={() => {
            if (confirm(`Supprimer « ${milestone.label} » ?`)) deleteMilestone(milestone.id)
          }}
          className="text-white/30 hover:text-blood-400 text-sm opacity-0 group-hover/ms:opacity-100 transition-opacity px-1"
          aria-label="Supprimer le milestone"
        >
          ✕
        </button>
      </div>
    </section>
  )
}

/* ---------- Inputs niveau ---------- */

function LevelInput({
  value,
  onChange,
  label,
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  label: string
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="uppercase tracking-wider text-[10px] text-white/60">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        value={value ?? ''}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, '')
          onChange(raw === '' ? undefined : Math.min(200, Math.max(1, Number(raw))))
        }}
        placeholder="—"
        className="w-16 bg-ink-900/60 border border-gold-800/60 rounded-sm px-2 py-1 text-center tabular-nums text-gold-50 placeholder:text-white/20 focus:outline-none focus:border-gold-500"
      />
    </label>
  )
}

function InlineLevel({
  value,
  onChange,
  title,
  computed,
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  title?: string
  /** Valeur dérivée (ex: niveau computed depuis l'XP route). Sert de placeholder
   *  visible (couleur mossy) quand l'utilisateur n'a rien saisi — il voit donc
   *  le niveau projeté sans avoir à figer une valeur manuelle. */
  computed?: number
}) {
  const placeholder = computed != null ? String(computed) : '—'
  return (
    <input
      type="text"
      inputMode="numeric"
      title={title}
      value={value ?? ''}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, '')
        onChange(raw === '' ? undefined : Math.min(200, Math.max(1, Number(raw))))
      }}
      placeholder={placeholder}
      className="w-12 bg-ink-900/60 border border-gold-800/40 rounded-sm px-1.5 py-0.5 text-center tabular-nums text-white/90 placeholder:text-moss-300/70 focus:outline-none focus:border-gold-500"
    />
  )
}

/* ---------- Helpers ---------- */

function countStepsBefore(items: TimelineItem[], untilIdx: number): number {
  let n = 0
  for (let i = 0; i < untilIdx; i++) {
    if (items[i].kind === 'step') n += 1
  }
  return n
}

/**
 * Dernière classe sélectionnée dans le timeline avant un step donné.
 * Utilisé comme fallback pour l'avatar des actions equip-stuff.
 */
function inferContextBreedId(
  timeline: TimelineItem[],
  stepIdx: number,
): number | undefined {
  for (let i = stepIdx; i >= 0; i--) {
    const item = timeline[i]
    if (item.kind !== 'step') continue
    // Dans le step courant, on ne prend que les actions AVANT la prochaine
    // equip-stuff — mais comme on est à la résolution du step lui-même, on
    // regarde toutes les actions change-breed du step et des steps précédents.
    for (let j = item.actions.length - 1; j >= 0; j--) {
      const a = item.actions[j]
      if (a.kind === 'change-breed') return a.breedId
    }
  }
  return undefined
}

function inferContextLevel(
  timeline: TimelineItem[],
  stepIdx: number,
  route: RushRoute,
  byStep: Map<string, StepXpSummary>,
): number | undefined {
  const item = timeline[stepIdx]
  if (item.kind === 'step') {
    if (item.estimatedLevelEnd != null) return item.estimatedLevelEnd
    if (item.estimatedLevelStart != null) return item.estimatedLevelStart
    // Fallback principal : niveau computed à la sortie du step (rolling XP).
    // C'est ce qui rend le `contextLevel` "vivant" tout au long de la route
    // au lieu de rester figé sur targetLevelStart.
    const s = byStep.get(item.id)
    if (s != null) return s.endLevel
  }
  for (let d = 1; d < timeline.length; d++) {
    const before = timeline[stepIdx - d]
    if (before && before.kind === 'milestone' && before.targetLevel != null) {
      return before.targetLevel
    }
    const after = timeline[stepIdx + d]
    if (after && after.kind === 'milestone' && after.targetLevel != null) {
      return after.targetLevel
    }
  }
  return route.targetLevelEnd ?? route.targetLevelStart
}
