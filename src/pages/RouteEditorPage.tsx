import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Milestone, type RushRoute, type Step, type StepActionInput } from '@/db/schema'
import { buildTimeline, type TimelineItem } from '@/features/routes/timeline'
import {
  addAction,
  createMilestone,
  createStep,
  deleteMilestone,
  deleteStep,
  removeAction,
  updateAction,
  updateMilestone,
  updateRoute,
  updateStep,
} from '@/features/routes/routeActions'
import { ActionRow } from '@/components/routes/ActionRow'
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
                  contextLevel={inferContextLevel(timeline, idx, route)}
                  contextBreedId={inferContextBreedId(timeline, idx)}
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
}: {
  step: Step
  index: number
  contextLevel?: number
  contextBreedId?: number
}) {
  const [showAdd, setShowAdd] = useState(false)

  return (
    <section className="relative">
      {/* Nœud étape : petit cercle numéroté sur le rail */}
      <div
        className="absolute -left-10 top-0.5 w-[28px] h-[28px] rounded-full flex items-center justify-center z-10
                   border-2 border-gold-500 bg-ink-900 font-display font-black text-[11px] text-gold-200
                   shadow-[0_0_6px_rgba(245,197,66,0.35)]"
        title={`Étape ${index + 1}`}
      >
        {index + 1}
      </div>

      {/* Titre + niveau in/out + delete, tout inline — pas de card englobante */}
      <header className="flex items-baseline gap-3 flex-wrap group/step">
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
          />
          <span className="text-white/30">→</span>
          <InlineLevel
            value={step.estimatedLevelEnd}
            onChange={(v) => updateStep(step.id, { estimatedLevelEnd: v })}
            title="Niv. de sortie"
          />
        </div>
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
       *  ce step au fur et à mesure). */}
      <div className="mt-3 space-y-8">
        {(() => {
          let currentBreedId = contextBreedId
          return step.actions.map((a) => {
            const rowBreedId = currentBreedId
            if (a.kind === 'change-breed') currentBreedId = a.breedId
            return (
              <ActionRow
                key={a.id}
                action={a}
                contextLevel={contextLevel}
                contextBreedId={rowBreedId}
                onRemove={() => removeAction(step.id, a.id)}
                onUpdate={(patch) => updateAction(step.id, a.id, patch)}
              />
            )
          })
        })()}
      </div>

      {/* Le "+" morph en rangée d'icônes Dofus à l'ouverture. */}
      <div className="mt-3">
        {showAdd ? (
          <AddActionMenu
            contextLevel={contextLevel}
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
    </section>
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
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  title?: string
}) {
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
      placeholder="—"
      className="w-12 bg-ink-900/60 border border-gold-800/40 rounded-sm px-1.5 py-0.5 text-center tabular-nums text-white/90 placeholder:text-white/20 focus:outline-none focus:border-gold-500"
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
): number | undefined {
  const item = timeline[stepIdx]
  if (item.kind === 'step') {
    if (item.estimatedLevelEnd != null) return item.estimatedLevelEnd
    if (item.estimatedLevelStart != null) return item.estimatedLevelStart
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
