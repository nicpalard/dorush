// XP théorique d'un donjon par butin (taille de groupe B4..B8).
//
// Modèle :
//   - Chaque salle contient `3 + grade` monstres (grade 1..5 → B4..B8)
//   - N salles au total → N − 1 salles "trash" + 1 salle boss
//   - XP brute = (N×(3+grade) − 1) × avg(gradeXp des trash) + boss.gradeXp
//
// On expose deux calculs :
//   - `computeDungeonXpByGrade` : XP brute (somme des gradeXp tels quels).
//   - `computeDungeonEffectiveXpByGrade` : XP réellement reçue par le joueur,
//     en appliquant la formule officielle de combat (Giny / FormulasHandler.as)
//     fight-par-fight (trash room × N−1 + boss room × 1) — prend en compte le
//     niveau du joueur, sa sagesse, et un éventuel bonus zone.
//
// `gradeXpFor` / `gradeLevelFor` retombent sur le dernier grade disponible
// pour les monstres qui n'ont pas les 5 grades (certains miniboss / variantes).

import type { Dungeon, Monster, MonsterGrade } from '@/db/schema'
import { computeCombatXp } from '@/features/character/xpFormula'
import { levelFromXp, xpForLevel } from '@/features/character/xpTable'

export interface DungeonXp {
  grade: number         // 1..5 (index DofusDB)
  mobs: number          // 4..8 (taille groupe = 3+grade, alias "butin" Bn)
  trashCount: number
  trashXp: number
  bossXp: number
  totalXp: number
}

export function gradeXpFor(m: Monster, grade: number): number | undefined {
  return resolveGradeField(m, grade, (g) => g.gradeXp)
}

export function gradeLevelFor(m: Monster, grade: number): number | undefined {
  return resolveGradeField(m, grade, (g) => g.level)
}

function resolveGradeField(
  m: Monster,
  grade: number,
  pick: (g: MonsterGrade) => number | undefined,
): number | undefined {
  const grades = m.grades ?? []
  const exact = grades.find((g) => g.grade === grade)
  const v = exact != null ? pick(exact) : undefined
  if (v != null) return v
  const last = grades[grades.length - 1]
  return last ? pick(last) : undefined
}

export function computeDungeonXpByGrade(
  dungeon: Dungeon,
  boss: Monster | undefined,
  monsterMap: Map<number, Monster>,
): DungeonXp[] {
  const N = dungeon.mapIds?.length ?? 0
  if (N === 0) return []
  const monsterIds = dungeon.monsterIds ?? []
  const trashMonsters: Monster[] = []
  for (const id of monsterIds) {
    if (id === boss?.id) continue
    const m = monsterMap.get(id)
    if (m) trashMonsters.push(m)
  }
  if (trashMonsters.length === 0 && !boss) return []

  const out: DungeonXp[] = []
  for (let grade = 1; grade <= 5; grade++) {
    const mobs = 3 + grade
    const trashCount = N * mobs - 1
    const trashGradeXps = trashMonsters
      .map((m) => gradeXpFor(m, grade))
      .filter((x): x is number => x != null && x > 0)
    if (trashGradeXps.length === 0) continue
    const avgTrashXp = trashGradeXps.reduce((a, b) => a + b, 0) / trashGradeXps.length
    const bossXp = boss ? gradeXpFor(boss, grade) ?? 0 : 0
    const trashXp = Math.round(avgTrashXp * trashCount)
    out.push({ grade, mobs, trashCount, trashXp, bossXp, totalXp: trashXp + bossXp })
  }
  return out
}

export interface DungeonEffectiveXp {
  grade: number
  mobs: number
  /** XP de la 1ère salle trash (référence — les suivantes peuvent rapporter
   *  plus si le perso a level up entre temps). */
  trashRoomXp: number
  /** XP de la salle du boss (mobs-1 trash + boss), à son niveau de fin. */
  bossRoomXp: number
  /** Total cumulé sur tout le donjon (avec propagation de level entre salles). */
  totalXp: number
  /** Niveau du perso à l'entrée du donjon. */
  startingLevel: number
  /** Niveau du perso à la sortie (= startingLevel si pas de level up). */
  endingLevel: number
}

export interface EffectiveXpContext {
  /** Niveau du perso à l'entrée du donjon. */
  playerLevel: number
  /**
   * XP cumulée totale du perso à l'entrée. Optionnel : si absent, on
   * suppose le perso fraîchement passé au niveau (`xpForLevel(playerLevel)`).
   * Sert à propager précisément les level-ups entre salles.
   */
  playerTotalXp?: number
  wisdom?: number
  /** Bonus % appliqué globalement (Almanax, abo, zone hebdo). Ex: 5 = +5 %. */
  mapRewardRate?: number
}

