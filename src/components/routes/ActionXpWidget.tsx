// Widget XP affiché sur une action `dungeon-achievements` : une seule ligne
// `+XP · Lv X → Lv Y +N`, avec un panneau de détail des sources au survol.

import { formatAmount } from '@/features/achievements/rewardFormulas'
import type { ActionLevelEstimate } from '@/features/routes/xpEstimation'

export function ActionXpWidget({ estimate }: { estimate: ActionLevelEstimate }) {
  if (estimate.xpGained <= 0) return null

  const levelsGained = estimate.level - estimate.entryLevel

  return (
    <div className="relative group/xp inline-flex items-baseline gap-2 text-[12px] tabular-nums cursor-help">
      <span className="font-display text-base font-bold text-moss-300">
        +{formatAmount(estimate.xpGained)}
      </span>
      <span className="text-[10px] text-white/40">XP</span>
      <span className="text-white/25">·</span>
      <span className="text-white/55">
        Lv <span className="font-semibold text-white/85">{estimate.entryLevel}</span>
        <span className="text-white/30 mx-1">→</span>
        Lv <span className="font-semibold text-amber-300">{estimate.level}</span>
      </span>
      {levelsGained > 0 && (
        <span className="text-[10px] uppercase tracking-wider text-moss-300">
          +{levelsGained}
        </span>
      )}

      {/* Panneau de détail au survol — sources d'XP individuelles avec %
       *  de contribution. Positionné en absolu sous la ligne, révélé par
       *  group-hover. `pointer-events-none` pour ne pas voler le hover. */}
      {estimate.sources.length > 0 && (
        <div
          className="pointer-events-none absolute z-50 left-0 top-full mt-1 w-[280px]
                     rounded-sm border border-amber-500/40 bg-ink-950/95 backdrop-blur-sm
                     p-2.5 shadow-[0_4px_16px_rgba(0,0,0,0.6)]
                     opacity-0 group-hover/xp:opacity-100 transition-opacity duration-150"
        >
          <div className="text-[9px] uppercase tracking-[0.25em] text-amber-300/80 mb-1.5">
            Sources d'XP
          </div>
          <ul className="space-y-0.5">
            {estimate.sources.map((s, i) => {
              const pct = (s.xp / estimate.xpGained) * 100
              return (
                <li
                  key={i}
                  className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-2 text-[11px] tabular-nums"
                >
                  <span className="text-white/80 truncate">{s.label}</span>
                  <span className="text-white/35 text-[10px]">
                    {pct >= 1 ? `${pct.toFixed(0)}%` : '<1%'}
                  </span>
                  <span className="text-moss-300 whitespace-nowrap">
                    +{formatAmount(s.xp)}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
