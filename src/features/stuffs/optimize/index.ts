// Façade publique de l'optimiseur — l'UI n'importe que ce module.

export type {
  SolutionSlots,
  BonusVector,
  SlotAlternative,
  SlotScore,
  SlotScores,
  SolverInit,
  SolverProgress,
  SolverDone,
  SolverMsg,
} from './types'

export {
  buildDamageByChar,
  buildTankByChar,
  buildWisdomByChar,
  buildInitiativeByChar,
  PRESETS,
  type DamageAxis,
  type DamageElement,
  type PresetEntry,
} from './presets'

export {
  COMBAT_CAPS,
  createEmptyParams,
  DEFAULT_SEARCH,
  mergeByChar,
  type CharParam,
  type OptimizeParams,
  type PlayerProfile,
  type Preset,
  type SearchParams,
} from './params'

export { buildSnapshot } from './snapshot'
export type { Snapshot, CandidateItem, SetSnapshot } from './snapshot'

export { isImpossibleItem } from './exclude'

import type { Snapshot } from './snapshot'
import type {
  SolutionSlots,
  SolverDone,
  SolverInit,
  SolverMsg,
  SolverProgress,
} from './types'

/** Handle d'un run en cours — annulation propre + promesse du résultat. */
export interface OptimizeRun {
  cancel(): void
  promise: Promise<SolverDone>
}

/**
 * Lance le solveur dans un Web Worker dédié.
 *
 * Annulation : `worker.terminate()` direct (le solveur tourne sync dans le
 * worker, impossible de le coopérer). On résout la promesse avec le dernier
 * `progress` reçu marqué `cancelled: true` pour ne pas laisser l'appelant
 * pendu.
 */
export function optimizeInWorker(opts: {
  snapshot: Snapshot
  initialSlots?: SolutionSlots
  onInit?: (msg: SolverInit) => void
  onProgress?: (msg: SolverProgress) => void
}): OptimizeRun {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let lastProgress: SolverProgress | null = null
  let resolveDone: ((v: SolverDone) => void) | null = null
  let settled = false

  const promise = new Promise<SolverDone>((resolve, reject) => {
    resolveDone = resolve
    worker.addEventListener('message', (e: MessageEvent<SolverMsg>) => {
      const msg = e.data
      if (msg.kind === 'init') {
        opts.onInit?.(msg)
        return
      }
      if (msg.kind === 'progress') {
        lastProgress = msg
        opts.onProgress?.(msg)
        return
      }
      if (msg.kind === 'done') {
        if (settled) return
        settled = true
        resolve(msg)
        worker.terminate()
      }
    })
    worker.addEventListener('error', (e) => {
      if (settled) return
      settled = true
      reject(e.error ?? new Error(e.message))
      worker.terminate()
    })
    worker.postMessage({
      kind: 'start',
      snapshot: opts.snapshot,
      initialSlots: opts.initialSlots,
    })
  })

  return {
    cancel() {
      if (settled) return
      settled = true
      worker.terminate()
      if (resolveDone) {
        resolveDone({
          kind: 'done',
          feasible: false,
          reason: 'Annulé par l\'utilisateur',
          bestSlots: lastProgress?.bestSlots ?? {},
          bestScore: lastProgress?.bestScore ?? 0,
          iteration: lastProgress?.iteration ?? 0,
          elapsedMs: lastProgress?.elapsedMs ?? 0,
          cancelled: true,
          byslot: lastProgress?.byslot,
        })
      }
    },
    promise,
  }
}
