// Estimation du niveau personnage au fil d'une route.
//
// Pour chaque action dans l'ordre de la timeline, on somme l'XP qu'elle
// rapporte (succès terminés + kills du donjon à B8) puis on reconstitue le
// niveau atteint via la table DofusTool.
//
// Hypothèses :
//   - XP donjon calculée au butin le plus haut (B8 / grade 5). Les routes
//     speedrun visent généralement le grade max pour maximiser l'XP.
//   - L'XP des succès dépend du niveau du perso au moment où on termine
//     l'action → on utilise l'estimation courante (rolling level).
//   - `reach-level` fixe directement le niveau (cap inférieur : ne redescend
//     pas si déjà plus haut côté XP).

import type {
  Achievement,
  AchievementReward,
  Dungeon,
  Monster,
  RushRoute,
  Step,
  StepAction,
} from '@/db/schema'
import { computeXpReward } from '@/features/achievements/rewardFormulas'
import { ACHIEVEMENT_REFERENCE_LEVEL } from '@/features/character/settings'
import { levelFromXp, xpForLevel } from '@/features/character/xpTable'
import { computeDungeonEffectiveXpByGrade } from '@/features/dungeons/xp'

export interface XpSource {
  /** Libellé court (ex: "Donjon Kardorim", "Arène Souricière du Kanniboul"). */
  label: string
  xp: number
}

export interface ActionLevelEstimate {
  actionId: string
  /** XP gagnée pendant cette action (somme des sources). */
  xpGained: number
  /** XP cumulée AVANT que cette action ne s'applique. */
  entryTotalXp: number
  /** Niveau du perso AVANT que cette action ne s'applique. */
  entryLevel: number
  /** XP cumulée APRÈS application. */
  totalXp: number
  /** Niveau du perso APRÈS application. */
  level: number
  /** Décomposition de l'XP gagnée. Vide pour `reach-level` (saut de palier). */
  sources: XpSource[]
}

export interface StepXpSummary {
  stepId: string
  /** XP cumulée du perso à l'entrée du step. */
  startTotalXp: number
  /** XP cumulée à la sortie. */
  endTotalXp: number
  startLevel: number
  endLevel: number
  /** Total XP gagnée pendant le step (somme des actions). */
  xpGained: number
  /** Détail par source : donjon, succès. Ordre = ordre des actions du step. */
  sources: { actionId: string; label: string; xp: number }[]
}

export interface RouteXpResult {
  byAction: Map<string, ActionLevelEstimate>
  byStep: Map<string, StepXpSummary>
  /** Sagesse en vigueur AU DÉBUT de chaque action — propagée d'un step à
   *  l'autre, mise à jour à chaque `equip-stuff`. Permet aux composants UI
   *  (ex: FarmAreaContent) de calculer leur XP avec la wisdom contextuelle
   *  sans dupliquer le walker. */
  wisdomByActionId: Map<string, number>
}

export interface RouteXpContext {
  route: RushRoute
  steps: Step[]
  dungeonsById: Map<number, Dungeon>
  monsterMapById: Map<number, Monster>
  achievementsById: Map<number, Achievement>
  rewardsByAchievementId: Map<number, AchievementReward[]>
  /** Sagesse pré-calculée par stuffId (base+parcho+items+panoplies). Le
   *  walker l'applique à chaque `equip-stuff`, en partant de 100 par défaut. */
  wisdomByStuffId?: Map<string, number>
  /** Bonus XP global % (Almanax + zone hebdo + abo). */
  xpBonus?: number
}

/** Sagesse appliquée tant qu'aucun `equip-stuff` n'a encore été rencontré
 *  dans la route. Permet d'avoir des estimations cohérentes même sur les
 *  premières actions sans avoir à hardcoder un stuff de départ. */
export const DEFAULT_WISDOM = 100

