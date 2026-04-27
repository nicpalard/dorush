// Zones Dofus — vocabulaire partagé entre les armes (`items.type.rawZone`)
// et les sorts (`spell-levels.effects[].zoneDescr.shape`). Les deux sources
// encodent la forme de la même façon :
//   - Armes : première lettre d'un mini-DSL ("X1,0,10,1" → lettre 'X')
//   - Sorts : code ASCII sous `shape` (entier, ex. 88 pour 'X')
//
// On unifie tout sur un identifiant sémantique stable (`ZoneShape`), décorrélé
// à la fois du format d'encodage DofusDB et du nom de fichier d'icône. Ça
// rend le code rendu de zone réutilisable sans être lié à un asset précis.
//
// Distribution observée (scan de ~34k spell-levels DofusDB) :
//   P(80)=1260  C(67)=210  ;(59)=72   X(88)=71   a(97)=70
//   A(65)=68    G(71)=35   Q(81)=26   L(76)=24   V(86)=13
//   *(42)=11    O(79)=8    +(43)=8    B(66)=7    F(70)=4
//   l(108)=4   U(85)=3    #(35)=2    T(84)=1     I(73)=1
//
// Les codes sémantiques identifiés sont mappés nommément. Les autres restent
// 'unknown' pour qu'on puisse les compléter au fur et à mesure sans faire
// exploser l'UI.

/**
 * Identifiant sémantique d'une forme de zone.
 *
 * Nommage orienté "ce que ça représente en jeu", pas "la lettre" :
 * ça survit si Ankama renomme un code, et ça rend les consommateurs
 * lisibles (un `case 'cone':` parle mieux qu'un `case 86:`).
 */
export type ZoneShape =
  // Point unique — lettre P (80)
  | 'point'
  // Ligne cardinale — L (76), l (108)
  | 'line'
  // Cercle plein autour de la cible — C (67)
  | 'circle'
  // Croix cardinale/orthogonale autour de la cible — X (88) et '+' (43).
  // Dofus utilise `X` pour la plupart des armes à AoE croix (marteau…) ;
  // `+` apparaît sur quelques sorts mais mappe la même géométrie — on
  // fusionne les deux codes sur une seule shape.
  | 'cross'
  // T-shape (ligne perpendiculaire projetée) — T (84)
  | 't-shape'
  // Demi-cercle / arc devant la cible — U (85), utilisé par la Faux.
  // Visuellement proche du T-shape (perpendiculaire) mais en arc, pas en
  // ligne droite — on garde une shape distincte pour le label.
  | 'half-circle'
  // Cône frontal — V (86)
  | 'cone'
  // Anneau rempli autour de la cible — A (65)
  | 'ring'
  // Anneau vide (pas de centre) / demi-anneau — O (79), a (97)
  | 'ring-hollow'
  // Ligne diagonale — G (71)
  | 'diagonal'
  // Rectangle (zone carrée 2D) — Q (81), B (66)
  | 'rectangle'
  // Étoile (star burst) — * (42). Burst rayonnant autour de la cible, typique
  // de sorts type Effondrement. Ancien nom "all" (Toutes cases) = guess
  // incorrect — l'observation montre que c'est une shape géométrique bornée.
  | 'star'
  // Fourche (fork) — F (70). Sort frontal qui projette une "branche" devant
  // la cible ; taille visible = 1 + param1 DofusDB (voir normalisation côté
  // consommateur, pas fait ici pour garder shapeLabel pur).
  | 'fork'
  // Cercle inversé — I (73). Anneau plein autour de la cible dont la cellule
  // centrale est épargnée. Visuellement : icône `circle` avec ring vif et
  // centre terne (rendu dédié dans `<ZoneIcon>`). Ex : Conjuration Volcanique.
  | 'inverted-circle'
  // Croix diagonale — # (35). Quatre branches sur les diagonales (X-shape),
  // distinct du `cross` orthogonal (+). Confirmé par observation in-game.
  | 'cross-diagonal'
  // Sur le lanceur — ; (59). Sort qui cible/affecte la cellule du lanceur
  // lui-même (buffs de self, téléport, etc.). Pas de zone à proprement
  // parler — on affiche juste le label "Sur soi".
  | 'self'
  // Zones DofusDB dont la sémantique reste inconnue.
  // Le consommateur retombe sur un label textuel / code brut.
  | 'unknown'

/** Dictionnaire ASCII code → shape sémantique. Les codes absents → 'unknown'. */
const CODE_TO_SHAPE: Record<number, ZoneShape> = {
  80: 'point',        // P
  76: 'line',         // L
  108: 'line',        // l (variante lowercase, même sémantique)
  67: 'circle',       // C
  88: 'cross',        // X — armes à AoE croix (marteau, etc.)
  43: 'cross',        // + — idem
  84: 't-shape',      // T
  85: 'half-circle',  // U — Faux (arc devant)
  86: 'cone',         // V
  65: 'ring',         // A
  79: 'ring-hollow',  // O
  97: 'ring-hollow',  // a — variante observée
  71: 'diagonal',     // G
  81: 'rectangle',    // Q
  66: 'rectangle',    // B
  82: 'rectangle',    // R — observé sur Épieu Sismique (AoE rectangle devant)
  42: 'star',            // * — burst étoilé
  70: 'fork',            // F — fourche frontale
  73: 'inverted-circle', // I — anneau autour cible, centre épargné
  35: 'cross-diagonal',  // # — croix diagonale (X-shape)
  59: 'self',            // ; — cellule du lanceur
  // Plus de code TODO pour l'instant — tous vus.
}

