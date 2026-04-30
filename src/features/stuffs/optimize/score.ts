// Score linéaire d'un build + check des hard constraints.
//
// Score = Σ w[c] × min(bonus[c], cap[c])  +  bonus[PASSIF_KEY]
// Le min(.,cap) sert pour PA/PM/PO uniquement : au-delà du cap canonique
// in-game (12/6/6), tout PA/PM/PO supplémentaire est inutile, donc score=0
// — mais l'item peut rester compétitif via ses *autres* stats. On ne rejette
// jamais un item qui dépasse le cap, on plafonne juste sa contribution.
//
// Le `bonus[PASSIF_KEY]` est une contribution implicite (poids 1, pas dans
// `byChar`) utilisée pour valoriser les passifs Dofus qui ne sont pas dans
// le bonus vector standard.

/** Clé synthétique réservée pour les bonus implicites (passifs Dofus etc.).
 *  Choisi négatif pour garantir aucune collision avec un charId DofusDB
 *  (qui sont positifs). Voir `CandidateItem.passifBonus`. */
export const PASSIF_BONUS_KEY = -1

import { COMBAT_CAPS, type CharParam } from './params'
import type { BonusVector } from './types'

/**
 * Bonus combat venant de l'altération de forgemagie : +1 PA, +1 PM, +1 PO
 * quand activée. Renvoie 0 sinon.
 */
function altBonusFor(charId: number, alterationEnabled: boolean): number {
  if (!alterationEnabled) return 0
  if (charId === 1 || charId === 23 || charId === 19) return 1
  return 0
}

/**
 * Total final pour une carac, en sommant base + parcho (= baseStats),
 * altération forgemagie, et bonus items.
 */
export function totalFor(
  charId: number,
  bonus: BonusVector,
  baseStats: Record<number, number>,
  alterationEnabled: boolean,
): number {
  return (
    (baseStats[charId] ?? 0) +
    altBonusFor(charId, alterationEnabled) +
    (bonus[charId] ?? 0)
  )
}

/**
 * Pénalité par point manquant sur une cible (hard min). Très élevée pour
 * dominer toute contribution de poids — l'algo doit TOUJOURS préférer un
 * item qui ferme un déficit, même s'il sacrifie du score normal.
 *
 * ⚠ Cette pénalité ne sort JAMAIS de `selectionScore` — elle ne pollue pas
 * `scoreOf` qui reste un score "lisible" (weights-only). C'est ce qu'on
 * affiche dans la UI (badges, tooltip, alternatives). L'algo de sélection
 * lui utilise `selectionScore` qui inclut la pénalité — d'où la robustesse
 * sur les contraintes sans badges à 7 chiffres dans l'UI.
 */
const CONSTRAINT_PENALTY = 1_000_000

/**
 * Score d'un build "lisible" : Σ w × bonus (avec cap PA/PM/PO 12/6/6).
 * AUCUNE pénalité de contrainte. C'est le score qu'on affiche dans l'UI
 * (badges sur slots, tooltip "+X au build", alternatives).
 *
 * `bonus` = bonus items + panoplies actives.
 * `baseStats` = base + parcho.
 */
export function scoreOf(
  bonus: BonusVector,
  byChar: Record<number, CharParam>,
  baseStats: Record<number, number>,
  alterationEnabled: boolean,
): number {
  let s = 0
  for (const charIdStr in byChar) {
    const charId = Number(charIdStr)
    const cp = byChar[charIdStr]
    if (!cp.weight) continue
    const itemContribution = bonus[charId] ?? 0
    const cap = COMBAT_CAPS[charId]
    let effective = itemContribution
    if (cap != null) {
      const baseAlt =
        (baseStats[charId] ?? 0) + altBonusFor(charId, alterationEnabled)
      const gap = Math.max(0, cap - baseAlt)
      effective = Math.min(itemContribution, gap)
    }
    s += cp.weight * effective
  }
  // Bonus implicites (passifs Dofus etc.) — somme directe, weight = 1. Indep
  // du `byChar` : un passif vaut quelque chose même si l'utilisateur n'a pas
  // configuré de poids sur les caracs natives.
  s += bonus[PASSIF_BONUS_KEY] ?? 0
  return s
}

/**
 * Score utilisé par le solveur pour ses choix internes : `scoreOf` MOINS la
 * pénalité de déficit pour chaque cible non atteinte. C'est ce qui pousse
 * l'algo à préférer un item qui ferme un manque, même au détriment du score
 * pur. JAMAIS exposé à l'UI — uniquement utilisé pour le tri / la sélection.
 */
export function selectionScore(
  bonus: BonusVector,
  byChar: Record<number, CharParam>,
  baseStats: Record<number, number>,
  alterationEnabled: boolean,
): number {
  let s = scoreOf(bonus, byChar, baseStats, alterationEnabled)
  for (const charIdStr in byChar) {
    const min = byChar[charIdStr].min
    if (min == null) continue
    const charId = Number(charIdStr)
    const total = totalFor(charId, bonus, baseStats, alterationEnabled)
    const deficit = Math.max(0, min - total)
    if (deficit > 0) s -= deficit * CONSTRAINT_PENALTY
  }
  return s
}

/** Résultat de la vérification des hard constraints. */
export type ConstraintCheck =
  | { ok: true }
  | { ok: false; charId: number; required: number; actual: number }

/**
 * Vérifie que le total (base + parcho + altération + items) atteint chaque
 * hard min déclaré. Retourne le PREMIER manquement — l'UI peut afficher la
 * raison directement.
 */
export function checkConstraints(
  bonus: BonusVector,
  byChar: Record<number, CharParam>,
  baseStats: Record<number, number>,
  alterationEnabled: boolean,
): ConstraintCheck {
  for (const charIdStr in byChar) {
    const min = byChar[charIdStr].min
    if (min == null) continue
    const charId = Number(charIdStr)
    const total = totalFor(charId, bonus, baseStats, alterationEnabled)
    if (total < min) {
      return { ok: false, charId, required: min, actual: total }
    }
  }
  return { ok: true }
}

/** Somme `b` dans `a` (mute `a`). */
export function addBonusInto(a: BonusVector, b: BonusVector): void {
  for (const k in b) {
    a[k] = (a[k] ?? 0) + b[k]
  }
}

/** Soustrait `b` de `a` (mute `a`). */
export function subBonusInto(a: BonusVector, b: BonusVector): void {
  for (const k in b) {
    a[k] = (a[k] ?? 0) - b[k]
  }
}
