// Rendu lisible des effets d'item depuis DofusDB.
//
// Source : `raw.possibleEffects[]` (préféré à `raw.effects[]` qui est une
// version filtrée où les effets "méta" — passifs, refs — sont droppés côté
// serveur). `possibleEffects[]` contient TOUT :
//
//   { effectId, baseEffectId, diceNum, diceSide, value, spellId, effectElement,
//     characteristic, category, elementId, from?, to? }
//
// Selon le type d'effet (via `effectId`) on interprète les champs :
//   - stat classique : `diceNum/diceSide` ≈ `from/to` (range de la stat)
//   - passif-sort (effectId 1175)     : `diceNum` = spellId
//   - clé de donjon (effectId 814)    : `diceNum` = itemId
//   - méta-texte                      : `value` ou `diceNum`, rendu via template
//
// Le catalogue des méta-effets vit dans `metaEffects.ts`.

import type { Characteristic, Effect, Spell, Item } from '@/db/schema'
import { getMetaKind } from './metaEffects'

// ---------- Types d'entrée ----------

/**
 * Structure unifiée qui accepte soit la forme plate `effects[]` (`from`/`to`)
 * soit la forme complète `possibleEffects[]` (`diceNum`/`diceSide`). Les deux
 * coexistent dans DofusDB, on les consomme indifféremment.
 */
export interface RawItemEffect {
  effectId?: number
  baseEffectId?: number
  characteristic?: number
  category?: number
  elementId?: number
  effectElement?: number

  // Forme plate `effects[]` (subset stat uniquement)
  from?: number
  to?: number

  // Forme complète `possibleEffects[]`
  diceNum?: number
  diceSide?: number
  value?: number
  spellId?: number
}

// ---------- Types de sortie (union) ----------

interface BaseItemEffect {
  effectId?: number
  /** Index d'origine dans `possibleEffects`, pour tri stable côté UI. */
  order: number
}

export interface StatEffect extends BaseItemEffect {
  kind: 'stat'
  characteristicId?: number
  characteristicName: string
  /** Texte final rendu ("+400 Vitalité", "1 à 5 PA", "-3 Dommages Critiques"). */
  rendered: string
  /** Valeur compacte signée (pour tri / debug). */
  valueText: string
  numericValue: number
  isPercent: boolean
  isPositive: boolean
}

export interface PassiveSpellEffect extends BaseItemEffect {
  kind: 'passive-spell'
  spellId: number
  spellName?: string
  /** Description du sort (le passif lui-même, ex: "Le porteur sacrifie 4 PM…"). */
  spellDescription?: string
  /** Icône du sort si résolue. */
  spellImg?: string
}

export interface LinkedItemEffect extends BaseItemEffect {
  kind: 'linked-item'
  linkedItemId: number
  linkedItemName?: string
  linkedItemImg?: string
}

export interface MetaTextEffect extends BaseItemEffect {
  kind: 'meta-text'
  /** Rendu depuis le template `effect.description` avec substitution `#1` = refValue. */
  rendered: string
  /** Valeur brute utilisée pour substituer `#1` (diceNum ou value selon source). */
  refValue: number
}

export type ItemEffect = StatEffect | PassiveSpellEffect | LinkedItemEffect | MetaTextEffect

// ---------- Compat : FormattedEffect = StatEffect ----------

/**
 * Alias de compatibilité pour l'ancien type exporté. Les consommateurs qui ne
 * veulent que les stats (filtrage, agrégation, tri) passent par
 * `formatItemEffects()` qui renvoie `FormattedEffect[]` filtré sur `stat`.
 */
export type FormattedEffect = Omit<StatEffect, 'kind' | 'order'>

// ==========================================================================
// RENDU DE TEMPLATE (repris tel quel — déjà rôdé sur des cas réels)
// ==========================================================================

/**
 * Rend un template d'effet DofusDB en remplaçant les placeholders.
 *
 * Syntaxe observée :
 *   `#1`, `#2`             = valeurs from / to (ou diceNum / diceSide)
 *   `{{ ... }}`            = bloc conditionnel
 *   `~1`, `~2`, `~\d+`     = marqueurs de formatage (stripés)
 *   `{{~pXXX}}`            = pluralisation : XXX si |value| ≥ 2
 *   `{{~zXXX}}`            = genre/agreement — stripé pour éviter doubles suffixes
 *   `{{~1~2 ...}}`         = bloc "range" : rendu si to ≠ 0 ∧ to ≠ from
 */
