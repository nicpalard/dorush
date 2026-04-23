// Catalogue des effets "spéciaux" d'item : ceux qui n'encodent pas une stat
// classique mais une référence (sort passif, item lié, texte méta).
//
// Contexte : dans `raw.possibleEffects[]` certains `effectId` ont
// `hideValueInTooltip: true` + une description courte du genre `"#1"` ou
// `"Échangeable : #1"`. Le `#1` n'est JAMAIS une valeur from/to — c'est une
// référence à résoudre (spell/item) ou une donnée méta brute (durée, id).
//
// Le pattern distinctif observé :
//   - effectId 1175 / baseEffectId 428 → passif, `diceNum` = spellId
//   - effectId  814 / baseEffectId 331 → clé de donjon, `diceNum` = itemId
//   - effectId   10 / baseEffectId  62 → "Attitude #N", `diceNum` = emote id
//   - effectId  983 / baseEffectId 209 → "Échangeable : #1", `value` = jours
//   - effectId  984                    → sans description (bruit, on skip)
//   - effectId 1179 / baseEffectId 432 → "Compatible avec : #1"
//
// La liste est volontairement extensible : tout effectId absent tombe dans la
// détection heuristique (effectsById + effect.characteristic == 0 →
// meta-text fallback).

export type MetaEffectKind =
  /** Référence un sort passif conféré par l'item. `diceNum` = spellId. */
  | 'passive-spell'
  /** Référence un item possédé/consommé (ex: clé de donjon). `diceNum` = itemId. */
  | 'linked-item'
  /** Méta-texte non-résolu (emote, durée, compat). Rendu best-effort. */
  | 'meta-text'
  /** Effet à ignorer dans l'UI (bruit technique, placeholder). */
  | 'ignore'

/**
 * Effets spéciaux connus : on mappe effectId → kind.
 *
 * NE PAS ajouter les effets de stat classiques ici. Ils passent par la détection
 * "effect.characteristic > 0 → stat" dans `effects.ts`.
 */
export const META_EFFECT_CATALOG: Record<number, MetaEffectKind> = {
  // Passifs (sort conféré par le port de l'item)
  1175: 'passive-spell',

  // Refs item
  814: 'linked-item', // Clé de donjon contenue dans un trousseau

  // Méta-texte brut (rendu via template)
  10: 'meta-text',   // Attitude (emote)
  983: 'meta-text',  // Échangeable : X jours
  1179: 'meta-text', // Compatible avec X

  // À ignorer
  984: 'ignore',
}

/**
 * Détermine si un `effectId` est considéré comme un méta-effet connu (et
 * comment le rendre). Retourne `undefined` pour un effet de stat classique —
 * laisser le flux normal de rendu prendre le relais.
 */
export function getMetaKind(effectId: number | undefined): MetaEffectKind | undefined {
  if (effectId == null) return undefined
  return META_EFFECT_CATALOG[effectId]
}
