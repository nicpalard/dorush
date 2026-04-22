// Panneau "meilleurs sorts" — affiché à côté d'une carte stuff dans la
// timeline route. Classe les sorts de la classe courante par dégâts/PA
// calculés sur le stuff équipé.

import { Link } from 'react-router-dom'
import type { Stuff } from '@/db/schema'
import { useBestSpellsForStuff } from '@/features/spells/hooks'
import type { Element } from '@/features/spells/parseEffects'
import { SpellScoreTooltip } from './SpellScoreTooltip'

const ELEMENT_LABEL: Record<Element, string> = {
  fire:    'Feu',
  earth:   'Terre',
  water:   'Eau',
  air:     'Air',
  neutral: 'Neutre',
}

const ELEMENT_COLOR: Record<Element, string> = {
  fire:    'text-[#e07a4a] border-[#e07a4a]/40',
  earth:   'text-[#c48a3c] border-[#c48a3c]/40',
  water:   'text-[#4fa8d8] border-[#4fa8d8]/40',
  air:     'text-[#7ecf9c] border-[#7ecf9c]/40',
  neutral: 'text-white/70 border-white/20',
}

function fmt(n: number): string {
  if (n >= 10) return n.toFixed(0)
  return n.toFixed(1)
}

interface Props {
  stuff: Stuff
  breedId: number | undefined
  topN?: number
}

export function SpellsPanel({ stuff, breedId, topN = 8 }: Props) {
  const rows = useBestSpellsForStuff(stuff, breedId, topN)

  if (breedId == null) {
    return (
      <div className="rounded-sm border border-arcane-500/20 bg-ink-900/40 p-3 text-[11px] font-mono text-white/40">
        Aucune classe dans la route — pas de ranking de sorts.
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-sm border border-arcane-500/20 bg-ink-900/40 p-3 text-[11px] font-mono text-white/40">
        Pas de sorts offensifs trouvés.
      </div>
    )
  }

  return (
    <div className="rounded-sm border border-arcane-500/30 bg-ink-900/60 p-3 space-y-2 min-w-[260px]">
      <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-300/80 flex items-center gap-2">
        <span>Top sorts · dmg/tour</span>
        <span
          className="text-[9px] normal-case tracking-normal text-amber-300/80 border border-amber-500/40 rounded-sm px-1"
          title="Formule simplifiée — ignore les effets conditionnels (picole, états, paliers), puissance %, dommages armes, et plusieurs règles de combat. À recaler."
        >
          beta
        </span>
      </div>
      <ul className="space-y-1">
        {rows.map(({ spell, score }) => {
          const el = score.dominantElement ?? 'neutral'
          return (
            <li key={spell.id} className="relative group/row">
              <Link
                to={`/spells/${spell.id}`}
                className="flex items-center gap-2 rounded-sm border border-transparent hover:border-amber-500/40 hover:bg-amber-900/10 transition-colors p-1"
              >
                <span className="h-10 w-10 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-arcane-500/30 flex items-center justify-center">
                  {spell.img ? (
                    <img src={spell.img} alt="" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-sm opacity-30">✨</span>
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-white truncate">{spell.name}</div>
                  <div className="text-[10px] font-mono text-white/50 flex items-center gap-2">
                    <span>{score.apCost}PA ×{score.castsPerTurn}</span>
                    <span className={`${ELEMENT_COLOR[el].split(' ')[0]}`}>
                      {ELEMENT_LABEL[el]}
                    </span>
                    {score.isAoe && <span className="text-arcane-300">AoE</span>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-black text-sm text-gold-200 tabular-nums">
                    {fmt(score.perTurn)}
                  </div>
                  <div className="text-[9px] font-mono uppercase tracking-wider text-white/40">
                    /tour
                  </div>
                </div>
              </Link>
              <div className="hidden group-hover/row:block">
                <SpellScoreTooltip score={score} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
