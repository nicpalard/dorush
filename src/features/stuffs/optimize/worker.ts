// Worker d'optimisation — reçoit un Snapshot déjà préparé côté main,
// exécute le B&B et poste les messages de progression / fin.
//
// Pourquoi snapshot côté main : Dexie est côté UI et nos données sont déjà
// en mémoire. On évite de dupliquer la connexion IndexedDB dans le worker.

import { runOptimize } from './solver'
import type { Snapshot } from './solver'
import type { OptimizeConstraints, OptimizeMessage, SolutionSlots } from './types'

type InMsg =
  | {
      kind: 'start'
      snapshot: Snapshot
      constraints: OptimizeConstraints
      initialSlots?: SolutionSlots
    }
  | { kind: 'stop' }

let cancelled = false

self.addEventListener('message', (e: MessageEvent<InMsg>) => {
  const msg = e.data
  if (msg.kind === 'stop') {
    cancelled = true
    return
  }
  if (msg.kind !== 'start') return
  cancelled = false

  const result = runOptimize({
    snapshot: msg.snapshot,
    constraints: msg.constraints,
    initialSlots: msg.initialSlots,
    onProgress: (p) => {
      postOut(p)
    },
    isCancelled: () => cancelled,
  })
  postOut(result)
})

function postOut(msg: OptimizeMessage) {
  (self as unknown as Worker).postMessage(msg)
}
