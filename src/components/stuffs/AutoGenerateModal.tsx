// Modale d'auto-génération du meilleur stuff selon des critères utilisateur.
//
// Cycle de vie :
//   1. L'utilisateur configure (preset, éléments, axe, PA/PM/PO min, beam, budget).
//   2. Clic "Générer" → construit le snapshot (lecture Dexie, Pareto-pruning),
//      puis lance le solveur dans un Web Worker.
//   3. Pendant le run : barre de progression, meilleur score live, bouton Stop.
//   4. Fin (ou stop) : affiche le résultat + bouton Appliquer qui écrit dans
//      `stuff.slots` via les actions existantes.

import { useEffect, useRef, useState } from 'react'
import type { Stuff } from '@/db/schema'
import {
  buildDamagePreset,
  buildSnapshot,
  optimizeInWorker,
  type DamageAxis,
  type DamageElement,
  type OptimizeRun,
  type SolutionSlots,
} from '@/features/stuffs/optimize'
import { equipItem } from '@/features/stuffs/stuffActions'
import { SLOTS, type StuffSlotId } from '@/features/stuffs/slots'

interface Props {
  stuff: Stuff
  onClose: () => void
}

const ELEMENTS: Array<{ id: DamageElement; label: string }> = [
  { id: 'earth',   label: 'Terre' },
  { id: 'fire',    label: 'Feu' },
  { id: 'water',   label: 'Eau' },
  { id: 'air',     label: 'Air' },
  { id: 'neutral', label: 'Neutre' },
]

const AXES: Array<{ id: DamageAxis; label: string }> = [
  { id: 'all',      label: 'Tous' },
  { id: 'melee',    label: 'Mêlée' },
  { id: 'distance', label: 'Distance' },
  { id: 'spell',    label: 'Sort' },
  { id: 'weapon',   label: 'Arme' },
]

const TIME_BUDGETS: Array<{ label: string; ms: number }> = [
  { label: '10 s',   ms: 10_000 },
  { label: '30 s',   ms: 30_000 },
  { label: '2 min',  ms: 120_000 },
  { label: '5 min',  ms: 300_000 },
  { label: 'Illimité', ms: 0 },
]

type Phase = 'idle' | 'building' | 'running' | 'done' | 'error'

