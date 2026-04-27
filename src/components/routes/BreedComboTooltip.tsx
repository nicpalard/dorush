// Tooltip détaillant le combo dmg/tour d'une classe avec un stuff donné.
// Montre la formule, le détail de chaque sort (par effet), la substitution
// des valeurs et l'agrégation finale.

import type { ComboTurnResult, SpellDamageScore } from '@/features/spells/damage'
import type { Spell } from '@/db/schema'
import { spellElementToKey, useElementLabels, type SpellElementKey } from '@/features/elements/labels'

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

interface Props {
  combo: ComboTurnResult
  spellsBySpellId: Map<number, Spell>
}

function SpellBlock({ score, casts, damage, spell }: {
  score: SpellDamageScore
  casts: number
  damage: number
  spell?: Spell
}) {
  const normal = score.breakdown.filter((b) => !b.isCrit)
  const crit = score.breakdown.filter((b) => b.isCrit)
  const el: SpellElementKey = score.dominantElement ?? 'neutral'
  const elementLabels = useElementLabels()

  return (
    <div className="rounded-sm border border-arcane-500/20 bg-ink-900/40 p-2 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-white font-display">
          {spell?.name ?? `#${score.spellId}`}
        </span>
        <span className={`text-[10px] ${ELEMENT_COLOR[el]}`}>
          {elementLabels[spellElementToKey(el)]}
        </span>
      </div>

      {/* Breakdown par effet normal */}
      {normal.map((b, i) => (
        <div key={`n${i}`} className={`${ELEMENT_COLOR[b.element]} leading-tight text-[10px]`}>
          <span className="tabular-nums">
            (({b.min}+{b.max})/2) × (1 + {b.carac}/100) + {b.flat}
          </span>{' '}
          = <span className="text-white tabular-nums">{f(b.avgNormal, 1)}</span>
        </div>
      ))}
      {normal.length > 1 && (
        <div className="flex justify-between text-white/80 text-[10px]">
          <span>Σ normal</span>
          <span className="tabular-nums">{f(score.avgNoCrit, 1)}</span>
        </div>
      )}

      {/* Breakdown par effet crit */}
      {crit.length > 0 && (
        <>
          <div className="text-[10px] text-blood-400">CC</div>
          {crit.map((b, i) => (
            <div key={`c${i}`} className={`${ELEMENT_COLOR[b.element]} leading-tight text-[10px]`}>
              <span className="tabular-nums">
                (({b.min}+{b.max})/2) × (1 + {b.carac}/100) + {b.flat}
              </span>{' '}
              = <span className="text-white tabular-nums">{f(b.avgCrit, 1)}</span>
            </div>
          ))}
          {crit.length > 1 && (
            <div className="flex justify-between text-white/80 text-[10px]">
              <span>Σ crit</span>
              <span className="tabular-nums">{f(score.avgCrit, 1)}</span>
            </div>
          )}
        </>
      )}

      {/* Agrégation */}
      <div className="border-t border-arcane-500/20 pt-1 text-[10px] text-white/70 space-y-0.5">
        <div>
          E[cast] = {f(1 - score.critProb / 100, 2)}×{f(score.avgNoCrit, 1)} +{' '}
          {f(score.critProb / 100, 2)}×{f(score.avgCrit, 1)} ={' '}
          <span className="text-gold-200 tabular-nums">{f(score.expected, 1)}</span>
        </div>
        <div>
          {score.apCost} PA × {casts} cast{casts > 1 ? 's' : ''} × {f(score.expected, 1)}{' '}
          = <span className="text-gold-300 tabular-nums">{f(damage, 1)}</span>
        </div>
      </div>
    </div>
  )
}

export function BreedComboTooltip({ combo, spellsBySpellId }: Props) {
  return (
    <div className="absolute z-50 right-0 top-full mt-1 w-[420px] max-h-[70vh] overflow-auto rounded-sm border border-gold-500/40 bg-ink-950/95 backdrop-blur-sm p-3 shadow-[0_0_20px_rgba(0,0,0,0.8)] space-y-2 font-mono text-[11px]">
      <div className="text-[9px] uppercase tracking-[0.25em] text-gold-300/80">
        Combo du tour · détail
      </div>

      {/* Formule générique */}
      <div className="rounded-sm bg-ink-900/70 p-2 text-[10px] leading-tight text-white/70 space-y-0.5">
        <div>
          <span className="text-gold-300">dmg</span> = ((min+max)/2) × (1 +{' '}
          <span className="text-arcane-300">carac</span>/100) +{' '}
          <span className="text-arcane-300">flat</span>
        </div>
        <div>
          <span className="text-gold-300">E[cast]</span> = (1−CC%) · dmg<sub>n</sub>{' '}
          + CC% · dmg<sub>c</sub>
        </div>
        <div>
          <span className="text-gold-300">combo</span> = greedy sur{' '}
          <span className="text-arcane-300">dmg/PA</span>, bridé par{' '}
          maxCast et PA pool
        </div>
      </div>

      <div className="flex justify-between text-white/60">
        <span>PA utilisés</span>
        <span className="tabular-nums">
          {combo.paUsed}/{combo.paPool}
        </span>
      </div>

      {combo.breakdown.length === 0 ? (
        <div className="text-white/40 italic">Aucun sort castable.</div>
      ) : (
        <div className="space-y-2">
          {combo.breakdown.map(({ score, casts, damage }) => (
            <SpellBlock
              key={score.spellLevelId}
              score={score}
              casts={casts}
              damage={damage}
              spell={spellsBySpellId.get(score.spellId)}
            />
          ))}
        </div>
      )}

      <div className="pt-1 border-t border-arcane-500/30 flex justify-between text-gold-200 text-base">
        <span>Total / tour</span>
        <span className="tabular-nums font-black">{f(combo.totalDamage, 1)}</span>
      </div>
    </div>
  )
}
