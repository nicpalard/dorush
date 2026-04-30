// Modèle canonique de configuration de l'auto-générateur de stuff.
//
// Conception : les paramètres sont la SOURCE DE VÉRITÉ. Les presets ne sont
// que du sucre — chacun pond un `Partial<OptimizeParams>` que l'UI applique
// au form courant. L'utilisateur peut ensuite ajuster slider par slider.
//
// `byChar` est uniforme : poids (signé, contribution au score linéaire) +
// min strict (hard constraint, le solveur rejette les builds qui n'atteignent
// pas). PA/PM/PO/Sagesse sont juste des charIds parmi d'autres — pas de champs
// spéciaux comme dans l'ancienne API.

import type { StuffSlotId } from '@/features/stuffs/slots'

/** Configuration par caractéristique (charId DofusDB). */
export interface CharParam {
  /**
   * Poids dans le score linéaire (signé). Le score d'un build = Σ w[c] × bonus[c].
   * Range UI : [-5, +10]. 0 = la stat n'entre pas dans le score (ignorée).
   * Négatif = on cherche à éviter (rare, ex: `-Initiative` en stratégie spécifique).
   */
  weight?: number
  /**
   * Plancher strict (hard constraint). Le solveur exige que le total
   * (base + parcho + altération + items + panoplies) atteigne cette valeur.
   * Si infaisable → le solveur retourne "infaisable" + raison.
   *
   * Exemples typiques :
   *   - charId 1 (PA) min = 12
   *   - charId 23 (PM) min = 6
   *   - charId 12 (Sagesse) min = 200 (farming XP)
   */
  min?: number
}

/** Caps "naturels" en combat — score capé pour ne pas récompenser l'overshoot.
 *
 *   PA = 12, PM = 6, PO = 6 (au-delà = inutile in-game).
 *   CC% = 95 (au-delà inutile : ~5% d'échec critique permanent en Dofus,
 *     donc 95% = max effectif en pratique).
 *
 *  L'item peut rester compétitif via ses autres stats : on ne rejette pas,
 *  on plafonne juste sa contribution sur la carac saturée.
 *  Codé en constante (canonique Dofus, pas configurable). */
export const COMBAT_CAPS: Readonly<Record<number, number>> = {
  1:  12, // PA
  23: 6,  // PM
  19: 6,  // PO
  18: 95, // CC% — au-delà = waste (échec critique)
}

export interface OptimizeParams {
  /**
   * Configuration par caractéristique. Clés absentes = aucun effet (poids 0,
   * pas de min). On itère le set des clés présentes pour construire le score
   * et la liste des hard constraints.
   */
  byChar: Record<number, CharParam>

  /** Niveau max des items candidats (filtre dur du pool). */
  maxLevel: number

  /** Slots à conserver tels quels — le solveur ne touche pas à ces slots
   *  et leur bonus est sommé dans le score / les contraintes. */
  lockedSlots: StuffSlotId[]

  /** Altération de forgemagie active (+1 PA / +1 PM / +1 PO).
   *  Comportement typique d'un stuff forgé au max — actif par défaut. */
  alterationEnabled: boolean

  /**
   * Capital déjà investi par le joueur (base + parcho), par charId.
   * Sert à :
   *   - Évaluer correctement les criterions (`Cs>X` etc.) qui regardent
   *     le total et pas seulement les items
   *   - Calculer les hard mins (un min Sagesse=200 est satisfait par un
   *     perso qui a 150 base + 50 d'items, etc.)
   */
  baseStats: Record<number, number>

  /**
   * Réglages d'intensité de la recherche. Plus large/profond = meilleur
   * résultat mais plus lent. Valeurs par défaut : compromis vitesse/qualité.
   */
  search: SearchParams

  /**
   * Profil joueur — alimente les criterions `PG` (classe), `PS` (sexe),
   * `Ps` (alignement), `Pa` (niv. align.), `PE` (abo), `PJ` (métiers).
   * Sans ces données, les criterions associés retournent `unknown` et leur
   * traitement dépend du mode (cf. `strictCriterions`).
   */
  playerProfile?: PlayerProfile

  /**
   * Mode strict des criterions : si `true`, tout criterion qui retourne
   * `unknown` (= prefix non géré, ou state runtime non inférable comme
   * `PO`/`Qa`/`HS`) est traité comme `failed` → l'item est exclu.
   * Garantie que le solveur ne propose que des items où on a pu vérifier
   * 100% des criterions. Default `true` (sécurité par défaut).
   */
  strictCriterions: boolean
}

export interface PlayerProfile {
  breedId?: number
  sex?: 0 | 1
  alignmentSide?: 0 | 1 | 2 | 3
  alignmentLevel?: number
  subscribed?: boolean
  jobLevels?: Record<number, number>
}

export interface SearchParams {
  /** Beam search : nb de partials conservés à chaque slot. K=1 = greedy pur,
   *  K=10 défaut, K≥30 = exhaustif modéré. Coût quasi linéaire. */
  beamWidth: number
  /** Multi-swap : top-K candidats par slot considérés en 2/3-swap (un item
   *  peut être 6e en intrinsèque mais devenir #1 en complétant une pano).
   *  Coût combinatoire (K^swapSize). */
  multiSwapTopK: number
  /** Hill climb : nb max de passes avant abandon. Le hill climb converge
   *  généralement en 2-4 passes ; cette borne est anti-boucle. */
  hillClimbMaxPasses: number
}

export const DEFAULT_SEARCH: Readonly<SearchParams> = {
  beamWidth: 10,
  multiSwapTopK: 5,
  hillClimbMaxPasses: 20,
}

/**
 * Définition d'un preset. `build` reçoit l'état actuel du form et retourne
 * un `Partial<OptimizeParams>` à fusionner par-dessus (pour préserver les
 * settings transverses comme `maxLevel`, `lockedSlots`, `baseStats`).
 *
 * Les presets paramétriques (ex: damage avec choix d'élément/axe) prennent
 * leur config via une closure — la modale UI rend leur sous-form au-dessus
 * du form principal. Pas de schéma générique pour rester simple.
 */
export interface Preset {
  id: string
  label: string
  description?: string
  /** Construit un patch byChar à fusionner. */
  buildByChar: () => Record<number, CharParam>
}

/** Fusionne deux maps `byChar`. Les valeurs de `b` overrident `a` carac
 *  par carac (pas de merge profond — un carac dans `b` remplace entièrement
 *  l'entrée correspondante dans `a`). */
export function mergeByChar(
  a: Record<number, CharParam>,
  b: Record<number, CharParam>,
): Record<number, CharParam> {
  return { ...a, ...b }
}

/** Crée un OptimizeParams vierge avec les défauts standards. */
export function createEmptyParams(opts?: {
  maxLevel?: number
  lockedSlots?: StuffSlotId[]
  alterationEnabled?: boolean
  baseStats?: Record<number, number>
}): OptimizeParams {
  return {
    byChar: {},
    maxLevel: opts?.maxLevel ?? 200,
    lockedSlots: opts?.lockedSlots ?? [],
    alterationEnabled: opts?.alterationEnabled ?? true,
    baseStats: opts?.baseStats ?? {},
    search: { ...DEFAULT_SEARCH },
    strictCriterions: true,
  }
}
