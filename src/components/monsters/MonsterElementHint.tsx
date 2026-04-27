// Petit chip "élément favori" pour un monstre seul (vue bestiaire) —
// pendant mono-colonne du `DungeonElementHint`. Affiche l'icône de
// l'élément le plus faible du monstre et, au survol, le podium complet
// (Crown/Trophy/Medal sur les 3 plus basses résistances).

import { getElementIcon } from '@/assets/icons/elements'
import { useElementLabels } from '@/features/elements/labels'
import type {
  MonsterElementAnalysis,
  MonsterElementBreakdown,
} from '@/features/dungeons/bestElement'
import type { ElementKey } from '@/features/elements/labels'
import { RankMedal, rankByValue, rankClass } from '@/components/elements/rank'

export function MonsterElementHint({
  analysis,
  className = '',
}: {
  analysis: MonsterElementAnalysis
  className?: string
}) {
  const { bestElements, breakdown } = analysis
  const labels = useElementLabels()

  if (bestElements.length === 0) return null

  const ranks = rankByValue(breakdown, (b) => b.key, (b) => b.res)

  return (
    <div className={`group ${className}`}>
      <div className="flex items-center gap-1 cursor-help">
        {bestElements.map((el) => (
          <ElementIcon key={el} el={el} />
        ))}
      </div>

      <div
        className="pointer-events-none absolute right-0 top-full mt-1.5 z-50
                   opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0
                   transition-all duration-150 ease-out
                   w-52 rounded-sm border border-amber-500/40 bg-ink-900/95 backdrop-blur-sm shadow-xl
                   p-2.5 text-[11px]"
      >
        <div className="text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
          Résistances
        </div>
        <table className="w-full">
          <thead>
            <tr className="text-[9px] uppercase tracking-wider text-white/40">
              <th className="text-left font-normal">Élément</th>
              <th className="text-right font-normal w-px whitespace-nowrap">Rés.</th>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((b) => (
              <BreakdownRow
                key={b.key}
                row={b}
                label={labels[b.key]}
                rank={ranks.get(b.key)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function BreakdownRow({
  row,
  label,
  rank,
}: {
  row: MonsterElementBreakdown
  label: string
  rank: number | undefined
}) {
  return (
    <tr>
      <td className="py-0.5">
        <span className="inline-flex items-center gap-1.5 text-white/85">
          <img src={getElementIcon(row.key)} alt="" className="h-3.5 w-3.5 object-contain" />
          {label}
        </span>
      </td>
      <td className={`w-px whitespace-nowrap ${rankClass(rank)}`}>
        <div className="flex items-center justify-between gap-1">
          <RankMedal rank={rank} />
          <span className="tabular-nums">
            {Number.isFinite(row.res) ? `${row.res}%` : '—'}
          </span>
        </div>
      </td>
    </tr>
  )
}

function ElementIcon({ el }: { el: ElementKey }) {
  return (
    <img
      src={getElementIcon(el)}
      alt={el}
      className="h-5 w-5 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
    />
  )
}
