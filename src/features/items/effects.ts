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
  /**
   * Variante "max only" — ne rend que la borne haute du range, sans template.
   * Utile pour les contextes où l'item est déjà équipé : on affiche le bonus
   * effectivement appliqué dans les caracs (toujours le max, cf. accumulateEffects).
   * Pour un effet à valeur fixe, identique à `rendered`.
   */
  renderedMax: string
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

// Re-export pour compat — le mapping + resolver vivent dans
// `features/elements/labels.ts` (label depuis `characteristics.name`,
// règle "zéro hardcoding" cf. memory `feedback_data_driven_everything.md`).
export { ELEMENT_ID_TO_KEY } from '@/features/elements/labels'
import { getElementLabelById } from '@/features/elements/labels'

/**
 * Ligne de dégâts d'une arme (e.g. "14 à 18 dommages Neutre"). Distincte des
 * stats bonus : c'est l'attaque de base du coup d'arme, pas un boost passif.
 * Identifiée par `effect.category === 2` + `effect.characteristic === 0`.
 *
 * Trois sous-natures, séparées par `damageNature` pour que les consommateurs
 * puissent piquer la bonne icône sans dupliquer la logique :
 *   - `elemental`     : dégâts élémentaires classiques (Neutre/Terre/Feu/Eau/Air)
 *   - `multi-element` : "dommages du meilleur élément" (effect.useDice=true,
 *                       elementId=-1). Icône = multiElement.
 *   - `utility`       : Attire / Repousse (effect.useDice=false,
 *                       elementId=-1). Icône = dmgPoussee (poussée).
 */
export interface WeaponDamageEffect extends BaseItemEffect {
  kind: 'weapon-damage'
  elementId: number
  elementLabel: string
  damageNature: 'elemental' | 'multi-element' | 'utility'
  minDamage: number
  maxDamage: number
  rendered: string
}

/**
 * Effet offensif porté par le coup d'arme qui n'est PAS une ligne de dégâts
 * élémentaire — typiquement vol de PA/PM ("-3 PA"), vol de vie, etc.
 * Identifiée par `effect.category === 2` + `effect.characteristic > 0`.
 */
export interface WeaponHitEffect extends BaseItemEffect {
  kind: 'weapon-hit-effect'
  characteristicId?: number
  characteristicName: string
  minValue: number
  maxValue: number
  isPositive: boolean
  rendered: string
}