/**
 * Variante de `computeDungeonXpByGrade` qui applique la formule officielle
 * Dofus (`computeCombatXp`) à chaque salle, puis somme. Le niveau du perso
 * est PROPAGÉ d'une salle à l'autre : si le joueur passe lvl 4 à la salle 1,
 * la salle 2 est calculée à lvl 4 (donc plus d'XP) — fidèle au comportement
 * réel en jeu.
 */
export function computeDungeonEffectiveXpByGrade(
  dungeon: Dungeon,
  boss: Monster | undefined,
  monsterMap: Map<number, Monster>,
  ctx: EffectiveXpContext,
): DungeonEffectiveXp[] {
  const N = dungeon.mapIds?.length ?? 0
  if (N === 0 || ctx.playerLevel <= 0) return []

  const trashMonsters: Monster[] = []
  for (const id of dungeon.monsterIds ?? []) {
    if (id === boss?.id) continue
    const m = monsterMap.get(id)
    if (m) trashMonsters.push(m)
  }
  if (trashMonsters.length === 0 && !boss) return []

  const startingTotalXp = ctx.playerTotalXp ?? xpForLevel(ctx.playerLevel)
  const startingLevel = levelFromXp(startingTotalXp)

  const out: DungeonEffectiveXp[] = []
  for (let grade = 1; grade <= 5; grade++) {
    const mobs = 3 + grade

    // Stats moyennes du trash à ce grade.
    const trashXps = trashMonsters
      .map((m) => gradeXpFor(m, grade))
      .filter((x): x is number => x != null && x > 0)
    const trashLvls = trashMonsters
      .map((m) => gradeLevelFor(m, grade))
      .filter((x): x is number => x != null && x > 0)
    if (trashXps.length === 0 || trashLvls.length === 0) continue
    const avgTrashXp = trashXps.reduce((a, b) => a + b, 0) / trashXps.length
    const avgTrashLvl = trashLvls.reduce((a, b) => a + b, 0) / trashLvls.length
    const maxTrashLvl = Math.max(...trashLvls)

    const trashRoomInputs = {
      xpBase: avgTrashXp * mobs,
      groupLevel: avgTrashLvl * mobs,
      maxMonsterLevel: maxTrashLvl,
      wisdom: ctx.wisdom,
      mapRewardRate: ctx.mapRewardRate,
    }

    // Walk N-1 salles de trash en propageant le niveau après chacune.
    let runningTotalXp = startingTotalXp
    let runningLevel = startingLevel
    let firstTrashRoomXp = 0
    let totalXp = 0
    for (let i = 0; i < N - 1; i++) {
      const xp = computeCombatXp({ ...trashRoomInputs, playerLevel: runningLevel })
      if (i === 0) firstTrashRoomXp = xp
      totalXp += xp
      runningTotalXp += xp
      runningLevel = levelFromXp(runningTotalXp)
    }

    // Salle du boss : (mobs - 1) trash + boss, au niveau atteint après les trash.
    const bossXp = boss ? gradeXpFor(boss, grade) ?? 0 : 0
    const bossLvl = boss ? gradeLevelFor(boss, grade) ?? 0 : 0
    const bossRoomXpBase = avgTrashXp * (mobs - 1) + bossXp
    const bossRoomGroupLvl = avgTrashLvl * (mobs - 1) + bossLvl
    const bossRoomMaxLvl = Math.max(maxTrashLvl, bossLvl)
    const bossRoomXp = computeCombatXp({
      xpBase: bossRoomXpBase,
      groupLevel: bossRoomGroupLvl,
      maxMonsterLevel: bossRoomMaxLvl,
      playerLevel: runningLevel,
      wisdom: ctx.wisdom,
      mapRewardRate: ctx.mapRewardRate,
    })
    totalXp += bossRoomXp
    runningTotalXp += bossRoomXp

    // En B4 (grade 1) un donjon à 1 salle est juste la salle boss.
    if (N === 1) {
      firstTrashRoomXp = 0
    }

    out.push({
      grade,
      mobs,
      trashRoomXp: firstTrashRoomXp,
      bossRoomXp,
      totalXp,
      startingLevel,
      endingLevel: levelFromXp(runningTotalXp),
    })
  }
  return out
}
