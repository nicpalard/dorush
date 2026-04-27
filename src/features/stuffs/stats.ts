// Règles d'investissement de points de caractéristique Dofus.
//
// Quand tu répartis des points à la montée de niveau, chaque caractéristique
// a son propre coût par palier :
//   - Vitalité          : 1 point = 1 vita                  (aucun palier)
//   - Sagesse           : 3 points = 1 sagesse              (aucun palier)
//   - Force/Chance/     :
//     Intel/Agilité       1/1 jusqu'à 100, puis 2/1 jusqu'à 200,
//                         puis 3/1 jusqu'à 300, puis 4/1 jusqu'à 400, etc.
//
// ⚠ Les parchemins (parchotage) sont un bonus flat 0-100 *par-dessus* ces points
// investis. Ils N'ENTRENT PAS dans le calcul de coût en points : un stat parcho
// 100 reste "1 point par 1 stat" dans l'absolu, mais on le stocke séparément
// pour pouvoir raisonner sur les vrais points alloués dans le stuff.

export type CharaKey = 'vitality' | 'strength' | 'chance' | 'intelligence' | 'agility' | 'wisdom'

/** Montant max de parchotage possible par caractéristique (limite jeu). */
export const PARCHO_MAX = 100

// ---------- Caps Dofus (limites dures du jeu) ----------
//   - PA max effectif en combat : 12
//   - PM max effectif en combat : 6
//   - Résistances % max : 50 % (au-delà, le surplus est gâché)
// On les expose pour pouvoir afficher un indicateur visuel quand le stuff
// dépasse le cap — ça évite d'over-investir dans une stat sans le savoir.
export const PA_MAX = 12
export const PM_MAX = 6
export const PO_MAX = 6
export const RES_PERCENT_MAX = 50

// ---------- Baselines perso (Dofus) ----------
// Ces valeurs sont acquises par défaut, sans dépense de points :
//   - 6 PA et 3 PM de base
//   - 50 HP de base + 5 HP par niveau (hors vitalité investie et items)
//   - 0 PO (portée) — les items/sorts peuvent ajouter de la PO
//   - 1 invocation — chaque perso peut invoquer 1 créature de base
export const BASE_PA = 6

/**
 * PA de base selon le niveau du personnage.
 *   - lvl 1-99   : 6 PA
 *   - lvl 100+   : 7 PA (palier Dofus, gain automatique au lvl 100)
 *
 * À utiliser partout où le PA de base entre dans un calcul de total
 * (StuffCard, StuffDetailPage, optimiseur, simulateur de dégâts).
 */
export function basePaAtLevel(level: number | undefined): number {
  const lvl = typeof level === 'number' && Number.isFinite(level) ? level : 200
  return lvl >= 100 ? 7 : BASE_PA
}
export const BASE_PM = 3
export const BASE_HP = 50
export const HP_PER_LEVEL = 5
export const BASE_PO = 0
export const BASE_INVOCATIONS = 1

/** HP de base dépendant du niveau : 50 + 5 × level. */
export function baseHpAtLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 0) return BASE_HP
  return BASE_HP + HP_PER_LEVEL * Math.floor(level)
}

/**
 * HP totaux du perso :
 *   baseHpAtLevel(lvl) + vitalité investie + parcho vita + vita des items
 * La vitalité compte 1 pour 1 en HP.
 */
export function totalHp(level: number, vitalityTotal: number): number {
  return baseHpAtLevel(level) + Math.max(0, vitalityTotal)
}

/**
 * Bonus d'esquives/retraits PA/PM dérivé de la Sagesse.
 * Règle Dofus : chaque palier de 10 Sagesse ajoute +1 aux 4 stats
 * (Esquive PA, Esquive PM, Retrait PA, Retrait PM).
 *
 * Ex : 87 Sagesse totale → +8 aux 4 stats.
 */
export function wisdomSecondaryBonus(wisdomTotal: number): number {
  if (!Number.isFinite(wisdomTotal) || wisdomTotal <= 0) return 0
  return Math.floor(wisdomTotal / 10)
}

/**
 * Bonus Tacle + Fuite dérivés de l'Agilité.
 * Règle Dofus : chaque palier de 10 Agilité ajoute +1 Tacle ET +1 Fuite.
 */
