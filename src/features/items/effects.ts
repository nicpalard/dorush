// Rendu lisible des effets d'item depuis DofusDB.
//
// Structure brute d'un effet item (dans raw.effects[]) :
//   { from, to, characteristic, category, elementId, effectId }
//
// Le référentiel /effects donne pour un `effectId` :
//   - characteristic (id → /characteristics)
//   - characteristicOperator  ("+", "-", etc.)
//   - isInPercent (bool)
//   - boost (bool)
//   - active (bool)
//
// Le référentiel /characteristics donne le nom lisible (Vitalité, Force, etc.).

import type { Characteristic, Effect } from '@/db/schema'

export interface RawItemEffect {
  from?: number
  to?: number
  characteristic?: number
  category?: number
  elementId?: number
  effectId?: number
}

export interface FormattedEffect {
  effectId?: number
  characteristicId?: number
  characteristicName: string
  /**
   * Description rendue depuis le template DofusDB (`effect.description`, ex:
   * "#1{{~1~2 à }}#2 Vitalité"). Si le template est absent, on retombe sur un
   * rendu minimal "{sign}{value} {characteristicName}".
   */
  rendered: string
  /** Valeur brute pour tri / affichage chip annexe. */
  valueText: string
  numericValue: number
  isPercent: boolean
  isPositive: boolean
}

/**
 * Rend un template d'effet DofusDB en remplaçant les placeholders.
 *
 * Syntaxe observée (inférée depuis plusieurs templates réels) :
 *   `#1`, `#2`             = valeurs from / to
 *   `{{ ... }}`            = bloc conditionnel, sémantique selon les marqueurs internes
 *   `~1`, `~2`, `~\d+`     = marqueurs de formatage (stripés)
 *   `{{~pXXX}}`            = pluralisation : XXX n'est rendu que si |value| ≥ 2
 *   `{{~zXXX}}`            = marqueur de genre/agreement secondaire — sémantique
 *                            inconnue précisément, on le strip complet pour éviter
 *                            les doubles-'s' (Dommagess → Dommages)
 *   `{{~1~2 ...}}`         = bloc "range" : rendu seulement si to ≠ 0 ∧ to ≠ from
 *
 * Exemples :
 *   "#1 Vitalité"                                           + from=400,to=0 → "400 Vitalité"
 *   "#1{{~1~2 à }}#2 Vitalité"                              + from=1,to=5   → "1 à 5 Vitalité"
 *   "-#1{{~1~2 à -}}#2 Dommage{{~ps}}{{~zs}} Critiques"     + from=3,to=0   → "-3 Dommages Critiques"
 */
export function renderEffectTemplate(template: string, from: number, to: number): string {
  const isRange = to !== 0 && to !== from
  const displayValue = Math.abs(isRange ? to : from)
  // Pluriel en français : |value| ≥ 2 (1 et 0 restent au singulier en conservation Dofus)
  const isPlural = displayValue >= 2

  let out = template.replace(/\{\{([^}]*)\}\}/g, (_, raw: string) => {
    const content = raw
    const trimmed = content.trim()

    // Bloc range (contient ~1, ~2, …)
    if (/~\d/.test(content)) {
      if (!isRange) return ''
      return content.replace(/~\d+/g, '')
    }

    // Bloc pluralisation : ~p suivi de lettres à rendre si pluriel
    const pluralMatch = /^~p(\w*)$/.exec(trimmed)
    if (pluralMatch) {
      return isPlural ? pluralMatch[1] : ''
    }

    // Bloc ~z (genre/agreement secondaire) — on strip pour éviter les doubles suffixes
    if (/^~z\w*$/.test(trimmed)) {
      return ''
    }

    // Blocs inconnus avec uniquement des flags ~letters → strip
    if (/^~[a-z]+$/i.test(trimmed)) {
      return ''
    }

    // Fallback : considérer comme bloc range
    if (!isRange) return ''
    return content.replace(/~\d+/g, '')
  })

  // Substitution #1 / #2
  out = out.replace(/#1/g, String(from))
  if (!isRange) {
    out = out.replace(/#2/g, '')
  } else {
    out = out.replace(/#2/g, String(to))
  }

  // Safety net : stripper les marqueurs résiduels (~1, ~2, ~ps, ~zs, …)
  out = out.replace(/~\w+/g, '')

  return out.replace(/\s+/g, ' ').trim()
}

/**
 * Détermine si l'effet est "positif" (bonus) ou "négatif" (malus).
 * Le signal le plus fiable est le template : s'il commence par `-`, c'est un malus.
 * Sinon fallback sur `characteristicOperator` puis `boost`.
 */
export function inferEffectSign(effect?: Effect): 1 | -1 {
  return inferSign(effect)
}

function inferSign(effect?: Effect): 1 | -1 {
  if (!effect) return 1
  if (typeof effect.description === 'string' && /^\s*-/.test(effect.description)) return -1
  if (effect.characteristicOperator === '-') return -1
  if (effect.boost === false) return -1
  return 1
}

function templateHasLeadingSign(template: string | undefined): boolean {
  return !!template && /^\s*[-+]/.test(template)
}

export function formatItemEffect(
  raw: RawItemEffect,
  effectsById: Map<number, Effect>,
  characteristicsById: Map<number, Characteristic>,
): FormattedEffect | null {
  if (raw.effectId == null) return null
  const effect = effectsById.get(raw.effectId)
  const charId = raw.characteristic ?? effect?.characteristic
  const characteristicName =
    (charId != null ? characteristicsById.get(charId)?.name : undefined) ??
    effect?.name ??
    (charId != null ? `Caractéristique #${charId}` : 'Effet')

  const sign = inferSign(effect)
  const isPercent = effect?.isInPercent ?? false
  const pct = isPercent ? ' %' : ''

  // DofusDB peut stocker `from`/`to` soit en valeur absolue (le signe étant
  // dans le template), soit déjà signés. On normalise sur l'absolu pour éviter
  // les doubles signes "--3".
  const absFrom = Math.abs(raw.from ?? 0)
  const absTo = Math.abs(raw.to ?? 0)

  // valueText = valeur signée compacte (pour tri/debug)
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

  // rendered = texte officiel depuis le template DofusDB si dispo.
  // Le template gère lui-même le signe quand il commence par `-` ou `+`.
  // Sinon on préfixe manuellement pour afficher "+400 Vitalité" au lieu de "400 Vitalité".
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

export function formatItemEffects(
  rawEffects: RawItemEffect[] | undefined,
  effectsById: Map<number, Effect>,
  characteristicsById: Map<number, Characteristic>,
): FormattedEffect[] {
  if (!Array.isArray(rawEffects)) return []
  return rawEffects
    .map((e) => formatItemEffect(e, effectsById, characteristicsById))
    .filter((x): x is FormattedEffect => x != null)
}
