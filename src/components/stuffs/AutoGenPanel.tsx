// Panneau "Mode auto-gen" — version inline du builder, vit dans la colonne
// droite de StuffDetailPage quand le mode est actif (à la place des stats
// résistances/forgemagie/panoplies).
//
// Responsabilité : le formulaire (presets + caracs + options) et le pilotage
// du solveur. La VISUALISATION (slots qui se remplissent, locks) vit dans le
// parent — le panel signale chaque progress via `onProposedSlots` pour que le
// parent reflète la proposition dans la grille existante.
//
// Cycle de vie :
//   1. L'utilisateur configure (preset → form rempli → ajustements)
//   2. Clic "Générer" → progress live, le parent voit les slots se remplir
//   3. Fin : panneau résultat + bouton "Appliquer" qui délègue au parent

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Stuff, type Characteristic } from '@/db/schema'
import { useCharacterSettings } from '@/features/character/settings'
import {
  buildDamageByChar,
  buildSnapshot,
  createEmptyParams,
  optimizeInWorker,
  PRESETS,
  type DamageAxis,
  type DamageElement,
  type OptimizeParams,
  type OptimizeRun,
  type SearchParams,
  type SlotScores,
  type SolutionSlots,
} from '@/features/stuffs/optimize'
import { useItemProvidedCharIds } from '@/features/stuffs/optimize/charSpace'
import { SECTIONS } from '@/features/stuffs/optimize/charSections'
import type { StuffSlotId } from '@/features/stuffs/slots'
import { basePaAtLevel } from '@/features/stuffs/stats'
import { spellElementToKey, useElementLabels, type SpellElementKey } from '@/features/elements/labels'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'

interface Props {
  stuff: Stuff
  /** Slots actuellement verrouillés par l'utilisateur (l'item courant y reste).
   *  Géré par le parent via clic droit sur la grille. */
  lockedSlots: StuffSlotId[]
  /** Appelé à chaque message progress du solveur — le parent met à jour le
   *  rendu des slots pour refléter la proposition courante. `null` = pas de
   *  proposition active (idle ou exit). */
  onProposedSlots: (slots: SolutionSlots | null) => void
  /** Score marginal par slot — passé au parent pour qu'il l'affiche en badge
   *  sur la cellule + en ligne dans le tooltip. */
  onProposedScores: (scores: SlotScores | null) => void
  /** Appliquer la proposition courante. Pas d'argument : le parent utilise
   *  son propre `proposedSlots` (qui contient les éventuels swaps manuels via
   *  les alternatives). Le panel n'a que la version brute du solveur. */
  onApply: () => void
  /** Sortir du mode auto-gen. */
  onExit: () => void
}

const ELEMENT_IDS: DamageElement[] = ['earth', 'fire', 'water', 'air', 'neutral']

const AXES: Array<{ id: DamageAxis; label: string }> = [
  { id: 'all',      label: 'Tous' },
  { id: 'melee',    label: 'Mêlée' },
  { id: 'distance', label: 'Distance' },
  { id: 'spell',    label: 'Sort' },
  { id: 'weapon',   label: 'Arme' },
]

type Phase = 'idle' | 'building' | 'running' | 'done' | 'error'

/** Caracs combat exposées en permanence au-dessus des sections repliables —
 *  on les retire de leur section pour éviter les doublons. */
const ALWAYS_VISIBLE_CHAR_IDS: readonly number[] = [1, 23, 19] // PA, PM, Portée

/** Caracs où on n'expose que la "cible" (min), sans poids. Sémantique :
 *  "atteindre cette valeur, sans plus chercher à la maximiser au-delà".
 *  Naturellement plafonnées en jeu (PA=12, PM=6, etc.) ou sans valeur
 *  marginale au-delà d'un seuil pratique (CC% à 100%, Invo à 4-6 max).
 *  Toutes les autres caracs n'exposent QUE le poids (= maximiser). */