export function agilitySecondaryBonus(agilityTotal: number): number {
  if (!Number.isFinite(agilityTotal) || agilityTotal <= 0) return 0
  return Math.floor(agilityTotal / 10)
}

/**
 * Bonus Pods dérivé de la Force.
 * Règle Dofus : 1 Force = 1 Pod (1:1).
 */
export function strengthPodsBonus(strengthTotal: number): number {
  if (!Number.isFinite(strengthTotal) || strengthTotal <= 0) return 0
  return Math.floor(strengthTotal)
}

/**
 * Bonus Prospection dérivé de la Chance.
 * Règle Dofus : chaque palier de 10 Chance ajoute +1 Prospection.
 */
export function chanceProspectionBonus(chanceTotal: number): number {
  if (!Number.isFinite(chanceTotal) || chanceTotal <= 0) return 0
  return Math.floor(chanceTotal / 10)
}

/**
 * Bonus Initiative dérivé des 4 caractéristiques élémentaires.
 * Règle Dofus : 1 Force + 1 Agi + 1 Chance + 1 Intel = 1 Initiative (1:1 par stat).
 */
export function elementalInitiativeBonus(
  strength: number,
  chance: number,
  agility: number,
  intelligence: number,
): number {
  return (
    Math.max(0, strength) +
    Math.max(0, chance) +
    Math.max(0, agility) +
    Math.max(0, intelligence)
  )
}

/**
 * Coût en points de caractéristique pour atteindre `target` dans une stat
 * "standard" (Force, Chance, Intel, Agilité). Palier de 100, coût +1 par palier.
 *
 * Ex : target=250 → 100×1 + 100×2 + 50×3 = 450 points.
 *
 * La progression est ouverte au-delà de 300 (4/1, 5/1 etc.) pour rester
 * générique si Dofus ouvre des paliers supérieurs.
 */
export function costForStandardStat(target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0
  let remaining = Math.floor(target)
  let cost = 0
  let rate = 1
  while (remaining > 0) {
    const tier = Math.min(100, remaining)
    cost += tier * rate
    remaining -= tier
    rate += 1
  }
  return cost
}

/** Vitalité : 1 point = 1 vita, linéaire. */
export function costForVitality(target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0
  return Math.floor(target)
}

/** Sagesse : 3 points = 1 sagesse, linéaire. */
export function costForWisdom(target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0
  return Math.floor(target) * 3
}

/** Dispatch selon la caractéristique. */
export function costForStat(key: CharaKey, target: number): number {
  switch (key) {
    case 'vitality': return costForVitality(target)
    case 'wisdom':   return costForWisdom(target)
    default:         return costForStandardStat(target)
  }
}

/** Stats investies (colonne "Base"). Toutes optionnelles, undefined = 0. */
export type StuffBaseStats = Partial<Record<CharaKey, number>>

/** Parchotage par stat (colonne "Parch."), clampé à [0, PARCHO_MAX]. */
export type StuffParchoStats = Partial<Record<CharaKey, number>>

/**
 * Bonus de stats apportés par les items équipés (+ panoplies actives).
 * Clé = id DofusDB de la caractéristique (plus riche que CharaKey car on veut
 * aussi additionner PA, PM, CC, %résis, etc. qui ne sont pas des CharaKey).
 */
export type StuffItemsBonus = Record<number, number>

/** DofusDB characteristic id pour chacune des 6 stats investissables. */
export const CHAR_ID_OF: Record<CharaKey, number> = {
  vitality: 11,
  strength: 10,
  chance: 13,
  agility: 14,
  intelligence: 15,
  wisdom: 12,
}

/**
 * Total par stat = base + parcho + stuff (items équipés).
 * Les paliers de coût ne s'appliquent qu'à la composante `base` (points investis) ;
 * parcho et stuff sont des apports flat.
 */
export function statTotal(
  base: StuffBaseStats | undefined,
  parcho: StuffParchoStats | undefined,
  items: StuffItemsBonus | undefined,
  key: CharaKey,
): number {
  const b = Math.max(0, base?.[key] ?? 0)
  const p = clampParcho(parcho?.[key] ?? 0)
  const s = items?.[CHAR_ID_OF[key]] ?? 0
  return b + p + s
}

/** Bonus cumulé d'un characteristic DofusDB id (ex: 1=PA, 18=CC, 33=RésTerre%). */
export function itemBonusFor(items: StuffItemsBonus | undefined, charId: number): number {
  return items?.[charId] ?? 0
}

