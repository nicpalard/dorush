// Calcul du score "dégâts par PA" d'un sort pour un stuff donné.
//
// Formule simplifiée (dégâts nus, avant résistances cible) :
//   dmg = ((min + max) / 2) × (1 + carac / 100) + dmgElement + dmgAll
//   expected = (1 - critP) × dmgNormal + critP × dmgCrit
//   perAp = expected / apCost
//
// Ignore pour v1 :
//   - % dommages / puissance (charId 123, 138) — à ajouter plus tard
//   - Dommages armes
//   - Pondération AOE (on compte un target)
//   - Résistances cible (inconnues)

import type { SpellLevel, Stuff } from '@/db/schema'
import {
  basePaAtLevel,
  effectiveElementDmg,
  itemBonusFor,
  statTotal,
  type StuffItemsBonus,
} from '@/features/stuffs/stats'
import { parseSpellLevel, type Element, type ParsedEffect } from './parseEffects'

/** CharId PA (1) — déclaré ici pour éviter l'import circulaire. */
const CHAR_PA = 1

/** ID carac flat +Dmg par élément (charaId 88-92). */
const ELEMENT_FLAT_CHAR: Record<Element, number> = {
  earth:   88,
  fire:    89,
  water:   90,
  air:     91,
  neutral: 92,
}

/** Clé de carac primaire qui scale un élément. */
const ELEMENT_CARAC_KEY: Record<
  Element,
  'intelligence' | 'strength' | 'chance' | 'agility'
> = {
  fire:    'intelligence',
  water:   'chance',
  earth:   'strength',
  air:     'agility',
  neutral: 'strength',
}

export interface DamageContext {
  /** Caracs primaires totales du stuff (base + parcho + items). */
  carac: Record<Element, number>
  /** Dommages élémentaires flat effectifs (spécifique + +Dommages global). */
  flatElem: Record<Element, number>
  /** PA totaux disponibles par tour (BASE_PA + bonus items + altération +PA). */
  paPool: number
}

export function buildDamageContext(
  stuff: Stuff,
  itemsBonus: StuffItemsBonus,
): DamageContext {
  const alterationOn = stuff.alterationEnabled !== false
  const paPool = basePaAtLevel(stuff.targetLevel) + itemBonusFor(itemsBonus, CHAR_PA) + (alterationOn ? 1 : 0)
  const carac: Record<Element, number> = {
    fire:    statTotal(stuff.base, stuff.parcho, itemsBonus, ELEMENT_CARAC_KEY.fire),
    water:   statTotal(stuff.base, stuff.parcho, itemsBonus, ELEMENT_CARAC_KEY.water),
    earth:   statTotal(stuff.base, stuff.parcho, itemsBonus, ELEMENT_CARAC_KEY.earth),
    air:     statTotal(stuff.base, stuff.parcho, itemsBonus, ELEMENT_CARAC_KEY.air),
    neutral: statTotal(stuff.base, stuff.parcho, itemsBonus, ELEMENT_CARAC_KEY.neutral),
  }
  const flatElem: Record<Element, number> = {
    fire:    effectiveElementDmg(itemsBonus, ELEMENT_FLAT_CHAR.fire),
    water:   effectiveElementDmg(itemsBonus, ELEMENT_FLAT_CHAR.water),
    earth:   effectiveElementDmg(itemsBonus, ELEMENT_FLAT_CHAR.earth),
    air:     effectiveElementDmg(itemsBonus, ELEMENT_FLAT_CHAR.air),
    neutral: effectiveElementDmg(itemsBonus, ELEMENT_FLAT_CHAR.neutral),
  }
  return { carac, flatElem, paPool }
}

/** Dégât moyen infligé par un effet "damage" ou "lifesteal" avec un contexte. */
/**
 * Range de dégâts d'un effet : convention DofusDB diceNum=min, diceSide=max.
 * Si diceSide=0 → mono-valeur (= diceNum). Évite la moyenne erronée
 * `(diceNum + 0) / 2 = diceNum/2` qu'on aurait sans cette normalisation.
 */
function damageRange(
  effect: ParsedEffect & { kind: 'damage' | 'lifesteal' },
): { min: number; max: number } {
  const min = effect.diceNum
  const max = effect.diceSide > 0 ? effect.diceSide : effect.diceNum
  return { min, max }
}

