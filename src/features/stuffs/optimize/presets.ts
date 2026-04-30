// Bibliothèque de presets pour l'auto-générateur de stuff.
//
// Chaque preset = une factory qui pond un `byChar: Record<charId, CharParam>`
// que l'utilisateur peut ensuite ajuster slider par slider. Les presets ne
// portent PAS de hard mins par défaut — ces derniers sont des choix utilisateur
// (un build "Dommages Feu" ne devrait pas imposer 12 PA s'il sert à un mage
// qui jouera 7 PA, par exemple). L'UI propose un bloc "shortcuts mins" séparé
// (12/6/6, +200 sasa…) que le user active à la main.

import type { CharParam } from './params'

export type DamageElement = 'earth' | 'fire' | 'water' | 'air' | 'neutral'
export type DamageAxis = 'melee' | 'distance' | 'spell' | 'weapon' | 'all'

/** Map élément → (charId stat principale, charId dmg flat). */
const ELEMENT_CHARS: Record<DamageElement, { stat?: number; dmgFlat: number }> = {
  earth:   { stat: 10, dmgFlat: 88 },  // force → dmgTerre
  water:   { stat: 13, dmgFlat: 90 },  // chance → dmgEau
  air:     { stat: 14, dmgFlat: 91 },  // agi → dmgAir
  fire:    { stat: 15, dmgFlat: 89 },  // intel → dmgFeu
  neutral: { dmgFlat: 92 },
}

const AXIS_CHAR: Record<DamageAxis, number | null> = {
  melee:    125,
  distance: 120,
  spell:    123,
  weapon:   122,
  all:      null,
}

/** Helper : ajoute un poids à une entrée byChar (cumule avec l'existant). */
function addWeight(
  out: Record<number, CharParam>,
  charId: number,
  weight: number,
): void {
  const cur = out[charId] ?? {}
  out[charId] = { ...cur, weight: (cur.weight ?? 0) + weight }
}

/**
 * Preset paramétrique "Dommages" : maximise la puissance offensive sur un
 * (ou plusieurs) éléments + un axe de dégâts.
 *
 * Heuristique de poids :
 *   - Stats élém (force/chance/agi/intel) = 1 par élément ciblé
 *   - Dommages flat élém (88-92) = 5 par élément (très amplifié par la stat)
 *   - Puissance (25) = 1 × nb d'éléments (multiplicatif sur chaque carac)
 *   - Dommages génériques (16) = 5 × nb d'éléments
 *   - Dmg% axe = 3
 *
 * Crits (CC% + Dmg crit flat) : NON inclus par défaut. Sans CC% élevé, le
 * Dmg crit flat ne contribue presque rien à l'espérance de dégâts. On les
 * active ensemble via `crit: true` — c'est volontairement couplé pour que
 * l'utilisateur choisisse explicitement "build crit ou pas".
 */
export function buildDamageByChar(opts: {
  elements: DamageElement[]
  axis: DamageAxis
  /** Build orienté crit : ajoute du poids sur CC% (18) ET Dmg crit flat (86)
   *  ensemble. Un build crit veut maximiser la proba ET l'amplitude — l'un
   *  sans l'autre est inutile. Default `false`. */
  crit?: boolean
}): Record<number, CharParam> {
  const out: Record<number, CharParam> = {}
  const elts = opts.elements.length > 0 ? opts.elements : ['earth' as const]
  for (const el of elts) {
    const m = ELEMENT_CHARS[el]
    if (m.stat != null) addWeight(out, m.stat, 1)
    addWeight(out, m.dmgFlat, 5)
  }
  addWeight(out, 25, elts.length)         // Puissance
  addWeight(out, 16, 5 * elts.length)     // Dommages génériques
  const ax = AXIS_CHAR[opts.axis]
  if (ax != null) addWeight(out, ax, 3)
  if (opts.crit) {
    // Le `dmgCrit` (charId 86) ne contribue qu'aux coups critiques :
    //   E[dmg crit contribution] = critP × dmgCrit
    // Donc maximiser CC% (charId 18) est aussi important que maximiser le
    // dmgCrit lui-même — les deux sont multiplicativement liés. Notre
    // scoring est linéaire, on ne peut pas capter la multiplication ; on
    // compense en mettant un poids très élevé sur CC% (≥ celui du dmgCrit)
    // pour que l'algo pousse fort dans cette direction.
    //
    // Note tuning : un item donne typiquement +1-5% CC vs +10-30 dmgCrit
    // → CC% est numériquement plus rare, donc mérite un poids plus élevé
    // pour rester compétitif vs dmgCrit dans le score linéaire.
    addWeight(out, 18, 15 + 5 * elts.length)    // CC%
    addWeight(out, 86, 5 + 5 * elts.length)     // Dmg crit flat
  }
  return out
}

/**
 * Preset "Tank" : maximise la survie. Vita + résistances % et fixes.
 * Ignore complètement les stats offensives.
 */
export function buildTankByChar(): Record<number, CharParam> {
  const out: Record<number, CharParam> = {}
  addWeight(out, 11, 0.5)  // Vitalité (poids modéré : 1 PV ≪ 1 stat élém)
  // Résistances % par élément (charIds DofusDB)
  addWeight(out, 33, 3)    // Res % Terre
  addWeight(out, 34, 3)    // Res % Feu
  addWeight(out, 35, 3)    // Res % Eau
  addWeight(out, 36, 3)    // Res % Air
  addWeight(out, 37, 2)    // Res % Neutre
  // Résistances flat — TODO ajuster les charIds après sync (cf. db.characteristics)
  return out
}

/**
 * Preset "Sasa" : maximise la sagesse pour le farm d'XP.
 * Pas de hard min — le user peut ajouter un min à la main.
 */
export function buildWisdomByChar(): Record<number, CharParam> {
  const out: Record<number, CharParam> = {}
  addWeight(out, 12, 5) // Sagesse
  return out
}

/**
 * Preset "Initiative" : maximise l'initiative pour jouer en premier.
 */
export function buildInitiativeByChar(): Record<number, CharParam> {
  const out: Record<number, CharParam> = {}
  addWeight(out, 44, 5)  // Initiative (charId DofusDB ; à confirmer)
  return out
}

/**
 * Catalogue de presets non-paramétriques. Le preset "Dommages" est traité à
 * part car il a sa config (éléments + axe).
 */
export interface PresetEntry {
  id: string
  label: string
  description: string
  /** Si défini, c'est un preset PARAMÉTRIQUE — l'UI rend son sub-form
   *  avant le bouton "Appliquer le preset". */
  parametric?: 'damage'
  build?: () => Record<number, CharParam>
}

export const PRESETS: readonly PresetEntry[] = [
  {
    id: 'damage',
    label: 'Dommages',
    description: 'Maximise la puissance offensive sur des éléments et un axe.',
    parametric: 'damage',
  },
  {
    id: 'tank',
    label: 'Tank',
    description: 'Vie + résistances % toutes écoles.',
    build: buildTankByChar,
  },
  {
    id: 'wisdom',
    label: 'Sasa farming',
    description: 'Maximise la sagesse pour le farm XP.',
    build: buildWisdomByChar,
  },
  {
    id: 'initiative',
    label: 'Initiative',
    description: 'Le plus haut total d\'initiative possible.',
    build: buildInitiativeByChar,
  },
] as const
