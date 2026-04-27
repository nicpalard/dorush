// Estimations de farm pour une zone : taille de groupe optimale, XP/combat,
// nombre de combats pour atteindre une cible de niveau.
//
// Sert à enrichir l'action `farm-area` dans la route avec des chiffres
// concrets (combien de mobs par groupe, combien de combats), au lieu de
// juste le nom de la zone.

import type { Monster, MonsterGrade } from '@/db/schema'
import { computeCombatXp } from '@/features/character/xpFormula'
import { levelFromXp, xpForLevel } from '@/features/character/xpTable'

export interface FarmStats {
  /** Nombre moyen de mobs par groupe pour XP optimale (= groupLevel ≈ playerLevel,
   *  coefDiffLvl = 1, pas de pénalité). */
  optimalMobsPerFight: number
  /** Niveau moyen des mobs farmables de la zone (au butin max — B5/B8). */
  avgMonsterLevel: number
  /** XP estimée par combat à la taille optimale, pour playerLevel + sasa donnés. */
  xpPerFight: number
  /** Si `targetLevel` fourni : nombre de combats pour atteindre ce niveau,
   *  avec propagation de level-up entre combats (XP/combat se réduit au fil
   *  du surniveau). undefined si targetLevel <= playerLevel ou infaisable. */
  fightsToTarget?: number
}

export interface FarmStatsInput {
  monsters: Monster[]
  /** Niveau du perso au début du farm. */
  playerLevel: number
  /** XP totale cumulée au début du farm (= xpForLevel(playerLevel) si pas de
   *  contexte plus précis). Sert au calcul "fights to target" qui compte les
   *  combats restants à partir de la position exacte du joueur dans le palier. */
  startTotalXp?: number
  /** Sagesse totale appliquée à l'XP. Default 100. */
  wisdom?: number
  /** Bonus Almanax / zone hebdo / abo (%). Default 0. */
  mapRewardRate?: number
  /** Si fourni : on calcule aussi `fightsToTarget`. */
  targetLevel?: number
}

/** Renvoie le grade le plus haut d'un monstre (= butin max, généralement B5/B8). */
function topGrade(m: Monster): MonsterGrade | undefined {
  const grades = m.grades
  if (!grades || grades.length === 0) return undefined
  return grades[grades.length - 1]
}

/**
 * Calcule les stats de farm pour une zone donnée. Fait une moyenne sur tous
 * les mobs farmables (déjà filtrés en amont via `useIsMonsterFarmable`).
 */
export function computeFarmStats(input: FarmStatsInput): FarmStats | null {
  const {
    monsters,
    playerLevel,
    wisdom = 100,
    mapRewardRate = 0,
    startTotalXp,
    targetLevel,
  } = input

  if (!monsters || monsters.length === 0) return null
  if (playerLevel <= 0) return null

  // Stats moyennes : on prend le butin max (grade le plus haut) pour chaque
  // monstre, ce qui correspond au farm "réel" en speedrun.
  let totalLvl = 0
  let totalGradeXp = 0
  let count = 0
  for (const m of monsters) {
    const g = topGrade(m)
    if (!g || g.level <= 0) continue
    totalLvl += g.level
    totalGradeXp += g.gradeXp ?? 0
    count++
  }
  if (count === 0) return null
  const avgLvl = totalLvl / count
  const avgGradeXp = totalGradeXp / count

  // Taille de groupe optimale.
  //
  // Intuition : un combat de N monstres prend ~ le même temps qu'un combat
  // de 1 (le temps domine côté tours/IA, pas le nombre de cibles). Donc on
  // veut maximiser l'XP par COMBAT, pas l'XP par monstre.
  //
  // Math : pour N mobs, groupLevel = N × avgLvl, xpPerFight = N × xpBase × coefDiffLvl.
  //   - Si groupLevel ≤ playerLevel + 10 (zone sans pénalité) : coef = 1 → xp linéaire en N
  //   - Si groupLevel > playerLevel + 10 (sous-niveau) : coef = (player+10)/groupLevel
  //     → xp = N × xpBase × (player+10)/(N × avgLvl) = xpBase × (player+10)/avgLvl
  //     = CONSTANT en N
  //
  // Le maximum d'XP/combat est atteint au plus petit N qui sort tout juste de
  // la zone sans pénalité, soit N = ceil((player+10) / avgLvl). À cap pratique
  // de 8 mobs/groupe (= max raisonnable in-game).
  //
  // Exemple lvl 50 vs mobs lvl 50 :
  //   N=1 : groupLvl=50, coef=1, xp=xpBase
  //   N=2 : groupLvl=100, coef=0.6, xp=1.2×xpBase  ← +20% pour à peine + de temps
  //   N=3 : groupLvl=150, coef=0.4, xp=1.2×xpBase  (plafond constant)
  //   → optimal = 2 (= ceil(60/50))
  const optimalMobsPerFight = Math.max(
    1,
    Math.min(8, Math.ceil((playerLevel + 10) / Math.max(1, avgLvl))),
  )

  /** XP par combat à un niveau de joueur donné (level-up propagation). */
  const xpAtLevel = (lvl: number): number => {
    const xpBase = avgGradeXp * optimalMobsPerFight
    const groupLevel = avgLvl * optimalMobsPerFight
    return computeCombatXp({
      xpBase,
      groupLevel,
      maxMonsterLevel: avgLvl,
      playerLevel: lvl,
      wisdom,
      mapRewardRate,
    })
  }

  const xpPerFight = xpAtLevel(playerLevel)

  // Nombre de combats jusqu'à la cible — avec propagation de level-up.
  let fightsToTarget: number | undefined
  if (targetLevel != null && targetLevel > playerLevel) {
    const targetXp = xpForLevel(targetLevel)
    let totalXp = startTotalXp ?? xpForLevel(playerLevel)
    let fights = 0
    let safety = 0
    while (totalXp < targetXp && safety < 100_000) {
      const lvl = levelFromXp(totalXp)
      const perFight = xpAtLevel(lvl)
      if (perFight <= 0) break // infaisable (mobs trop faibles vs cible)
      fights++
      totalXp += perFight
      safety++
    }
    fightsToTarget = totalXp >= targetXp ? fights : undefined
  }

  return {
    optimalMobsPerFight,
    avgMonsterLevel: Math.round(avgLvl),
    xpPerFight,
    fightsToTarget,
  }
}
