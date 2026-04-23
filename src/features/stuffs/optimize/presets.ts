// Presets de scoring prêts à l'emploi.
//
// Un preset = un ScoreConfig (Record<charId, weight>) construit depuis un
// contexte utilisateur (éléments visés, axe de dommages…). Les charIds suivent
// DofusDB et sont dupliqués dans StuffDetailPage (objet CHAR). On garde cette
// source de vérité ici pour éviter une dépendance circulaire avec la page.

import type { ScoreConfig } from './types'

export type DamageElement = 'earth' | 'fire' | 'water' | 'air' | 'neutral'
export type DamageAxis = 'melee' | 'distance' | 'spell' | 'weapon' | 'all'

/** Map élément → (charId stat principale, charId dmg flat). */
const ELEMENT_CHARS: Record<DamageElement, { stat?: number; dmgFlat: number }> = {
  earth:   { stat: 10, dmgFlat: 88 },  // force → dmgTerre
  water:   { stat: 13, dmgFlat: 90 },  // chance → dmgEau
  air:     { stat: 14, dmgFlat: 91 },  // agi → dmgAir
  fire:    { stat: 15, dmgFlat: 89 },  // intel → dmgFeu
  neutral: { dmgFlat: 92 },            // pas de stat dédiée (souvent force)
}

export interface DamagePresetConfig {
  /** Éléments considérés comme "principaux". Au moins un. */
  elements: DamageElement[]
  /** Axe de dommages privilégié. */
  axis: DamageAxis
  /** Inclure les dommages critiques flat (charId 86) dans le score. Default true. */
  includeCritical?: boolean
  /** Poids pour CC% (charId 18). Default 2. */
  critWeight?: number
}

/**
 * Preset "Dommages" — score linéaire approximant la puissance offensive.
 *
 * Philosophie :
 *   - Stats élémentaires (force/chance/agi/intel) des éléments sélectionnés comptent 1:1
 *   - Dommages flat élém (88-92) comptent 5:1 (valeur finale très amplifiée par la stat)
 *   - Puissance (25) compte 2:1 (équivalent ~2 stats élém)
 *   - "Dommages" génériques (16) comptent 5 × nb_éléments_sélectionnés (s'applique à chaque élément)
 *   - Dmg% de l'axe choisi (122/125/120/123) compte 3:1
 *   - CC% (18) compte critWeight (défaut 2) — approx multiplicateur ×1.5 sur les CC
 *   - Dmg crit flat (86) compte 3:1 si includeCritical
 *
 * Pas prétendu optimal — c'est une heuristique raisonnable qui trie correctement
 * des dizaines de milliers de combinaisons. Les poids sont tunables depuis l'UI.
 */
export function buildDamagePreset(cfg: DamagePresetConfig): ScoreConfig {
  const weights: Record<number, number> = {}
  const elts: DamageElement[] = cfg.elements.length > 0 ? cfg.elements : ['earth']
  const axisChar = axisCharId(cfg.axis)

  for (const el of elts) {
    const m = ELEMENT_CHARS[el]
    if (m.stat != null) weights[m.stat] = (weights[m.stat] ?? 0) + 1
    weights[m.dmgFlat] = (weights[m.dmgFlat] ?? 0) + 5
  }
  // Puissance (25) : +1 dans CHAQUE carac élémentaire → poids = nb d'éléments
  // sélectionnés. Indifférent à côté d'une stat élémentaire en mono, mais
  // devient très fort en multi-élém.
  weights[25] = (weights[25] ?? 0) + elts.length
  // Dommages génériques (16) s'ajoutent à chaque élément — bénéfice multiplié.
  weights[16] = (weights[16] ?? 0) + 5 * elts.length
  // Dmg% axe.
  if (axisChar != null) {
    weights[axisChar] = (weights[axisChar] ?? 0) + 3
  }
  // CC%.
  weights[18] = (weights[18] ?? 0) + (cfg.critWeight ?? 2)
  // Dmg crit flat.
  if (cfg.includeCritical !== false) {
    weights[86] = (weights[86] ?? 0) + 3
  }

  return {
    weights,
    label: `Dommages (${elts.join('/')}, ${cfg.axis})`,
  }
}

function axisCharId(axis: DamageAxis): number | null {
  switch (axis) {
    case 'melee':    return 125
    case 'distance': return 120
    case 'spell':    return 123
    case 'weapon':   return 122
    case 'all':      return null
  }
}