export type ItemEffect =
  | StatEffect
  | PassiveSpellEffect
  | LinkedItemEffect
  | MetaTextEffect
  | WeaponDamageEffect
  | WeaponHitEffect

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

  // Pré-fix défensif : les descriptions sync avant le fix de
  // `stripEntityPlaceholders` ont leurs blocs `{{~1~2 ...}}` dépouillés des
  // accolades — il reste `~1~2 ... #2` collé dans le template. On les re-wrap
  // pour que le pipeline normal puisse les traiter (sans ça, le connecteur
  // "à -" leakerait dans le rendu mono-valeur).
  let template2 = template.replace(/~\d~\d([^{#]*?)#2/g, (_, mid: string) => {
    return `{{~1~2${mid}}}#2`
  })
  // Idem pour les marqueurs `~ps` / `~zs` orphelins (pluralisation/genre).
  template2 = template2.replace(/(?<!\{\{)~p(\w*)/g, '{{~p$1}}')
  template2 = template2.replace(/(?<!\{\{)~z(\w*)/g, '{{~z$1}}')

  let out = template2.replace(/\{\{([^}]*)\}\}/g, (_, raw: string) => {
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
  if (isRange) {
    out = out.replace(/#2/g, String(to))
  } else {
    // Strip d'abord le connecteur de range orphelin ("à #2", "to #2"…) puis
    // le `#2` résiduel. Sans ça, un template comme `+#1 à #2 Force` rendu en
    // mode max-only laisserait "à" pendu entre la valeur et le nom de stat
    // ("+10 à Force").
    out = out.replace(/\s*à\s*#2/g, '')
    out = out.replace(/#2/g, '')
  }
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

  // Variante "max only" : on réutilise le MÊME template DofusDB que `rendered`
  // mais en lui passant `(maxValue, 0)` — `renderEffectTemplate` détecte que
  // `to === 0` → isRange=false → strippe les blocs "X à Y" et rend la forme
  // mono-valeur. Garantit que les libellés sont strictement identiques à ceux
  // du tooltip standard (même phrasing, même casse, même suffixe).
  //
  // Le "jet max" = meilleur résultat de forge :
  //   - pour un bonus POSITIF (+X à +Y) → la plus GRANDE valeur absolue (+Y)
  //   - pour un MALUS (-X à -Y avec |X| < |Y|) → la plus PETITE valeur absolue
  //     (= -X, le moins mauvais)
  const maxValue =
    sign > 0
      ? (absTo || absFrom)
      : absTo === 0
        ? absFrom
        : Math.min(absFrom, absTo)
  let renderedMax: string
  if (effect?.description) {
    renderedMax = renderEffectTemplate(effect.description, maxValue, 0)
    if (!templateHasLeadingSign(effect.description)) {
      renderedMax = `${sign > 0 ? '+' : '-'}${renderedMax}`
    }
  } else {
    renderedMax = `${sign > 0 ? '+' : '-'}${maxValue}${pct} ${characteristicName}`.trim()
  }
  const valueTextMax = `${sign > 0 ? '+' : '-'}${maxValue}${pct}`

  return {
    kind: 'stat',
    order,
    effectId: raw.effectId,
    characteristicId: charId,
    characteristicName,
    rendered,
    renderedMax,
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
// RÉSOLUTION ARME (lignes de dégâts + vols sur hit)
// ==========================================================================

/**
 * Ligne de dégâts élémentaire d'une arme (category=2, characteristic=0).
 * L'élément est porté par `effect.elementId` (0=Neutre, 1=Terre, 2=Feu,
 * 3=Eau, 4=Air). `diceNum/diceSide` = range de dégâts.
 */
function formatWeaponDamageEffect(
  raw: RawItemEffect,
  order: number,
  effect: Effect,
  characteristicsById: Map<number, Characteristic>,
): WeaponDamageEffect {
  const { from, to } = extractRange(raw)
  const minDamage = Math.abs(from)
  const maxDamage = Math.abs(to) || minDamage
  const elementId = effect.elementId ?? -1

  // Discrimination des 3 sous-natures :
  //   elementId ≥ 0  → dégât élémentaire classique
  //   elementId = -1 + useDice=true  → "meilleur élément"
  //   elementId = -1 + useDice=false → effet utilitaire (poussée/attire)
  let damageNature: WeaponDamageEffect['damageNature']
  let elementLabel: string
  if (elementId >= 0) {
    damageNature = 'elemental'
    // Label FR résolu depuis `characteristics.name` (char 88-92 "Terre"/
    // "Feu"/… côté DofusDB) — aucune string hardcodée.
    elementLabel = getElementLabelById(characteristicsById, elementId) ?? 'Inconnu'
  } else if (effect.useDice === true) {
    damageNature = 'multi-element'
    // Pas de char dédiée "Meilleur élément" côté DofusDB, c'est une
    // notion applicative (armes dont les dommages suivent la stat la plus
    // haute du porteur). Exception documentée.
    elementLabel = 'Meilleur élément'
  } else {
    // Effet utilitaire d'arme (poussée/attire). Le template `effect.description`
    // (souvent "Repousse de #1 case") porte le texte réel — `elementLabel`
    // est un fallback si le template manque.
    elementLabel = 'Poussée'
    damageNature = 'utility'
  }

  // Préférer le template serveur ("#1 à #2 dommages Neutre") qui est déjà
  // localisé. Fallback manuel si absent.
  const rendered = effect.description
    ? renderEffectTemplate(effect.description, minDamage, maxDamage)
    : minDamage === maxDamage
      ? `${minDamage} dommages ${elementLabel}`
      : `${minDamage} à ${maxDamage} dommages ${elementLabel}`

  return {
    kind: 'weapon-damage',
    order,
    effectId: raw.effectId,
    elementId,
    elementLabel,
    damageNature,
    minDamage,
    maxDamage,
    rendered,
  }
}

/**
 * Effet offensif non-dégâts de l'arme sur hit (category=2, characteristic>0).
 * Typiquement vol de PA ("-3 PA"), vol de vie, etc. Rendu comme un stat mais
 * classé à part pour que l'UI les affiche dans la section "Attaques" et pas
 * dans les bonus de stats.
 */
function formatWeaponHitEffect(
  raw: RawItemEffect,
  order: number,
  effect: Effect,
  characteristicsById: Map<number, Characteristic>,
): WeaponHitEffect {
  const charId = raw.characteristic ?? effect.characteristic
  const characteristicName =
    (charId != null ? characteristicsById.get(charId)?.name : undefined) ??
    effect.name ??
    (charId != null ? `Caractéristique #${charId}` : 'Effet')

  const sign = inferSign(effect)
  const { from, to } = extractRange(raw)
  const absFrom = Math.abs(from)
  const absTo = Math.abs(to)
  const minValue = absFrom * sign
  const maxValue = (absTo || absFrom) * sign

  const rendered = effect.description
    ? (() => {
        const base = renderEffectTemplate(effect.description, absFrom, absTo)
        return templateHasLeadingSign(effect.description)
          ? base
          : `${sign > 0 ? '+' : '-'}${base}`
      })()
    : `${sign > 0 ? '+' : '-'}${absFrom}${absTo && absTo !== absFrom ? ` à ${sign > 0 ? '+' : '-'}${absTo}` : ''} ${characteristicName}`

  return {
    kind: 'weapon-hit-effect',
    order,
    effectId: raw.effectId,
    characteristicId: charId,
    characteristicName,
    minValue,
    maxValue,
    isPositive: sign > 0,
    rendered,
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

    // Détection arme : tout effet `category === 2` appartient à l'attaque
    // d'arme et doit s'afficher dans la section "Dommages".
    //   char=0, useDice=true  → vraie ligne de dégâts (element ∈ [0..4])
    //   char=0, useDice=false → effet utilitaire (Attire, Repousse…) —
    //     rendu comme weapon-damage mais sans élément (elementId=-1).
    //   char>0                → vol/don de stat sur hit (-PA, vol de vie, …)
    if (effect?.category === 2) {
      const charFromEffect = effect.characteristic ?? 0
      if (charFromEffect === 0) {
        out.push(formatWeaponDamageEffect(raw, i, effect, refs.characteristicsById))
      } else {
        out.push(formatWeaponHitEffect(raw, i, effect, refs.characteristicsById))
      }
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