/**
 * ID DofusDB de la stat "Dommages" générique (char 16 = allDamageBonus).
 * Cette stat donne +1 dommage à CHAQUE élément (dont le neutre), il faut donc
 * systématiquement l'ajouter à un bonus de dommages élémentaire spécifique
 * pour afficher le vrai gain.
 */
export const CHAR_ID_DAMAGE_ALL = 16

/**
 * Dommages élémentaires "effectifs" pour un élément donné.
 *   = bonus spécifique (char 88-92) + bonus "Dommages" générique (char 16)
 *
 * Ex : item avec +10 Dmg Feu et +5 Dommages → effectif = +15 Feu.
 */
export function effectiveElementDmg(
  items: StuffItemsBonus | undefined,
  elementCharId: number,
): number {
  return itemBonusFor(items, elementCharId) + itemBonusFor(items, CHAR_ID_DAMAGE_ALL)
}

/**
 * Budget de points de caractéristiques disponible à un niveau donné.
 * Règle Dofus : +5 points par niveau à partir du lvl 2, soit (level - 1) × 5.
 * Au niveau 200 : 995 points.
 */
export function pointsAvailableAtLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 1) return 0
  return (Math.floor(level) - 1) * 5
}

/** Somme des points dépensés sur toutes les stats (parchos EXCLUS). */
export function totalPointsSpent(base: StuffBaseStats | undefined): number {
  const keys: CharaKey[] = ['vitality', 'strength', 'chance', 'intelligence', 'agility', 'wisdom']
  return keys.reduce((acc, k) => acc + costForStat(k, base?.[k] ?? 0), 0)
}

export function clampParcho(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(PARCHO_MAX, Math.floor(n))
}

export function clampBase(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.floor(n)
}

// ==========================================================================
// Inverse des coûts : combien de stat on peut s'offrir avec un budget donné.
// Utilisé pour clamper automatiquement une saisie qui dépasse le budget
// disponible au niveau visé (plutôt que de laisser l'utilisateur saisir un
// nombre invalide qui rend le total incohérent).
// ==========================================================================

/**
 * Maximum de stat "standard" (Force/Chance/Intel/Agi) achetable avec un
 * budget donné, en respectant les paliers (1:1 de 1 à 100, 1:2 de 101 à 200…).
 * Greedy tier par tier : on remplit chaque palier de 100 tant qu'on peut
 * payer la tranche complète, puis on consomme la fraction du palier en cours.
 *
 * Inversement consistant avec `costForStandardStat` : pour tout `target`,
 * `maxStandardStatAchievable(costForStandardStat(target)) === target`.
 */
export function maxStandardStatAchievable(budget: number): number {
  if (!Number.isFinite(budget) || budget <= 0) return 0
  let remaining = Math.floor(budget)
  let stat = 0
  let rate = 1
  while (remaining > 0) {
    const fullTierCost = 100 * rate
    if (remaining >= fullTierCost) {
      stat += 100
      remaining -= fullTierCost
      rate += 1
    } else {
      stat += Math.floor(remaining / rate)
      remaining = 0
    }
  }
  return stat
}

/**
 * Maximum d'une stat (toute `CharaKey`) achetable avec un budget donné.
 * Vitalité 1:1, Sagesse 3:1, les 4 élémentaires via paliers.
 */
export function maxStatAchievable(key: CharaKey, budget: number): number {
  if (!Number.isFinite(budget) || budget <= 0) return 0
  switch (key) {
    case 'vitality':
      return Math.max(0, Math.floor(budget))
    case 'wisdom':
      return Math.max(0, Math.floor(budget / 3))
    default:
      return maxStandardStatAchievable(budget)
  }
}

/**
 * Points dépensés dans `base` sur toutes les stats SAUF `exclude`. Utile
 * pour calculer "de combien je dispose encore pour cette stat précise".
 */
export function pointsSpentExcluding(
  base: StuffBaseStats | undefined,
  exclude: CharaKey,
): number {
  const keys: CharaKey[] = ['vitality', 'strength', 'chance', 'intelligence', 'agility', 'wisdom']
  return keys.reduce(
    (acc, k) => (k === exclude ? acc : acc + costForStat(k, base?.[k] ?? 0)),
    0,
  )
}
