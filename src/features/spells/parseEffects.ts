// Parse les effets bruts d'un SpellLevel Dofus en structure normalisée.
//
// Un SpellLevel a deux listes `effects[]` (normal) et `criticalEffect[]` (en
// CC). Chaque entrée contient beaucoup de champs obscurs ; seuls certains
// nous intéressent :
//   - effectId        : type d'effet (96=dmg eau, 99=dmg feu, 81=soin…)
//   - diceNum/diceSide : pour dmg = min/max ; pour "Repousse de N" = (N, 0)
//   - targetMask      : 'A' ennemi, 'a' allié, 'C' caster, 'a,A' allié+ennemi
//   - zoneDescr       : shape (ASCII code) + param1/2 = dimensions
//   - visibleInTooltip : si false → marker système, on ignore
//   - criticalHitProbability sur le SpellLevel (pas sur l'effet)

import type { SpellLevel } from '@/db/schema'

export type Element = 'fire' | 'water' | 'earth' | 'air' | 'neutral'
export type Target = 'enemy' | 'ally' | 'caster' | 'allyOrEnemy' | 'other'

/** Mapping effectId → {kind, element?} pour les effets de dégâts/soins.
 *  Tous les autres effectIds tombent sur 'custom' (non interprétés). */
const DAMAGE_MAP: Record<number, { kind: 'damage' | 'lifesteal'; element: Element }> = {
  96:  { kind: 'damage',    element: 'water' },
  97:  { kind: 'damage',    element: 'earth' },
  98:  { kind: 'damage',    element: 'air' },
  99:  { kind: 'damage',    element: 'fire' },
  100: { kind: 'damage',    element: 'neutral' },
  91:  { kind: 'lifesteal', element: 'water' },
  92:  { kind: 'lifesteal', element: 'earth' },
  93:  { kind: 'lifesteal', element: 'air' },
  94:  { kind: 'lifesteal', element: 'fire' },
  95:  { kind: 'lifesteal', element: 'neutral' },
}

/** effectId → kind pour les soins / déplacements / PA PM. */
const SPECIAL_EFFECTS: Record<number, 'heal' | 'pushback' | 'pull' | 'stealPa' | 'stealPm' | 'givePa' | 'givePm'> = {
  81:  'heal',
  110: 'heal',
  5:   'pushback',
  6:   'pull',
  84:  'stealPa',
  77:  'stealPm',
  111: 'givePa',
  128: 'givePm',
}

/** Mapping shape ASCII → nom lisible. */
export const SHAPE_NAMES: Record<string, string> = {
  P: 'point',
  C: 'cercle',
  X: 'croix-diagonale',
  '+': 'croix',
  L: 'ligne',
  G: 'ligne-perp',
  T: 't-shape',
  D: 'losange',
  O: 'rect',
  R: 'rect',
  Q: 'carré-diag',
  A: 'croix-étendue',
}

export interface Aoe {
  shape: string          // lettre ASCII ('P', 'C', 'X', '+', 'L', …)
  shapeName: string      // lisible
  radius: number         // param1 — rayon / longueur
  width: number          // param2 — largeur secondaire
  degressive: boolean    // true si damageDecreaseStepPercent > 0
}

export type ParsedEffect =
  | { kind: 'damage';    element: Element; min: number; max: number; target: Target; aoe: Aoe; crit: boolean }
  | { kind: 'lifesteal'; element: Element; min: number; max: number; target: Target; aoe: Aoe; crit: boolean }
  | { kind: 'heal';      min: number; max: number; target: Target; aoe: Aoe; crit: boolean }
  | { kind: 'pushback' | 'pull'; distance: number; target: Target; aoe: Aoe; crit: boolean }
  | { kind: 'stealPa' | 'stealPm' | 'givePa' | 'givePm'; amount: number; target: Target; crit: boolean }
  | { kind: 'custom';    effectId: number; min: number; max: number; target: Target; duration: number; crit: boolean }

