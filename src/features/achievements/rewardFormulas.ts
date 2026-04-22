// Formules de récompense d'un succès Dofus.
// Source : déminifié depuis dofusdb.fr/js/app.*.js — les fonctions
// getKamasReward et getXpReward de leur propre frontend.
//
// DofusDB stocke uniquement les *ratios* (kamasRatio, experienceRatio).
// Les montants absolus se calculent côté client en fonction du niveau du joueur
// et du niveau du succès.
//
// Paramètres communs :
//   - multiplier : bonus global (events type "double XP"). En conditions normales = 1.
//   - playerLevel : on utilise -1 comme "inconnu" → mappe sur 200 côté XP,
//     et sur achievementLevel côté kamas si kamasScaleWithPlayerLevel=false.

/**
 * Calcule le montant de kamas absolu à partir d'un reward DofusDB.
 *
 * Formule originale :
 *   const o = scaleFlag && playerLevel !== -1 ? playerLevel : achievementLevel
 *   return floor((o² + 20o - 20) × ratio × multiplier)
 */
export function computeKamasReward(
  kamasScaleWithPlayerLevel: boolean,
  achievementLevel: number,
  kamasRatio: number,
  multiplier: number = 1,
  playerLevel: number = -1,
): number {
  const level =
    kamasScaleWithPlayerLevel && playerLevel !== -1 ? playerLevel : achievementLevel
  return Math.floor((level * level + 20 * level - 20) * kamasRatio * multiplier)
}

/**
 * Constante de scaling XP appliquée en bout de chaîne sur toutes les formules
 * de récompense de succès. Vérifié par comparaison avec les valeurs exactes
 * affichées in-game : sans ce facteur on est ~4-5 % sous le vrai montant.
 */
const XP_REWARD_CONSTANT = 1.05

/**
 * Calcule le montant d'XP absolu à partir d'un reward DofusDB.
 *
 * Formule :
 *   if (playerLevel === -1) playerLevel = 200
 *   base =
 *     if (playerLevel > achievementLevel)
 *       i = min(playerLevel, 1.5 × achievementLevel)
 *       o = achievementLevel × (100 + 2×achievementLevel)² / 20 × ratio × multiplier
 *       s = i × (100 + 2×i)² / 20 × ratio × multiplier
 *       → 0.7 × s + 0.3 × o
 *     else
 *       playerLevel × (100 + 2×playerLevel)² / 20 × ratio × multiplier
 *   return round(base × 1.05)
 *
 * ⚠ On arrondit à l'entier le plus proche (pas floor) : Dofus règle l'arrondi
 * standard sur ces rewards, c'est visible sur les petits succès (1 xp de delta sinon).
 */
export function computeXpReward(
  playerLevel: number,
  achievementLevel: number,
  experienceRatio: number,
  multiplier: number = 1,
): number {
  const lvl = playerLevel === -1 ? 200 : playerLevel
  let base: number
  if (lvl > achievementLevel) {
    const i = Math.min(lvl, 1.5 * achievementLevel)
    const o =
      (achievementLevel * Math.pow(100 + 2 * achievementLevel, 2)) / 20 * multiplier * experienceRatio
    const s = (i * Math.pow(100 + 2 * i, 2)) / 20 * multiplier * experienceRatio
    base = 0.7 * s + 0.3 * o
  } else {
    base = (lvl * Math.pow(100 + 2 * lvl, 2)) / 20 * multiplier * experienceRatio
  }
  return Math.round(base * XP_REWARD_CONSTANT)
}

/** Formate un nombre en style FR : "12 345 678". */
export function formatAmount(n: number): string {
  return n.toLocaleString('fr-FR')
}
