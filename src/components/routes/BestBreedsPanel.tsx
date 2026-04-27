// Pour un stuff donné, liste des classes qui tapent le plus fort en dmg/PA.
// Répond à la question "quelle classe irait le mieux avec ce stuff ?"

import { Link } from 'react-router-dom'
import type { Stuff } from '@/db/schema'
import { useBestBreedsForStuff } from '@/features/spells/hooks'
import type { Element } from '@/features/spells/parseEffects'
import { BreedComboTooltip } from './BreedComboTooltip'
import { spellElementToKey, useElementLabels } from '@/features/elements/labels'

const ELEMENT_COLOR: Record<Element, string> = {
  fire:    'text-[#e07a4a]',
  earth:   'text-[#c48a3c]',
  water:   'text-[#4fa8d8]',
  air:     'text-[#7ecf9c]',
  neutral: 'text-white/70',
}

function fmt(n: number): string {
  if (n >= 10) return n.toFixed(0)
  return n.toFixed(1)
}

interface Props {
  stuff: Stuff
  /** ID de la classe actuellement choisie dans la route, à exclure du top. */
  currentBreedId?: number
  topN?: number
}

export function BestBreedsPanel({ stuff, currentBreedId, topN = 5 }: Props) {
  const rows = useBestBreedsForStuff(stuff, topN + 1)
  const filtered = rows.filter((r) => r.breed.id !== currentBreedId).slice(0, topN)
  const elementLabels = useElementLabels()

  if (filtered.length === 0) {
    return (
      <div className="rounded-sm border border-arcane-500/20 bg-ink-900/40 p-3 text-[11px] font-mono text-white/40">
        Aucune classe évaluable avec ce stuff.
      </div>
    )
  }

  return (
    <div className="rounded-sm border border-arcane-500/30 bg-ink-900/60 p-3 space-y-2 min-w-[260px]">
      <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-300/80 flex items-center gap-2">
        <span>Meilleures classes · dmg/tour</span>
        <span
          className="text-[9px] normal-case tracking-normal text-amber-300/80 border border-amber-500/40 rounded-sm px-1"
          title="Formule simplifiée — ignore les effets conditionnels (picole, états, paliers), puissance %, dommages armes, et plusieurs règles de combat. À recaler."
        >
          beta
        </span>
      </div>
      <ul className="space-y-1">
        {filtered.map(({ breed, combo, leadSpell, spellsBySpellId }) => {
          const el = combo.lead?.dominantElement ?? 'neutral'
          return (
            <li key={breed.id} className="relative group/row">
              <Link
                to={`/classes/${breed.id}`}
                className="flex items-center gap-2 rounded-sm border border-transparent hover:border-amber-500/40 hover:bg-amber-900/10 transition-colors p-1"
              >
                <span className="h-10 w-10 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-arcane-500/30 flex items-center justify-center">
                  {breed.img ? (
                    <img src={breed.img} alt="" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-sm opacity-30">🎭</span>
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-white truncate">{breed.name}</div>
                  <div
                    className="text-[10px] font-mono text-white/50 flex items-center gap-2 truncate"
                    title={`Combo PA ${combo.paUsed}/${combo.paPool}`}
                  >
                    {leadSpell && <span className="truncate">{leadSpell.name}</span>}
                    <span className={ELEMENT_COLOR[el]}>{elementLabels[spellElementToKey(el)]}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-black text-sm text-gold-200 tabular-nums">
                    {fmt(combo.totalDamage)}
                  </div>
                  <div className="text-[9px] font-mono uppercase tracking-wider text-white/40">
                    /tour
                  </div>
                </div>
              </Link>
              <div className="hidden group-hover/row:block">
                <BreedComboTooltip combo={combo} spellsBySpellId={spellsBySpellId} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
