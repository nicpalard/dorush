// Petit chip "élément favori" affiché en coin de la carte donjon.
// - Si le boss et les trash partagent le même favori → un seul icône.
// - Sinon → split visuel (icône salles | icône boss).
// Au survol, ouvre un panneau détaillant la résistance moyenne par élément
// pour les trash et pour le boss, avec mise en évidence du choix retenu.

import { getElementIcon } from '@/assets/icons/elements'
import { useElementLabels } from '@/features/elements/labels'
import type { DungeonElementAnalysis, ElementBreakdown } from '@/features/dungeons/bestElement'
import type { ElementKey } from '@/features/elements/labels'
import { RankMedal, rankByValue, rankClass } from '@/components/elements/rank'

export function DungeonElementHint({
  analysis,
  className = '',
}: {
  analysis: DungeonElementAnalysis
  className?: string
}) {
  const { trashElements, bossElements, breakdown } = analysis
  const labels = useElementLabels()

  if (trashElements.length === 0 && bossElements.length === 0) return null
  // "Même favori" = mêmes éléments des deux côtés (sets identiques).
  const same =
    trashElements.length > 0 &&
    bossElements.length === trashElements.length &&
    trashElements.every((el) => bossElements.includes(el))

  // Classement (rang 1/2/3) par colonne — basé sur la résistance la plus
  // basse. Permet d'afficher Crown/Trophy/Medal dans le panneau hover.
  const trashRank = rankByValue(breakdown, (b) => b.key, (b) => b.trashRes)
  const bossRank = rankByValue(breakdown, (b) => b.key, (b) => b.bossRes)

  return (
    <div className={`group ${className}`}>
      {/* Icônes seules, plus grandes, avec ombre portée pour ressortir
          contre la map en background. Plusieurs icônes par côté en cas
          d'égalité. */}
      <div className="flex items-center gap-1 cursor-help">
        {same ? (
          <ElementGroup els={trashElements} />
        ) : (
          <>
            {trashElements.length > 0 && <ElementGroup els={trashElements} />}
            {trashElements.length > 0 && bossElements.length > 0 && (
              <span
                aria-hidden
                className="text-white/40 text-sm drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
              >
                /
              </span>
            )}
            {bossElements.length > 0 && <ElementGroup els={bossElements} />}
          </>
        )}
      </div>

      {/* Panneau détail au hover, aligné à droite (chip est en haut-droite
          de la carte, le panneau s'ouvre vers la gauche pour ne pas
          déborder). */}
      <div
        className="pointer-events-none absolute right-0 top-full mt-1.5 z-50
                   opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0
                   transition-all duration-150 ease-out
                   w-60 rounded-sm border border-amber-500/40 bg-ink-900/95 backdrop-blur-sm shadow-xl
                   p-2.5 text-[11px]"
      >
        <div className="text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
          Résistances moyennes
        </div>
        <table className="w-full">
          <thead>
            <tr className="text-[9px] uppercase tracking-wider text-white/40">
              <th className="text-left font-normal">Élément</th>
              <th className="text-right font-normal pr-4 w-px whitespace-nowrap">Salles</th>
              <th className="text-right font-normal w-px whitespace-nowrap">Boss</th>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((b) => (
              <BreakdownRow
                key={b.key}
                row={b}
                label={labels[b.key]}
                trashRank={trashRank.get(b.key)}
                bossRank={bossRank.get(b.key)}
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
  trashRank,
  bossRank,
}: {
  row: ElementBreakdown
  label: string
  trashRank: number | undefined
  bossRank: number | undefined
}) {
  return (
    <tr>
      <td className="py-0.5">
        <span className="inline-flex items-center gap-1.5 text-white/85">
          <img src={getElementIcon(row.key)} alt="" className="h-3.5 w-3.5 object-contain" />
          {label}
        </span>
      </td>
      <td className={`pr-4 w-px whitespace-nowrap ${rankClass(trashRank)}`}>
        <div className="flex items-center justify-between gap-1">
          <RankMedal rank={trashRank} />
          <span className="tabular-nums">
            {Number.isFinite(row.trashRes) ? `${Math.round(row.trashRes)}%` : '—'}
          </span>
        </div>
      </td>
      <td className={`w-px whitespace-nowrap ${rankClass(bossRank)}`}>
        <div className="flex items-center justify-between gap-1">
          <RankMedal rank={bossRank} />
          <span className="tabular-nums">
            {Number.isFinite(row.bossRes) ? `${row.bossRes}%` : '—'}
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

function ElementGroup({ els }: { els: ElementKey[] }) {
  return (
    <span className="flex items-center gap-0.5">
      {els.map((el) => (
        <ElementIcon key={el} el={el} />
      ))}
    </span>
  )
}
