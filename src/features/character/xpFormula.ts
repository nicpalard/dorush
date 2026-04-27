// Formule officielle d'XP de combat Dofus, portée du client Ankama décompilé
// (cf `Ankama_UI > Tooltips > FormulasHandler.as :: initXpFormula()`).
//
// Référence C# : Giny.NETCore 2.68 — `FightFormulas.cs` (et son ancêtre Symbioz
// 2.38). On reproduit la logique au tronc près (`Math.trunc` à chaque étape) pour
// matcher exactement les valeurs du client.
//
// Validation empirique (mesures perso, group_lvl=160, xp_base=38600) :
//   Lv 1 sasa 0 : prédit 2 786 vs observé 2 875 (+3 %, bruit / Almanax)
//   Lv 1 sasa 100 : 5 571 vs 5 571 ✓
//   Lv 51 sasa 100 : 30 903 vs 30 903 ✓
//   Lv 60 sasa 100 : 35 462 vs 35 462 ✓
//   Lv 110 sasa 100 : 55 267 vs 55 267 ✓
//   Lv 160 sasa 100 : 50 662 vs 50 662 ✓
//
// Le ×1.05 que les joueurs observent in-game correspond ici au paramètre
// `mapRewardRate` (boost zone hebdo / Almanax / abonnement).

/** Coefficient de "bonus de groupe joueurs" selon le nombre de joueurs
 *  significatifs (= ≥ lvl_max_groupe / 3). Index = nSig - 1. */
const XP_GROUP_COEF = [1, 1.1, 1.5, 2.3, 3.1, 3.6, 4.2, 4.7] as const

export interface CombatXpInput {
  /** Somme des `gradeXp` des monstres tués dans le combat. */
  xpBase: number
  /** Somme des niveaux des monstres dans le combat (= "lvlMonsters" du client). */
  groupLevel: number
  /** Niveau du plus haut monstre du combat (sert au cap surniveau). */
  maxMonsterLevel: number
  /** Niveau du joueur qui encaisse l'XP. */
  playerLevel: number
  /** Sagesse totale du combattant (caracs + équipements + buffs). Défaut 0. */
  wisdom?: number
  /**
   * Niveaux des autres joueurs présents (vide / undefined = solo). Le perso
   * lui-même est exclu de cette liste — son `playerLevel` est ajouté en interne.
   */
  partnerLevels?: number[]
  /**
   * Bonus % global appliqué tout en bout de chaîne (Almanax, abo, zone hebdo,
   * bonus serveur). Ex: 5 = +5 % (= le ×1.05 Dofus standard).
   */
  mapRewardRate?: number
}

/**
 * Calcule l'XP effectivement reçue par un joueur après un combat, selon la
 * formule officielle Ankama. Renvoie un entier (chaque étape `trunc` comme
 * dans le client).
 */
export function computeCombatXp(input: CombatXpInput): number {
  const {
    xpBase,
    groupLevel,
    maxMonsterLevel,
    playerLevel,
    wisdom = 0,
    partnerLevels = [],
    mapRewardRate = 0,
  } = input

  if (xpBase <= 0 || playerLevel <= 0 || groupLevel <= 0 || maxMonsterLevel <= 0) {
    return 0
  }

  const allPlayerLevels = [playerLevel, ...partnerLevels]
  const lvlPlayers = allPlayerLevels.reduce((s, l) => s + l, 0)
  const lvlMaxGroup = Math.max(...allPlayerLevels)

  // Joueurs "significatifs" : ceux à portée XP du plus haut (≥ lvl_max / 3).
  // Min 1 (le perso compte toujours).
  const nSig = Math.max(
    1,
    allPlayerLevels.filter((l) => l >= lvlMaxGroup / 3).length,
  )
  const groupCoef =
    XP_GROUP_COEF[Math.min(nSig - 1, XP_GROUP_COEF.length - 1)]

  // Coef diff niveau (pénalité surniveau / bonus sous-niveau). Deux variantes
  // selon qu'on calcule la part solo ou la part de groupe.
  const coefDiffSolo = coefDiffLvl(playerLevel, groupLevel)
  const coefDiffGroup = coefDiffLvl(lvlPlayers, groupLevel)

  // Cap "anti-dégueu" : un perso lvl X tuant un mob lvl Y << X plafonne à
  // 2.5 × Y. Concrètement, ne dépasse pas (2.5 × max_mob_lvl) niveaux comptés.
  const v = Math.min(playerLevel, Math.trunc(2.5 * maxMonsterLevel))
  const xpLimitMaxLvlSolo = (v / playerLevel) * 100
  const xpLimitMaxLvlGroup = (v / lvlPlayers) * 100

  const wisdomMult = (100 + Math.max(0, wisdom)) / 100
  const mapBonus = 1 + Math.max(0, mapRewardRate) / 100

  if (allPlayerLevels.length === 1) {
    // Solo : formule "alone" du client.
    let xp = Math.trunc(xpBase * XP_GROUP_COEF[0] * coefDiffSolo)
    xp = Math.trunc((xp * xpLimitMaxLvlSolo) / 100)
    xp = Math.trunc(xp * wisdomMult)
    xp = Math.trunc(xp * mapBonus)
    return xp
  }

  // Groupe : la part XP du joueur est l'XP groupe pondérée par sa contribution.
  let xp = Math.trunc(xpBase * groupCoef * coefDiffGroup)
  xp = Math.trunc((xp * xpLimitMaxLvlGroup) / 100)
  xp = Math.trunc(xp * wisdomMult)
  xp = Math.trunc(xp * mapBonus)
  return xp
}

/**
 * Coef de différence de niveau perso/groupe.
 *  - perso "à niveau" (entre group_lvl - 10 et group_lvl + 5) : 1
 *  - perso surniveau (lvl - 5 > group_lvl) : group_lvl / lvl
 *  - perso sous-niveau (lvl + 10 < group_lvl) : (lvl + 10) / group_lvl
 */
export function coefDiffLvl(playerOrGroupLvl: number, monstersLvl: number): number {
  if (playerOrGroupLvl - 5 > monstersLvl) return monstersLvl / playerOrGroupLvl
  if (playerOrGroupLvl + 10 < monstersLvl) return (playerOrGroupLvl + 10) / monstersLvl
  return 1
}