const TARGET_ONLY_CHAR_IDS: ReadonlySet<number> = new Set([
  1,   // PA
  23,  // PM
  19,  // Portée
  18,  // Critique (CC%)
  26,  // Invocations
])

const BASE_KEY_TO_CHAR: Record<string, number> = {
  strength:     10,
  chance:       13,
  agility:      14,
  intelligence: 15,
  vitality:     11,
  wisdom:       12,
}

export function AutoGenPanel({
  stuff,
  lockedSlots,
  onProposedSlots,
  onProposedScores,
  onApply,
  onExit,
}: Props) {
  const [params, setParams] = useState<OptimizeParams>(() => initParams(stuff))
  const [damageElements, setDamageElements] = useState<DamageElement[]>(['earth'])
  const [damageAxis, setDamageAxis] = useState<DamageAxis>('all')
  // Crit OFF par défaut : sans CC% poursuivi, le Dmg crit flat ne contribue
  // presque rien à l'espérance. On les couple via un seul toggle.
  const [damageCrit, setDamageCrit] = useState(false)
  const [activePresetId, setActivePresetId] = useState<string | null>(null)
  // Sections actuellement DÉPLIÉES. Default vide = tout replié pour ne pas
  // noyer l'utilisateur — il déplie ce qu'il veut, ou un preset déplie
  // automatiquement les sections concernées.
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())

  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{
    iteration: number
    bestScore: number
    bestSlots: SolutionSlots
    elapsedMs: number
    feasible?: boolean
    reason?: string
  } | null>(null)
  const runRef = useRef<OptimizeRun | null>(null)

  const elementLabels = useElementLabels()
  const characteristics = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const providedChars = useItemProvidedCharIds()
  // Profil joueur — alimente les criterions PG/PS/Ps/Pa/PE/PJ pendant la solve.
  const characterSettings = useCharacterSettings()

  useEffect(() => () => { runRef.current?.cancel() }, [])

  const running = phase === 'running' || phase === 'building'

  // Filtre + groupement des caracs.
  const filteredChars = useMemo(() => {
    if (!characteristics) return []
    return characteristics.filter((c) => {
      if (!c.name || c.name.trim() === '') return false
      if (providedChars.size === 0) return true
      return providedChars.has(c.id)
    })
  }, [characteristics, providedChars])
  // PA / PM / Portée — toujours visibles en bandeau au-dessus des sections.
  // Filtrés des sections pour ne pas apparaître deux fois.
  const alwaysVisibleChars = useMemo(() => {
    const out: Characteristic[] = []
    for (const id of ALWAYS_VISIBLE_CHAR_IDS) {
      const c = filteredChars.find((x) => x.id === id)
      if (c) out.push(c)
    }
    return out
  }, [filteredChars])
  const sections = useMemo(() => {
    const grouped = groupBySection(filteredChars)
    return grouped
      .map((sec) => ({
        ...sec,
        chars: sec.chars.filter((c) => !ALWAYS_VISIBLE_CHAR_IDS.includes(c.id)),
      }))
      .filter((sec) => sec.chars.length > 0)
  }, [filteredChars])

  const applyPreset = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id)
    if (!preset) return
    let byChar: Record<number, { weight?: number; min?: number }> = {}
    if (preset.parametric === 'damage') {
      byChar = buildDamageByChar({ elements: damageElements, axis: damageAxis, crit: damageCrit })
    } else if (preset.build) {
      byChar = preset.build()
    }
    setParams((p) => ({ ...p, byChar }))
    setActivePresetId(id)
    // Pas d'auto-expand des sections : le preset applique ses poids, l'utilisateur
    // déplie manuellement ce qu'il veut inspecter (le compteur "N✓" sur le titre
    // de section indique combien de poids non-zéro elle contient).
  }

  const setCharWeight = (charId: number, weight: number) => {
    setParams((p) => {
      const cur = p.byChar[charId] ?? {}
      const next = { ...cur, weight: weight === 0 ? undefined : weight }
      const byChar = { ...p.byChar }
      if (next.weight == null && next.min == null) delete byChar[charId]
      else byChar[charId] = next
      return { ...p, byChar }
    })
    setActivePresetId(null)
  }
  const setCharMin = (charId: number, min: number | undefined) => {
    setParams((p) => {
      const cur = p.byChar[charId] ?? {}
      const next = { ...cur, min }
      const byChar = { ...p.byChar }
      if (next.weight == null && next.min == null) delete byChar[charId]
      else byChar[charId] = next
      return { ...p, byChar }
    })
  }

  async function launch() {
    setError(null)
    setProgress(null)
    onProposedSlots(null)
    onProposedScores(null)
    setPhase('building')
    try {
      const finalParams = {
        ...params,
        lockedSlots,
        playerProfile: {
          breedId: characterSettings.breedId,
          sex: characterSettings.sex,
          alignmentSide: characterSettings.alignmentSide,
          alignmentLevel: characterSettings.alignmentLevel,
          subscribed: characterSettings.subscribed,
          jobLevels: characterSettings.jobLevels,
        },
      }
      // Items des slots verrouillés → pinnés dans le snapshot pour qu'ils
      // soient toujours dans le pool (pas élagués pour cause de "pas de
      // carac pertinente" — sinon leur bonus serait perdu côté solveur).
      const pinnedItemIds = new Set<number>()
      for (const slotId of lockedSlots) {
        const id = stuff.slots[slotId]
        if (typeof id === 'number') pinnedItemIds.add(id)
      }
      const snapshot = await buildSnapshot(finalParams, pinnedItemIds)
      setPhase('running')
      const initialSlots: SolutionSlots = {}
      for (const slotId of lockedSlots) {
        const id = stuff.slots[slotId]
        if (id != null) initialSlots[slotId] = id
      }
      const run = optimizeInWorker({
        snapshot,
        initialSlots,
        onProgress: (p) => {
          const next = {
            iteration: p.iteration,
            bestScore: p.bestScore,
            bestSlots: p.bestSlots,
            elapsedMs: p.elapsedMs,
          }
          setProgress(next)
          onProposedSlots(p.bestSlots)
          if (p.byslot) onProposedScores(p.byslot)
        },
      })
      runRef.current = run
      const result = await run.promise
      runRef.current = null
      setProgress({
        iteration: result.iteration,
        bestScore: result.bestScore,
        bestSlots: result.bestSlots,
        elapsedMs: result.elapsedMs,
        feasible: result.feasible,
        reason: result.reason,
      })
      onProposedSlots(result.bestSlots)
      if (result.byslot) onProposedScores(result.byslot)
      setPhase('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setPhase('error')
    }
  }
  const stop = () => runRef.current?.cancel()
  const apply = () => {
    if (!progress) return
    onApply()
  }

  return (
    <aside className="panel-parchment p-4 space-y-4">
      {/* Header du panneau */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-arcane-500/20">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
            Mode auto-gen
          </div>
          <div className="text-sm text-white/80 mt-0.5">
            Configurer puis générer
          </div>
        </div>
        <button
          type="button"
          onClick={onExit}
          disabled={running}
          className="btn-ghost text-xs disabled:opacity-40"
          title="Sortir du mode auto-gen (revient au stuff actuel)"
        >
          ✕ Sortir
        </button>
      </div>

      {/* Progress (compact) — affiché dès qu'on a quelque chose */}
      {progress && (
        <div className="rounded-sm border border-amber-500/25 bg-ink-900/40 p-2.5 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-[11px]">
            <div className="font-mono text-white/60">
              Score · Temps · Étapes
            </div>
            <div className="font-mono tabular-nums">
              <span className="text-gold-200 font-bold">{Math.round(progress.bestScore).toLocaleString('fr-FR')}</span>
              <span className="text-white/30 mx-1.5">·</span>
              <span className="text-white/80">{(progress.elapsedMs / 1000).toFixed(1)}s</span>
              <span className="text-white/30 mx-1.5">·</span>
              <span className="text-white/60">{progress.iteration}</span>
            </div>
          </div>
          {phase === 'done' && progress.feasible === false && (
            <div className="text-[11px] text-blood-300 leading-snug">
              ⚠ Build infaisable : {progress.reason ?? 'contrainte non satisfaite'}
            </div>
          )}
          {lockedSlots.length > 0 && (
            <div className="text-[10px] font-mono text-gold-300/70">
              🔒 {lockedSlots.length} slot{lockedSlots.length > 1 ? 's verrouillés' : ' verrouillé'}
            </div>
          )}
        </div>
      )}

      {/* Boutons d'action */}
      <div className="flex items-center gap-2">
        {running ? (
          <button
            onClick={stop}
            className="btn-ghost text-xs flex-1 border-blood-500 text-blood-200 hover:bg-blood-500/10"
          >
            ◼ Stop
          </button>
        ) : (
          <button
            onClick={launch}
            disabled={Object.keys(params.byChar).length === 0}
            className="btn-ghost text-xs flex-1 border-arcane-500 text-arcane-100 hover:bg-arcane-500/10 disabled:opacity-40"
          >
            {phase === 'done' ? '↻ Relancer' : '✨ Générer'}
          </button>
        )}
        {phase === 'done' && progress && (
          <button
            onClick={apply}
            className="btn-ghost text-xs border-gold-500 text-gold-100 hover:bg-gold-500/10"
            title="Remplace le stuff actuel par la proposition"
          >
            ✓ Appliquer
          </button>
        )}
      </div>

      {error && (
        <div className="p-2 rounded-sm border border-blood-500/50 bg-blood-900/30 text-blood-200 text-[11px]">
          Erreur : {error}
        </div>
      )}

      {/* Section astuce verrouillage si on n'a rien encore */}
      {!progress && lockedSlots.length === 0 && (
        <p className="text-[11px] text-white/45 italic leading-snug">
          💡 Clic droit sur un slot pour le verrouiller — l'algo respectera ton
          choix lors du prochain run.
        </p>
      )}

      {/* ─────────── Form ─────────── */}

      {/* Presets */}
      <div>
        <div className="text-[10px] uppercase tracking-wider text-gold-300 mb-2 font-display">
          Presets
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              disabled={running}
              title={p.description}
              className={`px-2.5 py-1 rounded-sm border text-[11px] uppercase tracking-wider transition-colors ${
                activePresetId === p.id
                  ? 'bg-gold-500/20 border-gold-500 text-gold-100'
                  : 'border-arcane-500/40 text-white/70 hover:border-gold-500/60 hover:text-white'
              } disabled:opacity-40`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Sub-form damage preset */}
        {(activePresetId === 'damage' ||
          PRESETS.find((p) => p.id === activePresetId)?.parametric === 'damage') && (
          <div className="mt-2 space-y-2 p-2 rounded-sm border border-arcane-500/30 bg-ink-900/40">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-white/50 mb-1">Éléments</div>
              <div className="flex flex-wrap gap-1">
                {ELEMENT_IDS.map((id) => {
                  const active = damageElements.includes(id)
                  const label = elementLabels[spellElementToKey(id as SpellElementKey)]
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? damageElements.filter((x) => x !== id)
                          : [...damageElements, id]
                        setDamageElements(next)
                        const byChar = buildDamageByChar({ elements: next, axis: damageAxis, crit: damageCrit })
                        setParams((p) => ({ ...p, byChar }))
                      }}
                      disabled={running}
                      className={`px-2 py-0.5 rounded-sm border text-[10px] uppercase tracking-wider transition-colors ${
                        active
                          ? 'bg-gold-500/20 border-gold-500 text-gold-100'
                          : 'border-arcane-500/40 text-white/70 hover:border-gold-500/60'
                      } disabled:opacity-40`}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-white/50 mb-1">Axe</div>
              <div className="flex flex-wrap gap-1">
                {AXES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setDamageAxis(a.id)
                      const byChar = buildDamageByChar({ elements: damageElements, axis: a.id, crit: damageCrit })
                      setParams((p) => ({ ...p, byChar }))
                    }}
                    disabled={running}
                    className={`px-2 py-0.5 rounded-sm border text-[10px] uppercase tracking-wider transition-colors ${
                      damageAxis === a.id
                        ? 'bg-arcane-500/20 border-arcane-500 text-arcane-100'
                        : 'border-arcane-500/40 text-white/70 hover:border-arcane-500/60'
                    } disabled:opacity-40`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-white/50 mb-1">
                Crit
              </div>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={damageCrit}
                  onChange={(e) => {
                    const next = e.target.checked
                    setDamageCrit(next)
                    const byChar = buildDamageByChar({
                      elements: damageElements,
                      axis: damageAxis,
                      crit: next,
                    })
                    setParams((p) => ({ ...p, byChar }))
                  }}
                  disabled={running}
                  className="accent-gold-500 mt-0.5"
                />
                <span className="text-[11px] text-white/80 leading-snug">
                  Build crit (CC% + Dmg crit ensemble)
                  <span className="block text-[9px] text-white/40 leading-tight">
                    sans CC% poursuivi, le Dmg crit n'apporte presque rien à
                    l'espérance — coupler les deux ou aucun
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Caractéristiques */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-[10px] uppercase tracking-wider text-gold-300 font-display">
            Caractéristiques
          </div>
          <div className="flex gap-1.5 text-[10px]">
            <button
              onClick={() => setExpandedSections(new Set())}
              className="text-white/50 hover:text-white"
            >
              Replier
            </button>
            <button
              onClick={() => setExpandedSections(new Set(sections.map((s) => s.id)))}
              className="text-white/50 hover:text-white"
            >
              Déplier
            </button>
            <button
              onClick={() => {
                setParams((p) => ({ ...p, byChar: {} }))
                setActivePresetId(null)
              }}
              className="text-blood-300 hover:text-blood-200"
              disabled={running}
            >
              Reset
            </button>
          </div>
        </div>
        <div className="space-y-1.5">
          {/* Bandeau PA/PM/Portée — toujours visible (combat = toujours
           *  pertinent). Pas de section repliable, pas d'en-tête. */}
          {alwaysVisibleChars.length > 0 && (
            <div className="border border-arcane-500/25 rounded-sm bg-ink-900/30 divide-y divide-arcane-500/10">
              {alwaysVisibleChars.map((c) => (
                <CharRow
                  key={c.id}
                  charac={c}
                  param={params.byChar[c.id]}
                  onWeight={(v) => setCharWeight(c.id, v)}
                  onMin={(v) => setCharMin(c.id, v)}
                  disabled={running}
                />
              ))}
            </div>
          )}
          {sections.map((sec) => {
            const expanded = expandedSections.has(sec.id)
            const activeCount = sec.chars.filter(
              (c) =>
                (params.byChar[c.id]?.weight ?? 0) !== 0 ||
                params.byChar[c.id]?.min != null,
            ).length
            return (
              <div key={sec.id} className="border border-arcane-500/15 rounded-sm">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSections((s) => {
                      const next = new Set(s)
                      if (next.has(sec.id)) next.delete(sec.id)
                      else next.add(sec.id)
                      return next
                    })
                  }
                  className="w-full flex items-center gap-2 px-2 py-1 text-left hover:bg-ink-800/40"
                >
                  <span className="text-gold-300/60 text-[10px]">{expanded ? '▾' : '▸'}</span>
                  <span className="text-[10px] uppercase tracking-wider text-gold-300/80 flex-1">
                    {sec.label}
                  </span>
                  <span className="text-[9px] font-mono text-white/40">
                    {sec.chars.length}
                    {activeCount > 0 && (
                      <span className="text-moss-300 ml-1.5">{activeCount}✓</span>
                    )}
                  </span>
                </button>
                {expanded && (
                  <div className="border-t border-arcane-500/15 divide-y divide-arcane-500/10">
                    {sec.chars.map((c) => (
                      <CharRow
                        key={c.id}
                        charac={c}
                        param={params.byChar[c.id]}
                        onWeight={(v) => setCharWeight(c.id, v)}
                        onMin={(v) => setCharMin(c.id, v)}
                        disabled={running}
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          {sections.length === 0 && alwaysVisibleChars.length === 0 && (
            <div className="text-xs text-white/40 italic p-2">Chargement…</div>
          )}
        </div>
      </div>

      {/* Options globales */}
      <div>
        <div className="text-[10px] uppercase tracking-wider text-gold-300 mb-2 font-display">
          Options
        </div>
        <div className="space-y-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={params.alterationEnabled}
              onChange={(e) =>
                setParams((p) => ({ ...p, alterationEnabled: e.target.checked }))
              }
              disabled={running}
              className="accent-gold-500"
            />
            <span className="text-white/80">
              Altération forgemagie (+1 PA / +1 PM / +1 PO)
            </span>
          </label>
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={params.strictCriterions}
              onChange={(e) =>
                setParams((p) => ({ ...p, strictCriterions: e.target.checked }))
              }
              disabled={running}
              className="accent-gold-500 mt-0.5"
            />
            <span className="text-white/80 leading-snug">
              <span>Criterions stricts</span>
              <span className="block text-[10px] text-white/50 leading-tight">
                exclut tout item dont le criterion est non vérifiable (quête,
                inventaire…). Plus sûr, mais retire des items potentiellement
                équipables en jeu.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-white/50 uppercase tracking-wider text-[10px] shrink-0">
              Niv. max items
            </span>
            <input
              type="number"
              min={1}
              max={200}
              value={params.maxLevel}
              onChange={(e) =>
                setParams((p) => ({
                  ...p,
                  maxLevel: Math.max(1, Math.min(200, Number(e.target.value) || 200)),
                }))
              }
              disabled={running}
              className="w-16 bg-ink-900/60 border border-gold-800/40 rounded-sm px-2 py-0.5 text-center tabular-nums text-white/90 focus:outline-none focus:border-gold-500 disabled:opacity-40"
            />
          </label>
        </div>
      </div>

      {/* Réglages de recherche — pour pousser l'algo plus loin si "il essai pas
          assez d'items". Coût compute monte vite, garder modéré sauf besoin. */}
      <SearchPresetsAndAdvanced
        search={params.search}
        onChange={(s) => setParams((p) => ({ ...p, search: s }))}
        disabled={running}
      />
    </aside>
  )
}

/* ─── Réglages de recherche ─── */

const SEARCH_PRESETS: Array<{ id: string; label: string; hint: string; values: SearchParams }> = [
  {
    id: 'fast',
    label: 'Rapide',
    hint: 'Résultats en ~2s. Beam=10, swap top-5, 20 passes.',
    values: { beamWidth: 10, multiSwapTopK: 5, hillClimbMaxPasses: 20 },
  },
  {
    id: 'balanced',
    label: 'Équilibré',
    hint: 'Compromis. Beam=25, swap top-15, 30 passes.',
    values: { beamWidth: 25, multiSwapTopK: 15, hillClimbMaxPasses: 30 },
  },
  {
    id: 'thorough',
    label: 'Intensif',
    hint: 'Long mais creuse à fond. Beam=50, swap top-30, 50 passes.',
    values: { beamWidth: 50, multiSwapTopK: 30, hillClimbMaxPasses: 50 },
  },
]

function searchPresetMatches(p: SearchParams, preset: SearchParams): boolean {
  return (
    p.beamWidth === preset.beamWidth &&
    p.multiSwapTopK === preset.multiSwapTopK &&
    p.hillClimbMaxPasses === preset.hillClimbMaxPasses
  )
}

function SearchPresetsAndAdvanced({
  search,
  onChange,
  disabled,
}: {
  search: SearchParams
  onChange: (s: SearchParams) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const activePreset = SEARCH_PRESETS.find((p) => searchPresetMatches(search, p.values))

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] uppercase tracking-wider text-gold-300 font-display">
          Intensité de recherche
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-[10px] text-white/50 hover:text-white"
        >
          {open ? '−' : '+'} Avancé
        </button>
      </div>
      {/* Presets : 1-clic */}
      <div className="flex gap-1.5 mb-2">
        {SEARCH_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.values)}
            disabled={disabled}
            title={p.hint}
            className={`flex-1 px-2 py-1 rounded-sm border text-[11px] uppercase tracking-wider transition-colors ${
              activePreset?.id === p.id
                ? 'bg-gold-500/20 border-gold-500 text-gold-100'
                : 'border-arcane-500/40 text-white/70 hover:border-gold-500/60 hover:text-white'
            } disabled:opacity-40`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {/* Sliders avancés — repliés par défaut */}
      {open && (
        <div className="space-y-2 p-2 rounded-sm border border-arcane-500/25 bg-ink-900/30">
          <SearchSlider
            label="Beam width"
            value={search.beamWidth}
            min={1}
            max={100}
            step={1}
            hint="Builds partiels gardés à chaque slot"
            onChange={(v) => onChange({ ...search, beamWidth: v })}
            disabled={disabled}
          />
          <SearchSlider
            label="Swap top-K"
            value={search.multiSwapTopK}
            min={1}
            max={50}
            step={1}
            hint="Candidats par slot considérés en 2/3-swap"
            onChange={(v) => onChange({ ...search, multiSwapTopK: v })}
            disabled={disabled}
          />
          <SearchSlider
            label="Max passes"
            value={search.hillClimbMaxPasses}
            min={1}
            max={100}
            step={1}
            hint="Passes max de hill climb"
            onChange={(v) => onChange({ ...search, hillClimbMaxPasses: v })}
            disabled={disabled}
          />
        </div>
      )}
    </div>
  )
}

function SearchSlider({
  label,
  value,
  min,
  max,
  step,
  hint,
  onChange,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  hint: string
  onChange: (v: number) => void
  disabled?: boolean
}) {
  return (
    <div className="grid grid-cols-[80px_1fr_36px] gap-1.5 items-center text-[11px]">
      <div className="text-white/70" title={hint}>
        {label}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        disabled={disabled}
        className="accent-gold-500 disabled:opacity-40"
      />
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) =>
          onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))
        }
        disabled={disabled}
        className="w-9 bg-ink-900/60 border border-gold-800/40 rounded-sm px-1 py-0.5 text-center tabular-nums text-white/90 focus:outline-none focus:border-gold-500 disabled:opacity-40"
      />
    </div>
  )
}

/* ─── Row carac ─── */

function CharRow({
  charac,
  param,
  onWeight,
  onMin,
  disabled,
}: {
  charac: Characteristic
  param?: { weight?: number; min?: number }
  onWeight: (v: number) => void
  onMin: (v: number | undefined) => void
  disabled?: boolean
}) {
  const targetOnly = TARGET_ONLY_CHAR_IDS.has(charac.id)
  const weight = param?.weight ?? 0
  const min = param?.min
  const icon = getCharacteristicIcon(charac.id)

  return (
    <div className="grid grid-cols-[20px_1fr_60px] items-center gap-1.5 px-2 py-0.5 hover:bg-ink-800/30">
      <div className="flex justify-center">
        {icon ? (
          <img src={icon} alt="" className="w-4 h-4 object-contain opacity-90" />
        ) : (
          <span className="w-4 h-4 inline-block bg-arcane-500/20 rounded-sm" />
        )}
      </div>
      <div className="text-[11px] text-white/85 truncate" title={charac.name ?? `#${charac.id}`}>
        {charac.name ?? `#${charac.id}`}
      </div>
      {targetOnly ? (
        <input
          type="text"
          inputMode="numeric"
          value={min ?? ''}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^\d-]/g, '')
            onMin(raw === '' || raw === '-' ? undefined : Number(raw))
          }}
          placeholder="cible"
          disabled={disabled}
          title="Valeur cible à atteindre (hard min). Pas de bonus à dépasser."
          className={`bg-ink-900/60 border rounded-sm px-1 py-0.5 text-[11px] text-center tabular-nums font-semibold ${
            min != null
              ? 'border-amber-500/60 text-amber-200 focus:border-amber-400'
              : 'border-gold-800/30 text-white/35 focus:border-amber-500/60'
          } placeholder:text-white/25 focus:outline-none disabled:opacity-40`}
        />
      ) : (
        <input
          type="text"
          inputMode="numeric"
          value={weight === 0 ? '' : String(weight)}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^\d.-]/g, '')
            if (raw === '' || raw === '-') {
              onWeight(0)
              return
            }
            const n = Number(raw)
            if (Number.isFinite(n)) onWeight(n)
          }}
          placeholder="poids"
          disabled={disabled}
          title="Poids dans le score (négatif = à éviter, vide = ignoré)"
          className={`bg-ink-900/60 border rounded-sm px-1 py-0.5 text-[11px] text-center tabular-nums font-semibold ${
            weight > 0
              ? 'border-moss-500/40 text-moss-300 focus:border-moss-400'
              : weight < 0
                ? 'border-blood-500/40 text-blood-300 focus:border-blood-400'
                : 'border-gold-800/30 text-white/35 focus:border-gold-500'
          } placeholder:text-white/25 focus:outline-none disabled:opacity-40`}
        />
      )}
    </div>
  )
}

