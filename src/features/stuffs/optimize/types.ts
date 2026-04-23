// Types partagés par l'optimiseur de stuff.
//
// Un ScoreConfig décrit une fonction de score linéaire : Σ weight_i × bonus[charId_i].
// C'est volontairement générique — les presets (damage, tank, soutien…) se
// contentent de fournir des poids différents.

import type { StuffSlotId } from '@/features/stuffs/slots'

export interface ScoreConfig {
  /** Poids par characteristic DofusDB id. Les charIds absents valent 0. */
  weights: Record<number, number>
  /** Libellé humain pour l'UI. */
  label?: string
}

export interface OptimizeConstraints {
  /** Niveau max des items candidats (borne supérieure). */
  maxLevel: number
  /** PA/PM/PO minimum exigés — rejette les stuffs qui n'atteignent pas la cible. */
  minPa?: number
  minPm?: number
  minPo?: number
  /**
   * Slots à conserver tels quels. Le solveur ne touche pas à ces slots et
   * prend en compte leurs bonus dans le score.
   */
  lockedSlots?: StuffSlotId[]
  /**
   * Taille de beam (top-K items par slot conservés après filtrage Pareto).
   * Plus c'est grand, plus c'est exhaustif — mais plus c'est lent.
   * Default 30.
   */
  beamPerSlot?: number
  /**
   * Budget temps en ms. L'algo s'arrête et retourne la meilleure solution
   * trouvée quand dépassé. 0 = illimité. Default 0.
   */
  timeBudgetMs?: number
}

/**
 * Une solution partielle ou complète : map slot → itemId.
 */
export type SolutionSlots = Partial<Record<StuffSlotId, number>>

export interface OptimizeProgress {
  kind: 'progress'
  /** Nombre de nœuds B&B explorés. */
  nodes: number
  /** Meilleur score trouvé jusque-là. */
  bestScore: number
  bestSlots: SolutionSlots
  /** ms écoulées. */
  elapsedMs: number
}

export interface OptimizeDone {
  kind: 'done'
  bestScore: number
  bestSlots: SolutionSlots
  nodes: number
  elapsedMs: number
  /** True si on a atteint la borne de temps et arrêté sans épuiser l'arbre. */
  timedOut: boolean
}

export type OptimizeMessage = OptimizeProgress | OptimizeDone
