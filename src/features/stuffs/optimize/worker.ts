// Worker du solveur — protocole minimal.
//
// Reçoit `start` avec un Snapshot pré-construit côté main (Dexie est seulement
// disponible côté UI). Exécute `runOptimize` et poste init / progress / done.
//
// L'annulation se fait via `worker.terminate()` côté main (le solveur tourne
// sync dans un message listener, impossible de le coopérer via postMessage).

import { runOptimize } from './solver'
import type { Snapshot } from './snapshot'
import type { SolutionSlots, SolverMsg } from './types'

interface InMsg {
  kind: 'start'
  snapshot: Snapshot
  initialSlots?: SolutionSlots
}

self.addEventListener('message', (e: MessageEvent<InMsg>) => {
  const msg = e.data
  if (msg.kind !== 'start') return

  // Init : poste la taille du pool par slot.
  const poolSizeBySlot: Record<string, number> = {}
  for (const [slotId, cands] of Object.entries(msg.snapshot.candidatesBySlot)) {
    poolSizeBySlot[slotId] = cands.length
  }
  postOut({ kind: 'init', poolSizeBySlot })

  // Run synchrone — le worker n'a rien d'autre à faire, donc OK.
  const result = runOptimize({
    snapshot: msg.snapshot,
    initialSlots: msg.initialSlots,
    onProgress: (p) => {
      postOut({
        kind: 'progress',
        bestSlots: p.bestSlots,
        bestScore: p.bestScore,
        iteration: p.iteration,
        elapsedMs: p.elapsedMs,
        byslot: p.byslot,
      })
    },
  })
  postOut(result)
})

function postOut(msg: SolverMsg): void {
  ;(self as unknown as Worker).postMessage(msg)
}
