// Widget XP affiché sur un step de la route. Montre :
//   - Lv entrée → Lv sortie (avec delta de niveaux gagnés)
//   - Total XP gagnée pendant le step
//   - Barre de progression positionnée dans la plage [Lv entrée, Lv sortie + 1]
//     pour visualiser où se trouve l'XP cumulée du perso à la fin du step
//   - Hover : breakdown par source (donjon × XP)

import { formatAmount } from '@/features/achievements/rewardFormulas'
import { xpForLevel } from '@/features/character/xpTable'
import type { StepXpSummary } from '@/features/routes/xpEstimation'

export function StepXpWidget({ summary }: { summary: StepXpSummary }) {
  if (summary.xpGained <= 0) return null

  const levelsGained = summary.endLevel - summary.startLevel
  // Plage de la barre : XP requise pour atteindre `startLevel` jusqu'à
  // `endLevel + 1`. La position du curseur = endTotalXp normalisé sur cette plage.
  const barFromXp = xpForLevel(summary.startLevel)
  const barToXp = xpForLevel(summary.endLevel + 1)
  const range = barToXp - barFromXp
  const startRatio = range > 0 ? clamp01((summary.startTotalXp - barFromXp) / range) : 0
  const endRatio = range > 0 ? clamp01((summary.endTotalXp - barFromXp) / range) : 1

  return (
    <div className="group/xp relative panel-parchment p-3">
      <div className="flex items-baseline gap-3 flex-wrap">
        {/* Total XP gagnée — chiffre principal. */}
        <div className="flex items-baseline gap-1.5">
          <span className="text-[9px] uppercase tracking-wider text-white/40">XP gagnée</span>
          <span className="font-display text-lg font-bold text-moss-300 tabular-nums">
            +{formatAmount(summary.xpGained)}
          </span>
        </div>

        {/* Lv entrée → Lv sortie. */}
        <div className="ml-auto flex items-center gap-1.5 text-[11px] tabular-nums">
          <span className="text-white/60">
            Lv <span className="font-semibold text-white/85">{summary.startLevel}</span>
          </span>
          <span className="text-white/30">→</span>
          <span className="text-white/60">
            Lv <span className="font-semibold text-amber-300">{summary.endLevel}</span>
          </span>
          {levelsGained > 0 && (
            <span className="text-[10px] uppercase tracking-wider text-moss-300">
              +{levelsGained}
            </span>
          )}
        </div>
      </div>

      {/* Barre de progression : segment "fait pendant ce step" en moss, segment
          "déjà acquis avant" en gris clair. Ticks aux bornes de niveaux entiers. */}
      <div className="mt-2.5 relative h-2 rounded-sm bg-ink-800 overflow-hidden">
        {/* Segment "déjà fait avant ce step" (de 0 à startRatio). */}
        <div
          className="absolute inset-y-0 left-0 bg-white/15"
          style={{ width: `${startRatio * 100}%` }}
        />
        {/* Segment "gagné pendant ce step" (startRatio → endRatio). */}
        <div
          className="absolute inset-y-0 bg-gradient-to-r from-moss-500/70 to-moss-300"
          style={{
            left: `${startRatio * 100}%`,
            width: `${(endRatio - startRatio) * 100}%`,
          }}
        />
        {/* Marqueur curseur fin de step. */}
        <div
          className="absolute top-[-2px] bottom-[-2px] w-0.5 bg-amber-300 shadow-[0_0_4px_rgba(252,211,77,0.8)]"
          style={{ left: `calc(${endRatio * 100}% - 1px)` }}
        />
      </div>

      {/* Breakdown par source — visible au hover du widget. */}
      {summary.sources.length > 0 && (
        <div
          className="pointer-events-none absolute left-3 right-3 top-full mt-1 z-50
                     opacity-0 translate-y-1 group-hover/xp:opacity-100 group-hover/xp:translate-y-0
                     transition-all duration-150 ease-out
                     rounded-sm border border-amber-500/40 bg-ink-900/95 backdrop-blur-sm shadow-xl
                     p-2.5 text-[11px]"
        >
          <div className="text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
            Détail des gains
          </div>
          <ul className="space-y-0.5">
            {summary.sources.map((s) => (
              <li
                key={s.actionId}
                className="flex items-baseline justify-between gap-3 tabular-nums"
              >
                <span className="text-white/85 truncate">{s.label}</span>
                <span className="text-moss-300 font-semibold whitespace-nowrap">
                  +{formatAmount(s.xp)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0
  return Math.max(0, Math.min(1, x))
}