/**
 * Décomposition de l'XP gagnée pour une action donnée :
 *   - 1 entrée pour les kills du donjon (libellée du nom du donjon)
 *   - 1 entrée par succès qui rapporte de l'XP, libellée du nom du succès
 *
 * Calculée pour le niveau perso `playerLevel` à l'entrée. Pour les kills
 * donjon, la propagation de level entre salles est gérée par
 * `computeDungeonEffectiveXpByGrade` qui prend la totalité d'XP cumulée.
 */
export function computeActionXpSources(
  action: StepAction,
  playerLevel: number,
  ctx: RouteXpContext,
  playerTotalXp?: number,
  wisdom: number = DEFAULT_WISDOM,
): XpSource[] {
  if (action.kind !== 'dungeon-achievements') return []

  const out: XpSource[] = []
  const dungeon = ctx.dungeonsById.get(action.dungeonId)
  if (!dungeon) return out

  // XP kills donjon au grade max (B8), via formule combat officielle —
  // propage les level-ups entre salles à partir de l'XP cumulée précise.
  const boss = (dungeon.monsterIds ?? [])
    .map((id) => ctx.monsterMapById.get(id))
    .find((m) => m?.isBoss) ?? undefined
  const xpByGrade = computeDungeonEffectiveXpByGrade(
    dungeon,
    boss,
    ctx.monsterMapById,
    {
      playerLevel,
      playerTotalXp,
      wisdom,
      mapRewardRate: ctx.xpBonus,
    },
  )
  const dungeonXp = xpByGrade.length > 0 ? xpByGrade[xpByGrade.length - 1].totalXp : 0
  if (dungeonXp > 0) {
    out.push({ label: dungeon.name ?? `Donjon #${action.dungeonId}`, xp: dungeonXp })
  }

  // XP succès : toujours calculée à lvl 200 (référence max). On ignore le
  // niveau rolling perso pour les succès — c'est l'XP "potentiel" qu'ils
  // donnent, indépendamment du moment où on les coche dans la route.
  for (const aid of action.achievementIds) {
    const a = ctx.achievementsById.get(aid)
    if (!a) continue
    let aXp = 0
    for (const r of ctx.rewardsByAchievementId.get(aid) ?? []) {
      if ((r.experienceRatio ?? 0) > 0) {
        aXp += computeXpReward(
          ACHIEVEMENT_REFERENCE_LEVEL,
          a.level ?? 1,
          r.experienceRatio ?? 0,
        )
      }
    }
    if (aXp > 0) {
      out.push({ label: a.name ?? `Succès #${aid}`, xp: aXp })
    }
  }
  return out
}

/** Pour une action donnée, XP gagnée au passage (0 si aucune). */
export function estimateActionXp(
  action: StepAction,
  playerLevel: number,
  ctx: RouteXpContext,
): number {
  return computeActionXpSources(action, playerLevel, ctx).reduce((s, x) => s + x.xp, 0)
}

/** Walk de toute la route dans l'ordre — renvoie deux maps :
 *  - byAction : niveau estimé après chaque action XP-rapportante
 *  - byStep   : résumé XP par step (XP cumulée entrée/sortie + sources)
 */