export function renderEffectTemplate(template: string, from: number, to: number): string {
  const isRange = to !== 0 && to !== from
  const displayValue = Math.abs(isRange ? to : from)
  const isPlural = displayValue >= 2

  let out = template.replace(/\{\{([^}]*)\}\}/g, (_, raw: string) => {
    const content = raw
    const trimmed = content.trim()

    if (/~\d/.test(content)) {
      if (!isRange) return ''
      return content.replace(/~\d+/g, '')
    }

    const pluralMatch = /^~p(\w*)$/.exec(trimmed)
    if (pluralMatch) return isPlural ? pluralMatch[1] : ''

    if (/^~z\w*$/.test(trimmed)) return ''
    if (/^~[a-z]+$/i.test(trimmed)) return ''

    if (!isRange) return ''
    return content.replace(/~\d+/g, '')
  })

  out = out.replace(/#1/g, String(from))
  out = isRange ? out.replace(/#2/g, String(to)) : out.replace(/#2/g, '')
  out = out.replace(/~\w+/g, '')

  return out.replace(/\s+/g, ' ').trim()
}

// ==========================================================================
// SIGN / HELPERS
// ==========================================================================

function inferSign(effect?: Effect): 1 | -1 {
  if (!effect) return 1
  if (typeof effect.description === 'string' && /^\s*-/.test(effect.description)) return -1
  if (effect.characteristicOperator === '-') return -1
  if (effect.boost === false) return -1
  return 1
}

/** Exportée pour `aggregate.ts` / `filterSpec.ts` (même règle que dans le format). */
export function inferEffectSign(effect?: Effect): 1 | -1 {
  return inferSign(effect)
}

function templateHasLeadingSign(template: string | undefined): boolean {
  return !!template && /^\s*[-+]/.test(template)
}

/** Normalise `from`/`to` depuis l'une ou l'autre forme (plate vs. possibleEffects). */
function extractRange(raw: RawItemEffect): { from: number; to: number } {
  const from = raw.from ?? raw.diceNum ?? 0
  const to = raw.to ?? raw.diceSide ?? 0
  return { from, to }
}

// ==========================================================================
// RÉSOLUTION STAT (le chemin "normal")
// ==========================================================================

function formatStatEffect(
  raw: RawItemEffect,
  order: number,
  effect: Effect | undefined,
  characteristicsById: Map<number, Characteristic>,
): StatEffect | null {
  const charId = raw.characteristic ?? effect?.characteristic
  const characteristicName =
    (charId != null ? characteristicsById.get(charId)?.name : undefined) ??
    effect?.name ??
    (charId != null ? `Caractéristique #${charId}` : 'Effet')

  const sign = inferSign(effect)
  const isPercent = effect?.isInPercent ?? false
  const pct = isPercent ? ' %' : ''

  const { from, to } = extractRange(raw)
  const absFrom = Math.abs(from)
  const absTo = Math.abs(to)

  let valueText: string
  let numericValue: number
  if (absTo === 0 || absTo === absFrom) {
    numericValue = absFrom * sign
    valueText = `${sign > 0 ? '+' : '-'}${absFrom}${pct}`
  } else {
    const a = absFrom * sign
    const b = absTo * sign
    numericValue = (a + b) / 2
    valueText = `${sign > 0 ? '+' : '-'}${absFrom} à ${sign > 0 ? '+' : '-'}${absTo}${pct}`
  }

  let rendered: string
  if (effect?.description) {
    rendered = renderEffectTemplate(effect.description, absFrom, absTo)
    if (!templateHasLeadingSign(effect.description)) {
      rendered = `${sign > 0 ? '+' : '-'}${rendered}`
    }
  } else {
    rendered = `${valueText} ${characteristicName}`.trim()
  }

  return {
    kind: 'stat',
    order,
    effectId: raw.effectId,
    characteristicId: charId,
    characteristicName,
    rendered,
    valueText,
    numericValue,
    isPercent,
    isPositive: numericValue >= 0,
  }
}

// ==========================================================================
// RÉSOLUTION META (passifs, refs, textes)
// ==========================================================================

function formatPassiveSpellEffect(
  raw: RawItemEffect,
  order: number,
  spellsById: Map<number, Spell> | undefined,
): PassiveSpellEffect {
  const spellId = raw.diceNum ?? raw.spellId ?? 0
  const spell = spellsById?.get(spellId)
  return {
    kind: 'passive-spell',
    order,
    effectId: raw.effectId,
    spellId,
    spellName: spell?.name,
    spellDescription: spell?.description,
    spellImg: spell?.img,
  }
}

function formatLinkedItemEffect(
  raw: RawItemEffect,
  order: number,
  itemsById: Map<number, Item> | undefined,
): LinkedItemEffect {
  const linkedItemId = raw.diceNum ?? 0
  const linked = itemsById?.get(linkedItemId)
  return {
    kind: 'linked-item',
    order,
    effectId: raw.effectId,
    linkedItemId,
    linkedItemName: linked?.name,
    linkedItemImg: linked?.img,
  }
}

function formatMetaTextEffect(
  raw: RawItemEffect,
  order: number,
  effect: Effect | undefined,
): MetaTextEffect {
  // Pour un méta-effet, `#1` = `value` (échangeable: jours) ou `diceNum` (attitude).
  // On choisit `value` en priorité s'il est non-nul, sinon `diceNum`.
  const refValue = raw.value != null && raw.value !== 0 ? raw.value : raw.diceNum ?? 0
  const template = effect?.description ?? `#1`
  const rendered = renderEffectTemplate(template, refValue, 0)
  return {
    kind: 'meta-text',
    order,
    effectId: raw.effectId,
    rendered,
    refValue,
  }
}

// ==========================================================================
// API PUBLIQUE
// ==========================================================================

export interface ResolveRefs {
  effectsById: Map<number, Effect>
  characteristicsById: Map<number, Characteristic>
  /** Optionnel : nécessaire pour résoudre les passifs-sorts. */
  spellsById?: Map<number, Spell>
  /** Optionnel : nécessaire pour résoudre les linked-items (ex: clés de donjon). */
  itemsById?: Map<number, Item>
}

/**
 * Transforme une liste brute (`possibleEffects` ou `effects`) en union typée
 * `ItemEffect[]` avec résolution des références.
 *
 * - Stats classiques      → `StatEffect`
 * - Passifs-sorts         → `PassiveSpellEffect` (résolu si `spellsById` fourni)
 * - Clés / items liés     → `LinkedItemEffect`  (résolu si `itemsById` fourni)
 * - Autres méta-textes    → `MetaTextEffect`
 * - Inconnus avec char >0 → forcés en `StatEffect` (best effort)
 * - `ignore` du catalogue → filtrés
 */
export function resolveItemEffects(
  rawEffects: RawItemEffect[] | undefined,
  refs: ResolveRefs,
): ItemEffect[] {
  if (!Array.isArray(rawEffects)) return []
  const out: ItemEffect[] = []
  for (let i = 0; i < rawEffects.length; i++) {
    const raw = rawEffects[i]
    if (!raw || raw.effectId == null) continue

    const effect = refs.effectsById.get(raw.effectId)
    const metaKind = getMetaKind(raw.effectId)

    if (metaKind === 'ignore') continue

    if (metaKind === 'passive-spell') {
      out.push(formatPassiveSpellEffect(raw, i, refs.spellsById))
      continue
    }
    if (metaKind === 'linked-item') {
      out.push(formatLinkedItemEffect(raw, i, refs.itemsById))
      continue
    }
    if (metaKind === 'meta-text') {
      out.push(formatMetaTextEffect(raw, i, effect))
      continue
    }

    // Pas de catalogue : stat si l'effet porte une characteristic, sinon fallback meta.
    const charId = raw.characteristic ?? effect?.characteristic
    if (charId != null && charId > 0) {
      const stat = formatStatEffect(raw, i, effect, refs.characteristicsById)
      if (stat) out.push(stat)
    } else {
      // Effet inconnu sans characteristic — on tente un rendu méta via template.
      out.push(formatMetaTextEffect(raw, i, effect))
    }
  }
  return out
}

/**
 * Helper legacy : retourne uniquement les stats (back-compat avec l'ancien
 * `formatItemEffects` qui ne connaissait que les stats). Utilisé par les
 * consommateurs numériques (agrégation, filtre) qui n'ont pas besoin des
 * passifs / refs.
 */
export function formatItemEffects(
  rawEffects: RawItemEffect[] | undefined,
  effectsById: Map<number, Effect>,
  characteristicsById: Map<number, Characteristic>,
): FormattedEffect[] {
  const resolved = resolveItemEffects(rawEffects, { effectsById, characteristicsById })
  return resolved
    .filter((e): e is StatEffect => e.kind === 'stat')
    .map(({ kind: _k, order: _o, ...rest }) => rest)
}

/**
 * Extrait les IDs de sorts référencés par des passifs dans les effets d'un
 * item. Utile pour précharger `db.spells` côté UI avant le rendu.
 */
export function extractPassiveSpellIds(rawEffects: RawItemEffect[] | undefined): number[] {
  if (!Array.isArray(rawEffects)) return []
  const ids: number[] = []
  for (const raw of rawEffects) {
    if (raw?.effectId == null) continue
    if (getMetaKind(raw.effectId) === 'passive-spell') {
      const id = raw.diceNum ?? raw.spellId
      if (typeof id === 'number' && id > 0) ids.push(id)
    }
  }
  return ids
}

/**
 * Extrait les IDs d'items référencés par des linked-items (clés de donjon,
 * etc.). Utile pour précharger `db.items` côté UI.
 */
export function extractLinkedItemIds(rawEffects: RawItemEffect[] | undefined): number[] {
  if (!Array.isArray(rawEffects)) return []
  const ids: number[] = []
  for (const raw of rawEffects) {
    if (raw?.effectId == null) continue
    if (getMetaKind(raw.effectId) === 'linked-item') {
      const id = raw.diceNum
      if (typeof id === 'number' && id > 0) ids.push(id)
    }
  }
  return ids
}