/* ─── Helpers ─── */

function initParams(stuff: Stuff): OptimizeParams {
  const baseStats: Record<number, number> = {}
  // Stats investies (base + parcho) sur les caracs principales.
  for (const [k, charId] of Object.entries(BASE_KEY_TO_CHAR)) {
    const v = (stuff.base?.[k as keyof typeof stuff.base] ?? 0) +
              (stuff.parcho?.[k as keyof typeof stuff.parcho] ?? 0)
    if (v > 0) baseStats[charId] = v
  }
  // Bases naturelles in-game pour PA/PM — sans ça, "cible PA = 12" demanderait
  // 12 PA en items+altération au lieu de 4 (en plus des 7 naturels à lvl 100+).
  // PO démarre à 0, pas besoin de l'ajouter.
  const lvl = stuff.targetLevel ?? 200
  baseStats[1] = basePaAtLevel(lvl)  // PA naturel selon le niveau (6 ou 7)
  baseStats[23] = 3                  // PM naturel (constant)
  return createEmptyParams({
    maxLevel: stuff.targetLevel ?? 200,
    alterationEnabled: stuff.alterationEnabled !== false,
    baseStats,
  })
}

interface RenderSection {
  id: string
  label: string
  order: number
  chars: Characteristic[]
}

function groupBySection(chars: Characteristic[] | undefined): RenderSection[] {
  if (!chars || chars.length === 0) return []
  const byId = new Map<number, Characteristic>()
  for (const c of chars) byId.set(c.id, c)
  const sections: RenderSection[] = []
  for (const sec of SECTIONS) {
    const present = sec.charIds
      .map((id) => byId.get(id))
      .filter((c): c is Characteristic => c != null)
    if (present.length > 0) {
      sections.push({ id: sec.id, label: sec.label, order: sec.order, chars: present })
    }
  }
  return sections
}
