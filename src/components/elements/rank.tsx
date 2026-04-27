// Helpers partagés pour afficher un classement (top 1/2/3) d'éléments :
// - médailles SVG (Crown/Trophy/Medal en fill weight)
// - classe de couleur par rang (or / argent / bronze / discret)
// - util de tri dense par valeur ascendante (la plus basse = meilleur)

import { Crown, Medal, Trophy } from '@phosphor-icons/react'

export function RankMedal({ rank }: { rank: number | undefined }) {
  // Slot fixe (largeur d'une icône) même quand pas de médaille — sinon les
  // valeurs sautent en colonne entre les lignes médaillées et les autres.
  return (
    <span className="inline-flex w-4 justify-center items-center">
      {rank === 1 && <Crown size={14} weight="fill" className="text-amber-300" />}
      {rank === 2 && <Trophy size={14} weight="fill" className="text-slate-300" />}
      {rank === 3 && <Medal size={14} weight="fill" className="text-orange-400" />}
    </span>
  )
}

export function rankClass(rank: number | undefined): string {
  if (rank === 1) return 'text-amber-300 font-semibold'
  if (rank === 2) return 'text-white/85'
  if (rank === 3) return 'text-white/70'
  return 'text-white/50'
}

/** Trie les entrées sur `getValue(item)` ascendant (NaN en queue), assigne
 *  un rang 1-N aux entrées finies. Égalités = même rang (rang dense). */
export function rankByValue<K, T>(
  items: T[],
  getKey: (item: T) => K,
  getValue: (item: T) => number,
): Map<K, number> {
  const finite = items.filter((it) => Number.isFinite(getValue(it)))
  const sorted = [...finite].sort((a, b) => getValue(a) - getValue(b))
  const out = new Map<K, number>()
  let prevVal: number | undefined
  let prevRank = 0
  let cursor = 0
  for (const it of sorted) {
    cursor++
    const v = getValue(it)
    const rank = prevVal != null && v === prevVal ? prevRank : cursor
    out.set(getKey(it), rank)
    prevVal = v
    prevRank = rank
  }
  return out
}
