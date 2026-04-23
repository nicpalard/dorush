// Parsing du champ `rawZone` porté par chaque item-type d'arme dans DofusDB.
//
// Format observé (sur /item-types superTypeId=2) :
//   P                  → mono-cible (Arc, Baguette, Dague, Épée, Hache, Pioche…)
//   X1,0,10,1          → croix diagonale, taille 1 (Marteau)
//   T1,10,1            → T-shape, taille 1 (Bâton)
//   L3,10,3            → ligne de 3 cases (Lance)
//   V1,10,2            → V-shape (cône), taille 1 (Pelle)
//   U1,10,1            → ring/anneau, taille 1 (Faux)
//
// On ne décode pas les paramètres secondaires (damageDecreaseStep, maxDepth…) :
// ce qui nous intéresse côté UI est la lettre de forme + éventuellement le
// rayon. Le reste est de la plomberie client qu'on ne va pas afficher.

export type WeaponZoneShape =
  | 'point'       // P
  | 'cross'       // + (croix horizontale/verticale — shape ASCII 'C'=67 côté spells)
  | 'x-cross'     // X diagonale
  | 't-shape'    // T
  | 'line'        // L
  | 'v-cone'      // V
  | 'ring'        // U
  | 'unknown'

export interface ParsedWeaponZone {
  shape: WeaponZoneShape
  /** Rayon / longueur de la zone (1 = adjacente, 3 = 3 cases, etc.). */
  size: number
  /** Lettre brute du format pour debug. */
  rawLetter: string
  /** Format complet DofusDB pour affichage "raw" dans le debug panel. */
  raw: string
}

const SHAPE_BY_LETTER: Record<string, WeaponZoneShape> = {
  P: 'point',
  C: 'cross',
  X: 'x-cross',
  T: 't-shape',
  L: 'line',
  V: 'v-cone',
  U: 'ring',
}

/**
 * Parse un `rawZone` comme "X1,0,10,1" → `{ shape: 'x-cross', size: 1 }`.
 * Retourne `null` si la chaîne est absente ou non reconnue.
 */
export function parseWeaponZone(rawZone: string | undefined | null): ParsedWeaponZone | null {
  if (!rawZone || typeof rawZone !== 'string') return null
  const trimmed = rawZone.trim()
  if (!trimmed) return null
  const letter = trimmed[0].toUpperCase()
  const shape = SHAPE_BY_LETTER[letter] ?? 'unknown'
  const rest = trimmed.slice(1)
  const firstNum = rest.split(',')[0]
  const size = /^-?\d+$/.test(firstNum) ? Number(firstNum) : 0
  return { shape, size, rawLetter: letter, raw: trimmed }
}

/**
 * Label lisible FR d'une zone. Préfère la forme courte ("Mono-cible", "Croix",
 * "Ligne de 3") au verbeux détaillé — on veut que ça tienne dans un chip.
 */
export function zoneLabel(zone: ParsedWeaponZone | null): string {
  if (!zone) return 'Mono-cible'
  switch (zone.shape) {
    case 'point':
      return 'Mono-cible'
    case 'cross':
      return zone.size > 0 ? `Croix ${zone.size}` : 'Croix'
    case 'x-cross':
      return zone.size > 0 ? `Croix ✕ ${zone.size}` : 'Croix diagonale'
    case 't-shape':
      return zone.size > 0 ? `T ${zone.size}` : 'T'
    case 'line':
      return zone.size > 0 ? `Ligne ${zone.size}` : 'Ligne'
    case 'v-cone':
      return zone.size > 0 ? `Cône ${zone.size}` : 'Cône'
    case 'ring':
      return zone.size > 0 ? `Anneau ${zone.size}` : 'Anneau'
    case 'unknown':
      return zone.raw
  }
}
