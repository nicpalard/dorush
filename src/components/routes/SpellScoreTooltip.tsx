// Tooltip détaillant le calcul d'un score de sort.
// Affichée au survol d'une ligne dans SpellsPanel et BestBreedsPanel.

import type { SpellDamageScore } from '@/features/spells/damage'
import {
  spellElementToKey,
  useElementLabels,
  type SpellElementKey,
} from '@/features/elements/labels'

const ELEMENT_COLOR: Record<string, string> = {
  fire:    'text-[#e07a4a]',
  earth:   'text-[#c48a3c]',
  water:   'text-[#4fa8d8]',
  air:     'text-[#7ecf9c]',
  neutral: 'text-white/70',
}

function f(n: number, d: number = 1): string {
  return n.toFixed(d)
}

export function SpellScoreTooltip({ score }: { score: SpellDamageScore }) {
  const normal = score.breakdown.filter((b) => !b.isCrit)
  const crit = score.breakdown.filter((b) => b.isCrit)
  const elementLabels = useElementLabels()

  return (
    <div className="absolute z-50 left-0 top-full mt-1 w-[360px] rounded-sm border border-gold-500/40 bg-ink-950/95 backdrop-blur-sm p-3 shadow-[0_0_20px_rgba(0,0,0,0.8)] space-y-2 font-mono text-[11px]">
      <div className="text-[9px] uppercase tracking-[0.25em] text-gold-300/80">
        Détail du calcul
      </div>

      {/* Formule générique */}
      <div className="rounded-sm bg-ink-900/70 p-2 text-[10px] leading-tight text-white/70 space-y-0.5">
        <div>
          <span className="text-gold-300">dmg</span> = ((min+max)/2) × (1 +{' '}
          <span className="text-arcane-300">carac</span>/100) +{' '}
          <span className="text-arcane-300">flat</span>
        </div>
        <div>
          <span className="text-gold-300">E[cast]</span> = (1−CC%) ·{' '}
          dmg<sub>normal</sub> + CC% · dmg<sub>crit</sub>
        </div>
        <div>
          <span className="text-gold-300">dmg/tour</span> = min(maxCast, ⌊PA/coût⌋) ×{' '}
          E[cast]
        </div>
        <div className="text-white/40">
          <span className="text-arcane-300">carac</span> = intel/force/agi/chance
          selon l'élément · <span className="text-arcane-300">flat</span> = +dmg
          Élément + +dmg global
        </div>
      </div>

      {/* Effets non-crit avec substitution complète */}
      {normal.length > 0 && (
        <div className="space-y-1">
          <div className="text-white/50">Effets normaux</div>
          {normal.map((b, i) => (
            <div key={i} className={`${ELEMENT_COLOR[b.element]} leading-tight`}>
              <div className="text-[10px]">
                {elementLabels[spellElementToKey(b.element as SpellElementKey)]}{' '}
                <span className="tabular-nums">{b.min}-{b.max}</span>
              </div>
              <div className="pl-2 text-[10px] text-white/60">
                (({b.min}+{b.max})/2) × (1 + {b.carac}/100) + {b.flat}
              </div>
              <div className="pl-2 text-[10px] text-white/60">
                = {f(b.baseAvg, 1)} × {f(1 + b.carac / 100, 2)} + {b.flat}{' '}
                = <span className="text-white tabular-nums">{f(b.avgNormal, 1)}</span>
              </div>
            </div>
          ))}
          <div className="pt-0.5 border-t border-arcane-500/20 flex justify-between text-white/80">
            <span>Σ normal</span>
            <span className="tabular-nums">{f(score.avgNoCrit, 1)}</span>
          </div>
        </div>
      )}

      {/* Effets crit */}
      {crit.length > 0 && (
        <div className="space-y-1">
          <div className="text-blood-400">Effets critiques</div>
          {crit.map((b, i) => (
            <div key={i} className={`${ELEMENT_COLOR[b.element]} leading-tight`}>
              <div className="text-[10px]">
                {elementLabels[spellElementToKey(b.element as SpellElementKey)]}{' '}
                <span className="tabular-nums">{b.min}-{b.max}</span>
              </div>
              <div className="pl-2 text-[10px] text-white/60">
                = {f(b.baseAvg, 1)} × {f(1 + b.carac / 100, 2)} + {b.flat}{' '}
                = <span className="text-white tabular-nums">{f(b.avgCrit, 1)}</span>
              </div>
            </div>
          ))}
          <div className="pt-0.5 border-t border-arcane-500/20 flex justify-between text-white/80">
            <span>Σ crit</span>
            <span className="tabular-nums">{f(score.avgCrit, 1)}</span>
          </div>
        </div>
      )}

      {/* Agrégation finale */}
      <div className="pt-1 border-t border-arcane-500/30 space-y-0.5">
        <div className="flex justify-between">
          <span className="text-white/50">CC</span>
          <span className="tabular-nums">{score.critProb.toFixed(0)}%</span>
        </div>
        <div className="flex justify-between text-white/80">
          <span>Espérance par cast</span>
          <span className="tabular-nums">
            {f(1 - score.critProb / 100, 2)}×{f(score.avgNoCrit, 0)} +{' '}
            {f(score.critProb / 100, 2)}×{f(score.avgCrit, 0)} ={' '}
            <span className="text-gold-200">{f(score.expected, 1)}</span>
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-white/50">Coût / pool PA</span>
          <span className="tabular-nums">
            {score.apCost} PA · {score.castsPerTurn} casts/tour
          </span>
        </div>
        {score.maxCastPerTurn > 0 && (
          <div className="flex justify-between">
            <span className="text-white/50">maxCastPerTurn</span>
            <span className="tabular-nums">{score.maxCastPerTurn}</span>
          </div>
        )}
        {score.maxCastPerTarget > 0 && (
          <div className="flex justify-between">
            <span className="text-white/50">maxCastPerTarget</span>
            <span className="tabular-nums">{score.maxCastPerTarget}</span>
          </div>
        )}
        <div className="flex justify-between text-base text-gold-200 pt-1 border-t border-arcane-500/20">
          <span>Dmg / tour</span>
          <span className="tabular-nums font-black">
            {score.castsPerTurn} × {f(score.expected, 1)} ={' '}
            {f(score.perTurn, 1)}
          </span>
        </div>
      </div>
    </div>
  )
}
