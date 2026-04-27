// Zone d'une arme dans DofusDB — format stocké sur `item.type.rawZone` :
//   P                  → mono-cible (Arc, Baguette, Dague, Épée, Hache…)
//   X1,0,10,1          → croix diagonale, taille 1 (Marteau)
//   T1,10,1            → T-shape, taille 1 (Bâton)
//   L3,10,3            → ligne de 4 cases (Lance) — voir SIZE_ADJUST_BY_LETTER
//   V1,10,2            → V-shape (cône), taille 1 (Pelle)
//   U3,10,1            → demi-cercle / arc devant la cible (Faux)
//
// La lettre de tête encode la forme ; le premier nombre = taille. On ignore
// les paramètres secondaires (damageDecreaseStep, maxDepth…) qui sont de la
// plomberie client non-visuelle.
//
// Note : le `size` brut DofusDB ne correspond pas toujours au nombre de
// cases réellement visibles en jeu. On applique un offset par lettre dans
// `SIZE_ADJUST_BY_LETTER` pour normaliser (ex: Lance L3 → 4 cases).
//
// Le vocabulaire de formes (`ZoneShape`) et le mapping vers les icônes sont
// partagés avec les zones de sorts — voir `features/zones/zones.ts`.

import { shapeFromLetter, shapeLabel, type ZoneShape } from '@/features/zones/zones'

export interface ParsedWeaponZone {
  shape: ZoneShape
  /** Rayon / longueur de la zone (1 = adjacente, 3 = 3 cases, etc.). */
  size: number
  /** Lettre brute du format pour debug. */
  rawLetter: string
  /** Format complet DofusDB pour affichage "raw" dans le debug panel. */
  raw: string
}

/**
 * Offset à appliquer au `size` brut DofusDB pour obtenir le nombre de cases
 * réellement visibles en jeu. Vide pour la plupart des lettres ; ajusté
 * uniquement quand la convention DofusDB diffère de l'affichage Dofus.
 */
const SIZE_ADJUST_BY_LETTER: Record<string, number> = {
  L: 1, // Lance: L3 → 4 cases visibles
  T: 2, // Bâton: T1 → 3 cases (ligne perpendiculaire)
}

/**
 * Parse un `rawZone` type "X1,0,10,1" → `{ shape: 'x-cross', size: 1 }`.
 * Retourne `null` si la chaîne est absente.
 */
export function parseWeaponZone(rawZone: string | undefined | null): ParsedWeaponZone | null {
  if (!rawZone || typeof rawZone !== 'string') return null
  const trimmed = rawZone.trim()
  if (!trimmed) return null
  const letter = trimmed[0]
  const upperLetter = letter.toUpperCase()
  const shape = shapeFromLetter(letter)
  const rest = trimmed.slice(1)
  const firstNum = rest.split(',')[0]
  const rawSize = /^-?\d+$/.test(firstNum) ? Number(firstNum) : 0
  const size = rawSize + (SIZE_ADJUST_BY_LETTER[upperLetter] ?? 0)
  return { shape, size, rawLetter: upperLetter, raw: trimmed }
}

// Re-exports pratiques pour que les consommateurs d'armes n'aient qu'un
// import à faire.
export { shapeLabel as zoneLabelFromShape, shapeIconKey } from '@/features/zones/zones'

/** Label d'une zone d'arme (délègue à `shapeLabel` mais accepte `null`). */
export function zoneLabel(zone: ParsedWeaponZone | null): string {
  if (!zone) return 'Mono-cible'
  return shapeLabel(zone.shape, zone.size)
}