function effectAvgDamage(effect: ParsedEffect, ctx: DamageContext): number {
  if (effect.kind !== 'damage' && effect.kind !== 'lifesteal') return 0
  const { min, max } = damageRange(effect)
  const base = (min + max) / 2
  const carac = ctx.carac[effect.element]
  const flat = ctx.flatElem[effect.element]
  return base * (1 + carac / 100) + flat
}

function sumAvgDamage(effects: ParsedEffect[], ctx: DamageContext): number {
  let total = 0
  for (const e of effects) total += effectAvgDamage(e, ctx)
  return total
}

/** Contribution détaillée d'un effet de dégâts — exposée pour debug/UI. */
export interface DamageEffectBreakdown {
  element: Element
  min: number
  max: number
  baseAvg: number
  carac: number
  flat: number
  /** Dégât moyen non-crit pour cet effet individuel. */
  avgNormal: number
  /** Dégât moyen crit pour cet effet (0 s'il n'y a pas de version crit). */
  avgCrit: number
  isCrit: boolean
}

export interface SpellDamageScore {
  spellLevelId: number
  spellId: number
  grade: number
  apCost: number
  critProb: number
  maxCastPerTurn: number
  /** Nombre max de casts sur une même cible — plafond effectif en monocible. */
  maxCastPerTarget: number
  minRange: number
  range: number
  avgNoCrit: number
  avgCrit: number
  /** Détail par effet (utilisé pour afficher le breakdown en UI debug). */
  breakdown: DamageEffectBreakdown[]
  /** Espérance pondérée par la proba de CC, pour UN cast. */
  expected: number
  /** Espérance par PA dépensé sur un cast (utile pour trier à granularité fine). */
  perAp: number
  /** Nombre effectif de casts par tour avec le PA pool du stuff, bridé par
   *  `maxCastPerTurn` (interprété ∞ si 0/absent). */
  castsPerTurn: number
  /** Dégâts attendus par tour = castsPerTurn × expected. Métrique principale. */
  perTurn: number
  dominantElement: Element | null
  /** Dégâts dégressifs en AOE ? (info pour l'UI, pas utilisé dans le score) */
  isAoe: boolean
}

export function scoreSpellLevel(
  level: SpellLevel,
  ctx: DamageContext,
): SpellDamageScore | null {
  const apCost = level.apCost ?? 0
  if (apCost <= 0) return null

  const parsed = parseSpellLevel(level)
  if (!parsed.hasDamage) return null

  // Build détail + totaux en un seul pass par liste. Les effets non-damage
  // sont ignorés dans le breakdown comme dans les totaux.
  const breakdown: DamageEffectBreakdown[] = []
  let avgNoCrit = 0
  for (const e of parsed.normal) {
    if (e.kind !== 'damage' && e.kind !== 'lifesteal') continue
    const { min, max } = damageRange(e)
    const baseAvg = (min + max) / 2
    const carac = ctx.carac[e.element]
    const flat = ctx.flatElem[e.element]
    const avgNormal = baseAvg * (1 + carac / 100) + flat
    avgNoCrit += avgNormal
    breakdown.push({
      element: e.element,
      min,
      max,
      baseAvg,
      carac,
      flat,
      avgNormal,
      avgCrit: 0,
      isCrit: false,
    })
  }
  let avgCritRaw = 0
  for (const e of parsed.critical) {
    if (e.kind !== 'damage' && e.kind !== 'lifesteal') continue
    const { min, max } = damageRange(e)
    const baseAvg = (min + max) / 2
    const carac = ctx.carac[e.element]
    const flat = ctx.flatElem[e.element]
    const avgCritVal = baseAvg * (1 + carac / 100) + flat
    avgCritRaw += avgCritVal
    breakdown.push({
      element: e.element,
      min,
      max,
      baseAvg,
      carac,
      flat,
      avgNormal: 0,
      avgCrit: avgCritVal,
      isCrit: true,
    })
  }
  const avgCrit = avgCritRaw > 0 ? avgCritRaw : avgNoCrit
  void sumAvgDamage // conservé pour compat, plus utilisé dans ce scope

  const critProb = Math.min(100, Math.max(0, level.criticalHitProbability ?? 0)) / 100
  const expected = (1 - critProb) * avgNoCrit + critProb * avgCrit

  // Casts réalistes par tour pour un scénario MONOCIBLE.
  //   - `maxCastPerTurn`  = plafond global par tour (toutes cibles confondues)
  //   - `maxCastPerTarget` = plafond par cible — en monocible on n'a qu'une
  //     cible donc c'est LE plafond effectif s'il est plus bas.
  //   - PA pool = plafond physique lié au coût du sort.
  // 0 = "pas de limite" côté Dofus → on traduit en ∞.
  const asLimit = (n: number | undefined) =>
    n != null && n > 0 ? n : Number.POSITIVE_INFINITY
  const perTurnLimit = asLimit(level.maxCastPerTurn)
  const perTargetLimit = asLimit(level.maxCastPerTarget)
  const paCap = apCost > 0 ? Math.floor(ctx.paPool / apCost) : 0
  const castsPerTurn = Math.max(
    0,
    Math.min(perTurnLimit, perTargetLimit, paCap),
  )
  const perTurn = castsPerTurn * expected

  // Élément dominant par somme de dégâts (normal uniquement pour l'UI)
  const byElement: Record<Element, number> = {
    fire: 0, water: 0, earth: 0, air: 0, neutral: 0,
  }
  for (const e of parsed.normal) {
    if (e.kind === 'damage' || e.kind === 'lifesteal') {
      byElement[e.element] += effectAvgDamage(e, ctx)
    }
  }
  let dominant: Element | null = null
  let dominantVal = 0
  for (const el of Object.keys(byElement) as Element[]) {
    if (byElement[el] > dominantVal) {
      dominantVal = byElement[el]
      dominant = el
    }
  }

  const isAoe = parsed.normal.some(
    (e) =>
      (e.kind === 'damage' || e.kind === 'lifesteal') && e.aoe.shape !== 'P',
  )

  return {
    spellLevelId: level.id,
    spellId: level.spellId ?? 0,
    grade: level.grade ?? 0,
    apCost,
    critProb: critProb * 100,
    maxCastPerTurn: level.maxCastPerTurn ?? 0,
    maxCastPerTarget: level.maxCastPerTarget ?? 0,
    minRange: level.minRange ?? 0,
    range: level.range ?? 0,
    avgNoCrit,
    avgCrit,
    breakdown,
    expected,
    perAp: expected / apCost,
    castsPerTurn,
    perTurn,
    dominantElement: dominant,
    isAoe,
  }
}

