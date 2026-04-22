// Approximation "rush-friendly" de l'XP de combat Dofus.
//
// ⚠ Ce n'est PAS la formule officielle exacte. On simplifie volontairement pour
// pouvoir estimer rapidement le gain d'un combat dans le router, quitte à
// raffiner plus tard avec la vraie formule (scaling de groupe, table de facteurs
// sagesse par palier, bonus Ocre, Prospection d'XP, abo, etc.).
//
// Formule utilisée (V1) :
//   xp ≈ baseXp × levelFactor × (1 + wisdom/100) × (1 + challengeBonus)
//
// - baseXp          : `xp` du monstre tel qu'exposé par DofusDB
// - levelFactor     : pénalité de surniveau (voir `levelScalingFactor`)
// - wisdom          : sagesse du combattant (bonus %)
// - challengeBonus  : 0 = aucun challenge, 0.5 = +50 %, 1.0 = +100 %, etc.
//
// Simplifications volontaires :
//   • pas de répartition de groupe (on assume solo, ou xp déjà pré-répartie)
//   • pas de bonus Ocre / Prospection / abo / bonus weekend
//   • levelFactor piecewise linéaire (1.0 jusqu'à +10 lvls, décroissance ensuite)

export interface CombatXpParams {
  /** XP de base du monstre (champ DofusDB `xp`). */
  baseXp: number
  /** Niveau du personnage qui encaisse l'XP. */
  playerLevel: number
  /** Niveau du monstre (ou niveau moyen/effectif du groupe monstre). */
  monsterLevel: number
  /** Sagesse du perso en %. Défaut 0. */
  wisdom?: number
  /**
   * Bonus de challenges, en fraction (0 = aucun, 0.5 = +50 %, 2 = ×3).
   * Correspond à la somme des bonus de challenges réussis.
   */
  challengeBonus?: number
}

/**
 * Estime l'XP de combat gagnée en tuant un monstre (ou la part d'XP revenant
 * au combattant si on passe une part pré-calculée).
 *
 * Retourne un entier (arrondi au plus proche).
 */
export function estimateCombatXp({
  baseXp,
  playerLevel,
  monsterLevel,
  wisdom = 0,
  challengeBonus = 0,
}: CombatXpParams): number {
  if (!Number.isFinite(baseXp) || baseXp <= 0) return 0

  const level = levelScalingFactor(playerLevel, monsterLevel)
  const wis = 1 + Math.max(0, wisdom) / 100
  const chal = 1 + Math.max(0, challengeBonus)

  return Math.round(baseXp * level * wis * chal)
}

/**
 * Facteur de scaling selon l'écart de niveau (perso vs monstre).
 *
 * - perso ≤ monstre + 10 : 1.0 (full xp, même si sous-niveau)
 * - perso > monstre + 10 : décroissance linéaire, plancher à 0.1
 *
 * La vraie formule Dofus est plus agressive et non-linéaire, mais cette
 * approx donne un ordre de grandeur correct pour les scénarios rush
 * (perso rarement plus de 20-30 niveaux au-dessus de sa zone de farm).
 */
export function levelScalingFactor(playerLevel: number, monsterLevel: number): number {
  if (!Number.isFinite(playerLevel) || !Number.isFinite(monsterLevel)) return 1
  const delta = playerLevel - monsterLevel
  if (delta <= 10) return 1
  const decayed = 1 - (delta - 10) * 0.05
  return Math.max(0.1, decayed)
}

/**
 * XP total estimée en tuant un groupe de monstres (somme des baseXp × facteurs).
 *
 * `monsterLevel` est ici le niveau effectif du groupe (en général max ou moyenne
 * des mobs présents). Si tu veux être fidèle à Dofus, passe la somme des niveaux
 * des mobs divisée par le nombre de combattants — on affinera plus tard.
 */
export function estimateCombatXpForGroup(params: {
  baseXpTotal: number
  playerLevel: number
  monsterGroupLevel: number
  wisdom?: number
  challengeBonus?: number
}): number {
  return estimateCombatXp({
    baseXp: params.baseXpTotal,
    playerLevel: params.playerLevel,
    monsterLevel: params.monsterGroupLevel,
    wisdom: params.wisdom,
    challengeBonus: params.challengeBonus,
  })
}
