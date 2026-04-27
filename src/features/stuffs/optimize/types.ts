// Types du protocole worker ↔ main pour le solveur de stuff.
//
// Itération 1 : protocole minimal compatible avec greedy puis hill climb.
// Conçu pour la visualisation : `progress` peut être posté à chaque étape
// (placement d'un slot, swap), `done` porte la faisabilité explicite.

import type { StuffSlotId } from '@/features/stuffs/slots'

/** Affectation slot → itemId. Slots vides = clé absente. */
export type SolutionSlots = Partial<Record<StuffSlotId, number>>

/** Vecteur de bonus agrégés par charId DofusDB. */
export type BonusVector = Record<number, number>

/** Une alternative considérée pour un slot — pas retenue mais conservée
 *  dans le top-K pour l'inspection / le swap manuel par l'utilisateur. */
export interface SlotAlternative {
  itemId: number
  /** Score marginal qu'aurait apporté cet item en l'état (au moment de
   *  l'évaluation du slot, contexte = items placés avant). */
  score: number
}

/** Score marginal d'un item dans son slot — la contribution apportée au
 *  score total du build au moment où il a été placé. Sert à afficher un
 *  badge sur chaque cellule + une ligne dans le tooltip.
 *
 *  `alternatives` contient le top-K des candidats considérés pour CE slot
 *  triés par score décroissant. L'item placé est en première position
 *  (= il a le score le plus élevé). Sert au panneau d'inspection / swap
 *  manuel côté UI. */
export interface SlotScore {
  itemId: number
  score: number
  alternatives?: SlotAlternative[]
}

/** Map slot → score marginal de l'item placé. */
export type SlotScores = Partial<Record<StuffSlotId, SlotScore>>

/** Émis une fois au démarrage : taille du pool par slot après filtrage.
 *  Sert à l'UI pour afficher "X candidats considérés sur le slot Y". */
export interface SolverInit {
  kind: 'init'
  poolSizeBySlot: Partial<Record<StuffSlotId, number>>
}

/** Émis périodiquement pendant le run — dernière "meilleure solution" connue.
 *  L'UI met à jour la grille des slots et le score live. */
export interface SolverProgress {
  kind: 'progress'
  bestSlots: SolutionSlots
  bestScore: number
  /** Compteur d'étapes (placements pour greedy, swaps pour hill climb).
   *  Pas un nombre de "nœuds" comme l'ancien B&B — c'est le nombre d'opérations
   *  unitaires du nouveau solveur. */
  iteration: number
  elapsedMs: number
  /** Score marginal par slot : "combien cet item a apporté au score". */
  byslot?: SlotScores
}

/** Émis une fois en fin de run. `feasible: false` si les hard mins ne sont
 *  pas atteints — l'UI affiche `reason` au lieu du résultat. */
export interface SolverDone {
  kind: 'done'
  feasible: boolean
  /** Renseigné quand `feasible: false` — message lisible (ex: "PA insuffisant : 11 < 12 (max possible avec ce pool)"). */
  reason?: string
  bestSlots: SolutionSlots
  bestScore: number
  iteration: number
  elapsedMs: number
  /** True si le solveur a été stoppé (terminate ou time budget). */
  cancelled?: boolean
  /** Score marginal par slot — même chose que dans `progress`, version finale. */
  byslot?: SlotScores
}

export type SolverMsg = SolverInit | SolverProgress | SolverDone