/**
 * Combo greedy : dégâts réalistes par tour en enchaînant les sorts jusqu'à
 * épuisement du PA pool, en respectant `maxCastPerTurn` pour chaque sort.
 *
 * Heuristique :
 *   1. On trie les sorts par `expected / apCost` desc (valeur marginale par PA)
 *   2. Pour chaque sort, on cast autant que possible dans la limite de
 *      `maxCastPerTurn` et du PA restant
 *   3. On s'arrête quand plus aucun sort ne tient dans le PA restant
 *
 * Retourne le total espéré + le breakdown par sort.
 */
export interface ComboTurnResult {
  totalDamage: number
  breakdown: Array<{ score: SpellDamageScore; casts: number; damage: number }>
  /** Score du sort "lead" (celui avec le plus grand apport de dégâts). */
  lead: SpellDamageScore | null
  paUsed: number
  paPool: number
}

export function comboDamagePerTurn(
  scores: SpellDamageScore[],
  ctx: DamageContext,
): ComboTurnResult {
  const sorted = [...scores].sort((a, b) => b.perAp - a.perAp)
  let paLeft = ctx.paPool
  let total = 0
  const breakdown: ComboTurnResult['breakdown'] = []

  const asLimit = (n: number) => (n > 0 ? n : Number.POSITIVE_INFINITY)
  for (const sc of sorted) {
    if (paLeft < sc.apCost) continue
    // Monocible : le plafond effectif = min(perTurn, perTarget, PA fit).
    const fit = Math.floor(paLeft / sc.apCost)
    const casts = Math.max(
      0,
      Math.min(asLimit(sc.maxCastPerTurn), asLimit(sc.maxCastPerTarget), fit),
    )
    if (casts <= 0) continue
    const dmg = casts * sc.expected
    total += dmg
    paLeft -= casts * sc.apCost
    breakdown.push({ score: sc, casts, damage: dmg })
  }

  // Le "lead" = sort avec le plus de dégâts contribués au combo.
  const lead =
    breakdown.length > 0
      ? breakdown.reduce((a, b) => (b.damage > a.damage ? b : a)).score
      : null

  return {
    totalDamage: total,
    breakdown,
    lead,
    paUsed: ctx.paPool - paLeft,
    paPool: ctx.paPool,
  }
}
