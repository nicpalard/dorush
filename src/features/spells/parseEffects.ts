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

/**
 * Base commune à tous les effets parsés. `effectId` est indispensable pour
 * que le rendu puisse récupérer le template FR de `effects.description`
 * (pas de libellés hardcodés côté app).
 */
interface BaseParsedEffect {
  /** ID DofusDB de l'effet — clé pour `effects.description`. */
  effectId: number
  /** `diceNum` brut — #1 dans le template. */
  diceNum: number
  /** `diceSide` brut — #2 dans le template. */
  diceSide: number
  /** `value` brut — #3 dans le template, ou field ref pour états/removeSpellEffects. */
  value: number
  target: Target
  duration: number
  crit: boolean
}

export type ParsedEffect =
  | (BaseParsedEffect & { kind: 'damage';    element: Element; aoe: Aoe })
  | (BaseParsedEffect & { kind: 'lifesteal'; element: Element; aoe: Aoe })
  | (BaseParsedEffect & { kind: 'heal';      aoe: Aoe })
  | (BaseParsedEffect & { kind: 'pushback' | 'pull'; aoe: Aoe })
  | (BaseParsedEffect & { kind: 'stealPa' | 'stealPm' | 'givePa' | 'givePm' })
  // Effets à référence d'entité — l'ID à résoudre vient de `diceNum` OU `value`
  // selon la famille (cf. ENTITY_REF_EFFECTS). Le libellé "Invoque", "Applique
  // l'état", etc. vient toujours du template DofusDB via `renderTemplateWithRef`.
  | (BaseParsedEffect & { kind: 'entityRef'; entityKind: 'monster' | 'spell' | 'state'; entityId: number })
  | (BaseParsedEffect & { kind: 'custom' })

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

/**
 * Familles d'effets qui embarquent un ID d'entité dans un field spécifique
 * (diceNum ou value), plutôt qu'un range de stat. Vérifié in-game par
 * l'utilisateur — cf. memory `reference_dofusdb_effect_refs.md`.
 *
 * Le libellé textuel (Invoque, Pose un glyphe, Applique l'état…) vient
 * toujours de `effects.description` côté DofusDB — on n'en hardcode aucun.
 */
const ENTITY_REF_EFFECTS: Record<
  number,
  { entityKind: 'monster' | 'spell' | 'state'; field: 'diceNum' | 'value' }
> = {
  // --- Familles avec template lisible ---
  // Invocation : diceNum = monster id
  181:  { entityKind: 'monster', field: 'diceNum' },
  1008: { entityKind: 'monster', field: 'diceNum' },
  1011: { entityKind: 'monster', field: 'diceNum' },
  // "Tue la cible et remplace par l'invocation" : diceNum = monster id
  405:  { entityKind: 'monster', field: 'diceNum' },
  2796: { entityKind: 'monster', field: 'diceNum' },
  // Glyphe (start turn / end turn / aura / plain) : diceNum = spell id
  401:  { entityKind: 'spell',   field: 'diceNum' },
  402:  { entityKind: 'spell',   field: 'diceNum' },
  1091: { entityKind: 'spell',   field: 'diceNum' },
  1165: { entityKind: 'spell',   field: 'diceNum' },
  // États : value = state id
  950:  { entityKind: 'state',   field: 'value' },
  951:  { entityKind: 'state',   field: 'value' },
  952:  { entityKind: 'state',   field: 'value' },
  // Enlève les effets du sort : value = spell id
  406:  { entityKind: 'spell',   field: 'value' },

  // --- Familles à template "#1" (ou vide) qui rendait l'ID brut ---
  // Identifiées par scan statistique sur le dump : diceNum de ces effects
  // matche ≥98% des entrées avec une entrée de la table `spells` → spell ref.
  792:  { entityKind: 'spell',   field: 'diceNum' },
  793:  { entityKind: 'spell',   field: 'diceNum' },
  1017: { entityKind: 'spell',   field: 'diceNum' },
  1018: { entityKind: 'spell',   field: 'diceNum' },
  1019: { entityKind: 'spell',   field: 'diceNum' },
  1160: { entityKind: 'spell',   field: 'diceNum' },
  2017: { entityKind: 'spell',   field: 'diceNum' },
  2160: { entityKind: 'spell',   field: 'diceNum' },
  2792: { entityKind: 'spell',   field: 'diceNum' },
  2793: { entityKind: 'spell',   field: 'diceNum' },
  2794: { entityKind: 'spell',   field: 'diceNum' },
  2960: { entityKind: 'spell',   field: 'diceNum' },
  // Template vide, value = spell id (92% match)
  2877: { entityKind: 'spell',   field: 'value' },
  // Template vide, value = monster id (0 spell match, 67% monster match)
  3400: { entityKind: 'monster', field: 'value' },
  3401: { entityKind: 'monster', field: 'value' },
}

/** Convertit une entrée raw en ParsedEffect, ou null si non-interprétable. */
function parseOne(raw: RawEffect, crit: boolean): ParsedEffect | null {
  if (raw.visibleInTooltip === false) return null
  const effectId = raw.effectId
  if (effectId == null) return null

  const target = parseTarget(raw.targetMask)
  const aoe = parseAoe(raw.zoneDescr)
  const diceNum = raw.diceNum ?? 0
  const diceSide = raw.diceSide ?? 0
  const value = raw.value ?? 0
  const duration = raw.duration ?? 0
  const base: BaseParsedEffect = { effectId, diceNum, diceSide, value, target, duration, crit }

  const dmg = DAMAGE_MAP[effectId]
  if (dmg) {
    return { ...base, kind: dmg.kind, element: dmg.element, aoe }
  }

  const special = SPECIAL_EFFECTS[effectId]
  if (special === 'heal') {
    return { ...base, kind: 'heal', aoe }
  }
  if (special === 'pushback' || special === 'pull') {
    return { ...base, kind: special, aoe }
  }
  if (special === 'stealPa' || special === 'stealPm' || special === 'givePa' || special === 'givePm') {
    return { ...base, kind: special }
  }

  // Effets à référence d'entité — on extrait l'ID selon le field convenu
  // et on laisse le libellé au rendu (via `effects.description`).
  const refSpec = ENTITY_REF_EFFECTS[effectId]
  if (refSpec) {
    const entityId = refSpec.field === 'value' ? value : diceNum
    return { ...base, kind: 'entityRef', entityKind: refSpec.entityKind, entityId }
  }

  return { ...base, kind: 'custom' }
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
