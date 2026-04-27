// Détermine l'élément à privilégier pour rusher un donjon, à partir des
// résistances du boss (au plus haut grade) et de la moyenne des résistances
// des monstres "trash" (tous les autres mobs du donjon, eux aussi au plus
// haut grade).
//
// Heuristique : pour chaque élément, on calcule la résistance moyenne ; le
// "favori" est l'élément avec la plus basse résistance (= plus de dégâts
// passent). On distingue trash (salles) et boss car ils ont souvent des
// faiblesses différentes — un boss peut être très résistant dans l'élément
// faible des trash, d'où le split "salles | boss" affiché en UI.

import type { Dungeon, Monster, MonsterGrade } from '@/db/schema'
import type { ElementKey } from '@/features/elements/labels'

/** Mapping élément → champ de résistance sur `MonsterGrade`.
 *  Neutre exclu : pas un vrai élément jouable (les builds Dofus sont
 *  toujours terre/feu/eau/air). */
export type DamageElement = Exclude<ElementKey, 'neutre'>
const RES_KEY: Record<DamageElement, keyof MonsterGrade> = {
  terre: 'earthResistance',
  feu: 'fireResistance',
  eau: 'waterResistance',
  air: 'airResistance',
}

export const ELEMENT_KEYS: DamageElement[] = ['terre', 'feu', 'eau', 'air']

export interface ElementBreakdown {
  key: DamageElement
  /** Moyenne des résistances trash (NaN si aucune donnée). */
  trashRes: number
  /** Résistance du boss (NaN si pas de boss / pas de grade). */
  bossRes: number
  /** Nombre de monstres trash effectivement utilisés dans la moyenne. */
  trashCount: number
}

export interface DungeonElementAnalysis {
  /** Éléments avec la plus basse résistance moyenne sur les trash (1+
   *  entrées en cas d'égalité). */
  trashElements: DamageElement[]
  /** Éléments avec la plus basse résistance sur le boss (1+ en cas d'égalité). */
  bossElements: DamageElement[]
  /** Détail par élément (4 entrées : terre/feu/eau/air), pour le hover. */
  breakdown: ElementBreakdown[]
}

function topGrade(m: Monster | undefined): MonsterGrade | undefined {
  return m?.grades?.[m.grades.length - 1]
}

export interface MonsterElementBreakdown {
  key: DamageElement
  res: number
}

export interface MonsterElementAnalysis {
  /** Éléments avec la plus basse résistance (1+ en cas d'égalité). */
  bestElements: DamageElement[]
  breakdown: MonsterElementBreakdown[]
}

/** Analyse mono-monstre : résistances au plus haut grade, podium des 4
 *  éléments jouables (NaN si carac inconnue). */
export function analyzeMonsterElements(monster: Monster): MonsterElementAnalysis {
  const grade = topGrade(monster)
  const breakdown: MonsterElementBreakdown[] = ELEMENT_KEYS.map((key) => {
    const r = grade?.[RES_KEY[key]]
    return { key, res: typeof r === 'number' ? r : NaN }
  })
  return {
    bestElements: pickLowest(breakdown, (b) => b.res),
    breakdown,
  }
}

export function analyzeDungeonElements(
  dungeon: Dungeon,
  boss: Monster | undefined,
  monsterMap: Map<number, Monster>,
): DungeonElementAnalysis {
  const trash: Monster[] = []
  for (const id of dungeon.monsterIds ?? []) {
    if (id === boss?.id) continue
    const m = monsterMap.get(id)
    if (m) trash.push(m)
  }

  const bossGrade = topGrade(boss)

  const breakdown: ElementBreakdown[] = ELEMENT_KEYS.map((key) => {
    const resKey = RES_KEY[key]
    let sum = 0
    let n = 0
    for (const m of trash) {
      const g = topGrade(m)
      const r = g?.[resKey]
      if (typeof r === 'number') {
        sum += r
        n++
      }
    }
    const bossR = bossGrade?.[resKey]
    return {
      key,
      trashRes: n > 0 ? sum / n : NaN,
      bossRes: typeof bossR === 'number' ? bossR : NaN,
      trashCount: n,
    }
  })

  return {
    trashElements: pickLowest(breakdown, (b) => b.trashRes),
    bossElements: pickLowest(breakdown, (b) => b.bossRes),
    breakdown,
  }
}

/** Renvoie tous les éléments à la valeur finie la plus basse (toutes les
 *  égalités, pas qu'un seul). */
function pickLowest<T extends { key: DamageElement }>(
  items: T[],
  getValue: (item: T) => number,
): DamageElement[] {
  const finite = items.filter((it) => Number.isFinite(getValue(it)))
  if (finite.length === 0) return []
  const min = Math.min(...finite.map(getValue))
  return finite.filter((it) => getValue(it) === min).map((it) => it.key)
}