interface RawEffect {
  effectId?: number
  diceNum?: number
  diceSide?: number
  value?: number
  duration?: number
  targetMask?: string
  visibleInTooltip?: boolean
  zoneDescr?: {
    shape?: number
    param1?: number
    param2?: number
    damageDecreaseStepPercent?: number
  }
}

function parseTarget(mask: string | undefined): Target {
  if (!mask) return 'other'
  const parts = mask.split(',').map((s) => s.trim())
  const hasA = parts.includes('A')
  const hasAllied = parts.includes('a')
  const hasCaster = parts.includes('C')
  if (hasA && hasAllied) return 'allyOrEnemy'
  if (hasA) return 'enemy'
  if (hasAllied) return 'ally'
  if (hasCaster) return 'caster'
  return 'other'
}

function parseAoe(zone: RawEffect['zoneDescr']): Aoe {
  const shapeCode = zone?.shape ?? 80 // défaut 'P' = point
  const shape = String.fromCharCode(shapeCode)
  return {
    shape,
    shapeName: SHAPE_NAMES[shape] ?? shape,
    radius: zone?.param1 ?? 0,
    width:  zone?.param2 ?? 0,
    degressive: (zone?.damageDecreaseStepPercent ?? 0) > 0,
  }
}

/** Convertit une entrée raw en ParsedEffect, ou null si non-interprétable. */
function parseOne(raw: RawEffect, crit: boolean): ParsedEffect | null {
  if (raw.visibleInTooltip === false) return null
  const effectId = raw.effectId
  if (effectId == null) return null

  const target = parseTarget(raw.targetMask)
  const aoe = parseAoe(raw.zoneDescr)
  const min = raw.diceNum ?? 0
  const max = raw.diceSide ?? 0

  const dmg = DAMAGE_MAP[effectId]
  if (dmg) {
    return { kind: dmg.kind, element: dmg.element, min, max: Math.max(min, max), target, aoe, crit }
  }

  const special = SPECIAL_EFFECTS[effectId]
  if (special === 'heal') {
    return { kind: 'heal', min, max: Math.max(min, max), target, aoe, crit }
  }
  if (special === 'pushback' || special === 'pull') {
    return { kind: special, distance: min, target, aoe, crit }
  }
  if (special === 'stealPa' || special === 'stealPm' || special === 'givePa' || special === 'givePm') {
    return { kind: special, amount: min, target, crit }
  }

  return {
    kind: 'custom',
    effectId,
    min,
    max: Math.max(min, max),
    target,
    duration: raw.duration ?? 0,
    crit,
  }
}

export interface ParsedSpellLevel {
  normal: ParsedEffect[]
  critical: ParsedEffect[]
  /** true si le sort inflige des dégâts (au moins un effet dmg/lifesteal). */
  hasDamage: boolean
  /** Éléments touchés par les effets de dégâts (union normal + crit). */
  damageElements: Element[]
}

export function parseSpellLevel(level: SpellLevel): ParsedSpellLevel {
  const raw = level.raw as Record<string, unknown> | undefined
  const rawEffects = Array.isArray(raw?.effects) ? (raw!.effects as RawEffect[]) : []
  const rawCrit = Array.isArray(raw?.criticalEffect) ? (raw!.criticalEffect as RawEffect[]) : []

  const normal: ParsedEffect[] = []
  for (const e of rawEffects) {
    const p = parseOne(e, false)
    if (p) normal.push(p)
  }
  const critical: ParsedEffect[] = []
  for (const e of rawCrit) {
    const p = parseOne(e, true)
    if (p) critical.push(p)
  }

  const elems = new Set<Element>()
  let hasDamage = false
  for (const e of [...normal, ...critical]) {
    if (e.kind === 'damage' || e.kind === 'lifesteal') {
      hasDamage = true
      elems.add(e.element)
    }
  }

  return {
    normal,
    critical,
    hasDamage,
    damageElements: [...elems],
  }
}