export function AutoGenerateModal({ stuff, onClose }: Props) {
  const [elements, setElements] = useState<DamageElement[]>(['earth'])
  const [axis, setAxis] = useState<DamageAxis>('all')
  const [minPa, setMinPa] = useState<number>(12)
  const [minPm, setMinPm] = useState<number>(6)
  const [minPo, setMinPo] = useState<number>(0)
  const [keepLocked, setKeepLocked] = useState<boolean>(false)
  const [beamPerSlot, setBeamPerSlot] = useState<number>(30)
  const [timeBudgetMs, setTimeBudgetMs] = useState<number>(10_000)

  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{
    nodes: number
    bestScore: number
    bestSlots: SolutionSlots
    elapsedMs: number
    timedOut?: boolean
  } | null>(null)

  const runRef = useRef<OptimizeRun | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (phase === 'running' || phase === 'building') return
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, phase])

  useEffect(() => () => { runRef.current?.cancel() }, [])

  async function launch() {
    setError(null)
    setProgress(null)
    setPhase('building')

    try {
      const score = buildDamagePreset({ elements, axis })
      const maxLevel = stuff.targetLevel ?? 200

      const snapshot = await buildSnapshot({
        score,
        constraints: {
          maxLevel,
          beamPerSlot,
        },
      })

      const lockedSlots: StuffSlotId[] = keepLocked
        ? (Object.keys(stuff.slots) as StuffSlotId[]).filter((s) => stuff.slots[s] != null)
        : []

      setPhase('running')
      const run = optimizeInWorker({
        snapshot,
        constraints: {
          maxLevel,
          minPa: minPa || undefined,
          minPm: minPm || undefined,
          minPo: minPo || undefined,
          lockedSlots,
          beamPerSlot,
          timeBudgetMs,
        },
        initialSlots: keepLocked ? stuff.slots : undefined,
        onProgress: (p) => {
          setProgress({
            nodes: p.nodes,
            bestScore: p.bestScore,
            bestSlots: p.bestSlots,
            elapsedMs: p.elapsedMs,
          })
        },
      })
      runRef.current = run

      const result = await run.promise
      runRef.current = null
      setProgress({
        nodes: result.nodes,
        bestScore: result.bestScore,
        bestSlots: result.bestSlots,
        elapsedMs: result.elapsedMs,
        timedOut: result.timedOut,
      })
      setPhase('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setPhase('error')
    }
  }

  function stop() {
    runRef.current?.cancel()
  }

  async function apply() {
    if (!progress) return
    const slots = progress.bestSlots
    // On passe par equipItem pour bénéficier du updatedAt + live queries.
    for (const s of SLOTS) {
      const want = slots[s.id]
      const have = stuff.slots[s.id]
      if (want === have) continue
      await equipItem(stuff.id, s.id, want ?? null)
    }
    onClose()
  }

  const running = phase === 'running' || phase === 'building'

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 backdrop-blur-sm p-4 pt-16 animate-fade-in-up"
      onClick={() => { if (!running) onClose() }}
    >
      <div
        className="panel-parchment w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              Auto-génération
            </div>
            <h2 className="heading-dofus text-xl mt-1">Optimiser « {stuff.name} »</h2>
          </div>
          <button
            onClick={onClose}
            disabled={running}
            className="btn-ghost text-xs shrink-0 disabled:opacity-40"
          >
            Fermer
          </button>
        </header>

        <div className="overflow-auto flex-1 p-6 space-y-5">
          {/* Preset (un seul pour l'instant) */}
          <Section title="Objectif">
            <div className="text-xs font-mono text-gold-300/80">
              Preset : <span className="text-white">Dommages</span>
              <span className="text-white/30"> (d'autres presets arriveront)</span>
            </div>
          </Section>

          <Section title="Éléments">
            <div className="flex flex-wrap gap-2">
              {ELEMENTS.map((e) => {
                const active = elements.includes(e.id)
                return (
                  <button
                    key={e.id}
                    type="button"
                    disabled={running}
                    onClick={() => {
                      setElements((curr) =>
                        curr.includes(e.id) ? curr.filter((x) => x !== e.id) : [...curr, e.id],
                      )
                    }}
                    className={`px-3 py-1.5 rounded-sm border text-xs font-mono uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-gold-500/20 border-gold-500 text-gold-100'
                        : 'border-arcane-500/40 text-white/70 hover:border-gold-500/60 hover:text-white'
                    } disabled:opacity-40`}
                  >
                    {e.label}
                  </button>
                )
              })}
            </div>
          </Section>

          <Section title="Axe de dommages">
            <div className="flex flex-wrap gap-2">
              {AXES.map((a) => {
                const active = axis === a.id
                return (
                  <button
                    key={a.id}
                    type="button"
                    disabled={running}
                    onClick={() => setAxis(a.id)}
                    className={`px-3 py-1.5 rounded-sm border text-xs font-mono uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-arcane-500/20 border-arcane-500 text-arcane-100'
                        : 'border-arcane-500/40 text-white/70 hover:border-arcane-500/60 hover:text-white'
                    } disabled:opacity-40`}
                  >
                    {a.label}
                  </button>
                )
              })}
            </div>
          </Section>

          <Section title="Contraintes">
            <div className="grid grid-cols-3 gap-3 text-xs font-mono">
              <MinInput label="PA min" value={minPa} onChange={setMinPa} disabled={running} />
              <MinInput label="PM min" value={minPm} onChange={setMinPm} disabled={running} />
              <MinInput label="PO min" value={minPo} onChange={setMinPo} disabled={running} />
            </div>
            <label className="mt-3 flex items-start gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepLocked}
                onChange={(e) => setKeepLocked(e.target.checked)}
                disabled={running}
                className="mt-0.5 h-4 w-4 accent-gold-500 cursor-pointer"
              />
              <span className="text-xs text-white/70 leading-snug">
                Conserver les slots déjà équipés (les items actuels seront verrouillés).
              </span>
            </label>
          </Section>

          <Section title="Exhaustivité">
            <div className="grid grid-cols-2 gap-4 text-xs font-mono">
              <div>
                <div className="text-white/50 uppercase tracking-wider text-[10px] mb-1">
                  Candidats par slot (beam)
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={beamPerSlot}
                  onChange={(e) => setBeamPerSlot(Number(e.target.value))}
                  disabled={running}
                  className="w-full accent-gold-500 disabled:opacity-40"
                />
                <div className="text-white/80 text-sm text-center">{beamPerSlot}</div>
              </div>
              <div>
                <div className="text-white/50 uppercase tracking-wider text-[10px] mb-1">
                  Budget temps
                </div>
                <select
                  value={timeBudgetMs}
                  onChange={(e) => setTimeBudgetMs(Number(e.target.value))}
                  disabled={running}
                  className="w-full bg-ink-900/60 border border-gold-800/40 rounded-sm px-2 py-1.5 text-white/90 focus:outline-none focus:border-gold-500 disabled:opacity-40"
                >
                  {TIME_BUDGETS.map((b) => (
                    <option key={b.ms} value={b.ms}>{b.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </Section>

          {progress && (
            <Section title={phase === 'done' ? 'Résultat' : 'Progression'}>
              <ProgressPanel progress={progress} phase={phase} stuff={stuff} />
            </Section>
          )}

          {error && (
            <div className="p-3 rounded-sm border border-blood-500/50 bg-blood-900/30 text-blood-200 text-xs font-mono">
              Erreur : {error}
            </div>
          )}
        </div>

        <footer className="px-6 py-4 border-t border-arcane-500/30 flex items-center gap-3 justify-end">
          {phase === 'idle' || phase === 'error' || phase === 'done' ? (
            <>
              {phase === 'done' && progress && (
                <button onClick={apply} className="btn-ghost text-sm border-gold-500 text-gold-100 hover:bg-gold-500/10">
                  ✓ Appliquer
                </button>
              )}
              <button
                onClick={launch}
                disabled={elements.length === 0}
                className="btn-ghost text-sm border-arcane-500 text-arcane-100 hover:bg-arcane-500/10 disabled:opacity-40"
              >
                {phase === 'done' ? '↻ Relancer' : '✨ Générer'}
              </button>
            </>
          ) : (
            <button onClick={stop} className="btn-ghost text-sm border-blood-500 text-blood-200 hover:bg-blood-500/10">
              ◼ Stop
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-display uppercase tracking-wider text-[11px] text-gold-300 mb-2">
        {title}
      </h3>
      {children}
    </div>
  )
}

function MinInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  disabled?: boolean
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-white/50 uppercase tracking-wider text-[10px]">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        value={value || ''}
        disabled={disabled}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, '')
          onChange(raw === '' ? 0 : Number(raw))
        }}
        placeholder="0"
        className="w-full bg-ink-900/60 border border-gold-800/40 rounded-sm px-2 py-1 text-center tabular-nums text-white/90 placeholder:text-white/20 focus:outline-none focus:border-gold-500 disabled:opacity-40"
      />
    </label>
  )
}

interface ProgressState {
  nodes: number
  bestScore: number
  bestSlots: SolutionSlots
  elapsedMs: number
  timedOut?: boolean
}

function ProgressPanel({
  progress,
  phase,
  stuff,
}: {
  progress: ProgressState
  phase: Phase
  stuff: Stuff
}) {
  const equippedCount = Object.values(progress.bestSlots).filter((v) => v != null).length
  const changedCount = SLOTS.reduce((acc, s) => {
    const before = stuff.slots[s.id]
    const after = progress.bestSlots[s.id]
    return acc + (before !== after ? 1 : 0)
  }, 0)
  return (
    <div className="space-y-2 text-xs font-mono">
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Score" value={Math.round(progress.bestScore).toLocaleString('fr-FR')} tone="gold" />
        <StatTile label="Temps" value={`${(progress.elapsedMs / 1000).toFixed(1)}s`} />
        <StatTile label="Nœuds" value={progress.nodes.toLocaleString('fr-FR')} />
      </div>
      <div className="text-white/60">
        {equippedCount}/{SLOTS.length} slots équipés · {changedCount} changement{changedCount > 1 ? 's' : ''} vs stuff actuel
      </div>
      {phase === 'done' && progress.timedOut && (
        <div className="text-amber-400">
          ⚠ Budget temps atteint — meilleur résultat trouvé jusque-là. Relance avec plus de temps pour explorer davantage.
        </div>
      )}
    </div>
  )
}

function StatTile({ label, value, tone }: { label: string; value: string; tone?: 'gold' }) {
  const color = tone === 'gold' ? 'text-gold-200' : 'text-white/80'
  return (
    <div className="p-2 rounded-sm bg-ink-900/60 border border-arcane-500/20">
      <div className="text-[10px] uppercase tracking-wider text-white/50">{label}</div>
      <div className={`text-base tabular-nums ${color}`}>{value}</div>
    </div>
  )
}