/** Convertit un code ASCII (spell-levels zoneDescr.shape) en `ZoneShape`. */
export function shapeFromCode(code: number | undefined | null): ZoneShape {
  if (code == null) return 'unknown'
  return CODE_TO_SHAPE[code] ?? 'unknown'
}

/** Convertit une lettre (premier char du rawZone d'arme) en `ZoneShape`. */
export function shapeFromLetter(letter: string | undefined | null): ZoneShape {
  if (!letter) return 'unknown'
  return shapeFromCode(letter.charCodeAt(0))
}

/**
 * Label FR d'une forme + taille, format long lisible pour tooltip
 * ("Croix de taille 1", "Cône de taille 1", "Mono-cible"…). Si `size` ≤ 0,
 * on omet le suffixe "de taille N" — utile pour les shapes intrinsèquement
 * sans taille (point, all).
 */
export function shapeLabel(shape: ZoneShape, size: number = 0): string {
  const sized = (base: string) => (size > 0 ? `${base} de taille ${size}` : base)
  switch (shape) {
    case 'point':
      return 'Mono-cible'
    case 'line':
      return sized('Ligne')
    case 'circle':
      return sized('Cercle')
    case 'cross':
      return sized('Croix')
    case 't-shape':
      return sized('Perpendiculaire')
    case 'half-circle':
      return sized('Demi-cercle')
    case 'cone':
      return sized('Cône')
    case 'ring':
      return sized('Anneau')
    case 'ring-hollow':
      return sized('Anneau creux')
    case 'diagonal':
      return sized('Diagonale')
    case 'rectangle':
      return sized('Rectangle')
    case 'star':
      return sized('Étoile')
    case 'fork':
      return sized('Fourche')
    case 'inverted-circle':
      return sized('Cercle inversé')
    case 'cross-diagonal':
      return sized('Croix diagonale')
    case 'self':
      return 'Sur soi'
    case 'unknown':
      return 'Zone'
  }
}

/**
 * Clé d'icône (fichier .png dans `src/assets/img/effects/`) associée à
 * une forme — sans extension, sans chemin. Retourne `null` pour les
 * shapes qu'on n'arrive pas à représenter visuellement : le consommateur
 * affichera le label texte seul.
 *
 * Corpus d'icônes disponibles (src/assets/img/effects/) :
 *   circle, cone, cross, crossWithoutCenter, diamond, halfCircle,
 *   horizontalLine, line, lineAway, rectangle, square, star
 *
 * Mapping réfléchi (pas une bijection pure — on fait au mieux) :
 *   point        → square                  (1 case)
 *   line         → line                    (trait horizontal)
 *   circle       → circle
 *   x-cross      → star                    (✕ = 4 branches)
 *   plus-cross   → cross                   (croix orthogonale)
 *   t-shape      → halfCircle              (T projeté)
 *   cone         → cone
 *   ring         → crossWithoutCenter      (anneau = sans centre)
 *   ring-hollow  → crossWithoutCenter      (idem, on n'a qu'un asset)
 *   diagonal     → lineAway                (ligne diagonale)
 *   rectangle    → rectangle
 *   all          → diamondpng              (faute de mieux — zone large)
 */
export type ZoneIconKey =
  | 'square'
  | 'line'
  | 'circle'
  | 'star'
  | 'cross'
  | 'fork'
  | 'halfCircle'
  | 'horizontalLine'
  | 'cone'
  | 'crossWithoutCenter'
  | 'lineAway'
  | 'rectangle'
  | 'diamond'

const SHAPE_TO_ICON: Record<Exclude<ZoneShape, 'unknown'>, ZoneIconKey> = {
  // Mono-cible = icône losange (une seule case visée frontalement).
  // `square` était mal choisi : il évoque une case sur un plan 2D (top-down),
  // alors que Dofus projette la grille en isométrique → la case = un losange.
  point: 'diamond',
  // Ligne projetée vers l'avant — `lineAway` rend mieux la perspective
  // isométrique qu'une ligne plate (`line`).
  line: 'lineAway',
  circle: 'circle',
  cross: 'cross',
  // Bâton : ligne perpendiculaire au bout de la portée — `horizontalLine`
  // rend mieux la ligne droite que `halfCircle` (qui était un fallback).
  't-shape': 'horizontalLine',
  'half-circle': 'halfCircle',
  cone: 'cone',
  ring: 'crossWithoutCenter',
  'ring-hollow': 'crossWithoutCenter',
  diagonal: 'lineAway',
  rectangle: 'rectangle',
  // Étoile (burst rayonnant) — partage l'asset `star` avec `cross-diagonal`,
  // les deux formes ont un contour en X à 4 branches visuellement proche.
  star: 'star',
  // Fourche frontale — icône dédiée (deux branches qui divergent).
  fork: 'fork',
  // Cercle inversé — on réutilise l'asset `circle`, le bi-couleur (ring vif +
  // centre terne) est rendu dans le composant `<ZoneIcon>`.
  'inverted-circle': 'circle',
  // Croix diagonale (X) — `star` est le PNG à 4 branches obliques.
  'cross-diagonal': 'star',
  // Sur soi — visuellement une seule case (celle du lanceur), même asset
  // que `point` (losange isométrique). La distinction se fait au label.
  self: 'diamond',
}

export function shapeIconKey(shape: ZoneShape): ZoneIconKey | null {
  if (shape === 'unknown') return null
  return SHAPE_TO_ICON[shape]
}
