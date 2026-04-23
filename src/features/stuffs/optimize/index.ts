// Façade publique de l'optimiseur. L'UI ne consomme que ce module.

export type {
  ScoreConfig,
  OptimizeConstraints,
  OptimizeProgress,
  OptimizeDone,
  OptimizeMessage,
  SolutionSlots,
} from './types'
export { buildDamagePreset, type DamageAxis, type DamageElement, type DamagePresetConfig } from './presets'
export { buildSnapshot } from './snapshot'
export type { Snapshot } from './solver'

import type { Snapshot } from './solver'
import type {
  OptimizeConstraints,
  OptimizeDone,
  OptimizeMessage,
  OptimizeProgress,
  SolutionSlots,
} from './types'

/** Handle de run : permet d'annuler et d'attendre le résultat. */
export interface OptimizeRun {
  cancel(): void
  promise: Promise<OptimizeDone>
}

/**
 * Lance l'optimiseur dans un Web Worker dédié. Les messages de progression
 * sont transmis à `onProgress` ; le résultat final est retourné via la promesse.
 *
 * Vite compile automatiquement ce worker via l'import `?worker`.
 */
export function optimizeInWorker(params: {
  snapshot: Snapshot
  constraints: OptimizeConstraints
  initialSlots?: SolutionSlots
  onProgress?: (p: OptimizeProgress) => void
}): OptimizeRun {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

  const promise = new Promise<OptimizeDone>((resolve, reject) => {
    worker.addEventListener('message', (e: MessageEvent<OptimizeMessage>) => {
      const msg = e.data
      if (msg.kind === 'progress') {
        params.onProgress?.(msg)
        return
      }
      if (msg.kind === 'done') {
        resolve(msg)
        worker.terminate()
      }
    })
    worker.addEventListener('error', (e) => {
      reject(e.error ?? new Error(e.message))
      worker.terminate()
    })
    worker.postMessage({
      kind: 'start',
      snapshot: params.snapshot,
      constraints: params.constraints,
      initialSlots: params.initialSlots,
    })
  })

  return {
    cancel() {
      worker.postMessage({ kind: 'stop' })
    },
    promise,
  }
}