export function estimateRouteLevels(ctx: RouteXpContext): RouteXpResult {
  const byAction = new Map<string, ActionLevelEstimate>()
  const byStep = new Map<string, StepXpSummary>()
  const wisdomByActionId = new Map<string, number>()
  const startLevel = ctx.route.targetLevelStart ?? 1
  let totalXp = xpForLevel(startLevel)
  // Sagesse "courante" : démarre à 100 (default), passe à la valeur du
  // dernier `equip-stuff` rencontré dans le walk.
  let currentWisdom = DEFAULT_WISDOM

  // Steps triés par `order` pour refléter l'ordre réel de la route.
  const orderedSteps = [...ctx.steps].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

  for (const step of orderedSteps) {
    // `estimatedLevelStart` de l'étape = cap inférieur si plus haut que le
    // rolling (le joueur a forcément atteint ce niveau avant de commencer
    // cette étape, via farm non-tracké par ex).
    if (step.estimatedLevelStart != null) {
      const stepStartXp = xpForLevel(step.estimatedLevelStart)
      if (stepStartXp > totalXp) totalXp = stepStartXp
    }
    const stepStartTotalXp = totalXp
    const stepSources: StepXpSummary['sources'] = []

    for (const action of step.actions) {
      const entryTotalXp = totalXp
      const entryLevel = levelFromXp(entryTotalXp)

      // Sagesse AU DÉBUT de cette action (avant qu'un éventuel equip-stuff
      // sur cette même action ne la modifie pour les suivantes).
      wisdomByActionId.set(action.id, currentWisdom)

      // Met à jour la sagesse courante AVANT de calculer l'XP de cette action,
      // pour que `equip-stuff` au sein du même step affecte les actions XP qui
      // suivent. Si le stuffId n'a pas de wisdom calculée, on garde la précédente.
      if (action.kind === 'equip-stuff') {
        const w = ctx.wisdomByStuffId?.get(action.stuffId)
        if (w != null) currentWisdom = w
      }

      if (action.kind === 'reach-level') {
        // Fixer le niveau cible (sans redescendre sous le niveau actuel).
        const targetXp = xpForLevel(action.level)
        if (targetXp > totalXp) totalXp = targetXp
        byAction.set(action.id, {
          actionId: action.id,
          xpGained: 0,
          entryTotalXp,
          entryLevel,
          totalXp,
          level: levelFromXp(totalXp),
          sources: [],
        })
        continue
      }

      // `farm-area` avec un niveau cible : on assume que le farm est conduit
      // jusqu'à atteindre ce niveau (cap inférieur, équivalent reach-level).
      // Pas de breakdown source : la zone n'a pas de monstres "ciblés".
      if (action.kind === 'farm-area' && action.targetLevel != null) {
        const targetXp = xpForLevel(action.targetLevel)
        if (targetXp > totalXp) {
          totalXp = targetXp
          byAction.set(action.id, {
            actionId: action.id,
            xpGained: targetXp - entryTotalXp,
            entryTotalXp,
            entryLevel,
            totalXp,
            level: levelFromXp(totalXp),
            sources: [],
          })
        }
        continue
      }

      const sources = computeActionXpSources(action, entryLevel, ctx, entryTotalXp, currentWisdom)
      const xpGained = sources.reduce((s, x) => s + x.xp, 0)
      if (xpGained <= 0) {
        // Pas d'XP : on ne publie pas d'estimation (évite de polluer l'UI
        // avec des entrées vides sur les `change-breed`, `equip-stuff`…).
        continue
      }
      totalXp += xpGained
      byAction.set(action.id, {
        actionId: action.id,
        xpGained,
        entryTotalXp,
        entryLevel,
        totalXp,
        level: levelFromXp(totalXp),
        sources,
      })

      // Pour le résumé de step : un libellé global de l'action (le donjon).
      let label = 'Action'
      if (action.kind === 'dungeon-achievements') {
        const d = ctx.dungeonsById.get(action.dungeonId)
        label = d?.name ?? `Donjon #${action.dungeonId}`
      }
      stepSources.push({ actionId: action.id, label, xp: xpGained })
    }
    // Si l'étape fixe explicitement `estimatedLevelEnd`, on le prend comme
    // borne inférieure aussi (toujours sans redescendre).
    if (step.estimatedLevelEnd != null) {
      const stepEndXp = xpForLevel(step.estimatedLevelEnd)
      if (stepEndXp > totalXp) totalXp = stepEndXp
    }

    byStep.set(step.id, {
      stepId: step.id,
      startTotalXp: stepStartTotalXp,
      endTotalXp: totalXp,
      startLevel: levelFromXp(stepStartTotalXp),
      endLevel: levelFromXp(totalXp),
      xpGained: totalXp - stepStartTotalXp,
      sources: stepSources,
    })
  }
  return { byAction, byStep, wisdomByActionId }
}
