// CRUD des routes + steps + actions dans le nouveau modèle v14.
//
// Hiérarchie :
//   Route → Step[] → Action[]
// Chaque niveau a son propre lifecycle. Les updates touchent toujours
// aussi `updatedAt` sur la route parente pour que la liste "récents" soit
// cohérente.

import {
  db,
  type Milestone,
  type RouteAttempt,
  type RushRoute,
  type Step,
  type StepAction,
  type StepActionInput,
  type StepResource,
} from '@/db/schema'

function uid() {
  return crypto.randomUUID()
}

// ---------- Route ----------

export async function createRoute(input: {
  name: string
  description?: string
  targetLevelStart?: number
  targetLevelEnd?: number
  tags?: string[]
}): Promise<string> {
  const now = Date.now()
  const route: RushRoute = {
    id: uid(),
    name: input.name,
    description: input.description,
    targetLevelStart: input.targetLevelStart,
    targetLevelEnd: input.targetLevelEnd,
    tags: input.tags ?? [],
    attempts: [],
    createdAt: now,
    updatedAt: now,
  }
  await db.routes.put(route)
  return route.id
}

export async function updateRoute(id: string, patch: Partial<RushRoute>) {
  await db.routes.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteRoute(id: string) {
  await db.transaction('rw', db.routes, db.steps, db.milestones, async () => {
    await db.steps.where('routeId').equals(id).delete()
    await db.milestones.where('routeId').equals(id).delete()
    await db.routes.delete(id)
  })
}

/**
 * Ajoute un attempt (un run tenté) à la route. Met à jour `bestTimeMs`
 * si ce run est le meilleur.
 */
export async function logRouteAttempt(
  routeId: string,
  attempt: Omit<RouteAttempt, 'id'>,
): Promise<void> {
  const route = await db.routes.get(routeId)
  if (!route) return
  const entry: RouteAttempt = { id: uid(), ...attempt }
  const attempts = [...(route.attempts ?? []), entry]
  const bestTimeMs =
    route.bestTimeMs == null || entry.durationMs < route.bestTimeMs
      ? entry.durationMs
      : route.bestTimeMs
  await updateRoute(routeId, { attempts, bestTimeMs })
}

export async function removeRouteAttempt(
  routeId: string,
  attemptId: string,
): Promise<void> {
  const route = await db.routes.get(routeId)
  if (!route) return
  const attempts = (route.attempts ?? []).filter((a) => a.id !== attemptId)
  // Recalcule le meilleur temps si on vient de retirer celui-là
  const bestTimeMs =
    attempts.length === 0
      ? undefined
      : Math.min(...attempts.map((a) => a.durationMs))
  await updateRoute(routeId, { attempts, bestTimeMs })
}

// ---------- Step ----------

export async function createStep(input: {
  routeId: string
  title: string
  description?: string
  estimatedLevelStart?: number
  estimatedLevelEnd?: number
}): Promise<string> {
  const now = Date.now()
  // Prochain order = max(step.order, milestone.order) + 1 pour ne pas collider
  // avec les milestones de la même route sur la timeline.
  const nextOrder = await nextTimelineOrder(input.routeId)
  const step: Step = {
    id: uid(),
    routeId: input.routeId,
    order: nextOrder,
    title: input.title,
    description: input.description,
    estimatedLevelStart: input.estimatedLevelStart,
    estimatedLevelEnd: input.estimatedLevelEnd,
    actions: [],
    resources: [],
    createdAt: now,
    updatedAt: now,
    done: false,
  }
  await db.steps.put(step)
  await updateRoute(input.routeId, {})
  return step.id
}

export async function updateStep(id: string, patch: Partial<Step>) {
  const now = Date.now()
  await db.steps.update(id, { ...patch, updatedAt: now })
  const step = await db.steps.get(id)
  if (!step) return

  // Auto-propagation : le niveau de sortie d'une étape devient le niveau
  // d'entrée de l'étape suivante sur la timeline. Évite la ressaisie.
  if ('estimatedLevelEnd' in patch && patch.estimatedLevelEnd != null) {
    const candidates = await db.steps
      .where('routeId')
      .equals(step.routeId)
      .toArray()
    const nextStep = candidates
      .filter((s) => s.order > step.order)
      .sort((a, b) => a.order - b.order)[0]
    if (nextStep && nextStep.estimatedLevelStart !== patch.estimatedLevelEnd) {
      await db.steps.update(nextStep.id, {
        estimatedLevelStart: patch.estimatedLevelEnd,
        updatedAt: now,
      })
    }
  }

  await updateRoute(step.routeId, {})
}

export async function deleteStep(id: string) {
  const step = await db.steps.get(id)
  if (!step) return
  await db.steps.delete(id)
  await updateRoute(step.routeId, {})
}

export async function reorderSteps(routeId: string, orderedIds: string[]) {
  await db.transaction('rw', db.steps, db.routes, async () => {
    await Promise.all(
      orderedIds.map((id, idx) =>
        db.steps.update(id, { order: idx, updatedAt: Date.now() }),
      ),
    )
    await db.routes.update(routeId, { updatedAt: Date.now() })
  })
}

// ---------- Milestone ----------

/**
 * Crée un milestone sur la timeline de la route. Par défaut ajouté en fin de
 * timeline (order = max(step.order, milestone.order) + 1 sur la route).
 */
export async function createMilestone(input: {
  routeId: string
  label: string
  targetLevel?: number
  description?: string
  /** Si fourni, override l'`order` calculé — utile pour insérer au milieu. */
  order?: number
}): Promise<string> {
  const now = Date.now()
  const order =
    input.order != null
      ? input.order
      : (await nextTimelineOrder(input.routeId))
  const milestone: Milestone = {
    id: uid(),
    routeId: input.routeId,
    order,
    label: input.label,
    targetLevel: input.targetLevel,
    description: input.description,
    createdAt: now,
    updatedAt: now,
  }
  await db.milestones.put(milestone)
  await updateRoute(input.routeId, {})
  return milestone.id
}

export async function updateMilestone(id: string, patch: Partial<Milestone>) {
  await db.milestones.update(id, { ...patch, updatedAt: Date.now() })
  const m = await db.milestones.get(id)
  if (m) await updateRoute(m.routeId, {})
}

export async function deleteMilestone(id: string) {
  const m = await db.milestones.get(id)
  if (!m) return
  await db.milestones.delete(id)
  await updateRoute(m.routeId, {})
}

/**
 * Réordonne l'ensemble de la timeline (steps + milestones mélangés) en
 * reprojetant un ordre entier séquentiel. On accepte en entrée une liste
 * typée pour ne pas mélanger les deux collections dans le code appelant.
 */
export async function reorderTimeline(
  routeId: string,
  orderedItems: Array<{ kind: 'step' | 'milestone'; id: string }>,
): Promise<void> {
  await db.transaction('rw', db.steps, db.milestones, db.routes, async () => {
    const now = Date.now()
    await Promise.all(
      orderedItems.map((it, idx) => {
        if (it.kind === 'step') {
          return db.steps.update(it.id, { order: idx, updatedAt: now })
        }
        return db.milestones.update(it.id, { order: idx, updatedAt: now })
      }),
    )
    await db.routes.update(routeId, { updatedAt: now })
  })
}

/** Retourne le prochain `order` libre à la fin de la timeline d'une route. */
async function nextTimelineOrder(routeId: string): Promise<number> {
  const [stepMax, milestoneMax] = await Promise.all([
    db.steps.where('routeId').equals(routeId).reverse().sortBy('order'),
    db.milestones.where('routeId').equals(routeId).reverse().sortBy('order'),
  ])
  const a = stepMax[0]?.order ?? -1
  const b = milestoneMax[0]?.order ?? -1
  return Math.max(a, b) + 1
}

// ---------- StepAction ----------

/**
 * Ajoute une action à la fin de la liste d'actions d'une étape.
 * Génère automatiquement un `id` pour l'action.
 */
export async function addAction(
  stepId: string,
  action: StepActionInput,
): Promise<string> {
  const step = await db.steps.get(stepId)
  if (!step) throw new Error(`Step ${stepId} introuvable`)
  const id = uid()
  const next = { id, ...action } as StepAction
  const actions = [...step.actions, next]
  await updateStep(stepId, { actions })
  return id
}

/**
 * Insère une action à la position `index` (0 = avant la première). Index
 * clampé sur [0, length] — au-delà = append.
 */
export async function addActionAt(
  stepId: string,
  action: StepActionInput,
  index: number,
): Promise<string> {
  const step = await db.steps.get(stepId)
  if (!step) throw new Error(`Step ${stepId} introuvable`)
  const id = uid()
  const next = { id, ...action } as StepAction
  const i = Math.max(0, Math.min(index, step.actions.length))
  const actions = [...step.actions.slice(0, i), next, ...step.actions.slice(i)]
  await updateStep(stepId, { actions })
  return id
}

/**
 * Met à jour une action par `id`. Le patch remplace les champs fournis.
 * On préserve l'id et le kind (le kind est figé à la création — si tu veux
 * changer de kind, supprime et recrée).
 */
export async function updateAction(
  stepId: string,
  actionId: string,
  patch: Partial<StepAction>,
): Promise<void> {
  const step = await db.steps.get(stepId)
  if (!step) return
  const actions = step.actions.map((a) =>
    a.id === actionId ? ({ ...a, ...patch, id: a.id, kind: a.kind } as StepAction) : a,
  )
  await updateStep(stepId, { actions })
}

export async function removeAction(stepId: string, actionId: string): Promise<void> {
  const step = await db.steps.get(stepId)
  if (!step) return
  const actions = step.actions.filter((a) => a.id !== actionId)
  await updateStep(stepId, { actions })
}

/** Réordonne les actions d'une étape (drag-and-drop côté UI). */
export async function reorderActions(stepId: string, orderedIds: string[]): Promise<void> {
  const step = await db.steps.get(stepId)
  if (!step) return
  const byId = new Map(step.actions.map((a) => [a.id, a]))
  const actions = orderedIds
    .map((id) => byId.get(id))
    .filter((x): x is StepAction => x != null)
  await updateStep(stepId, { actions })
}

// ---------- StepResource (inchangé) ----------

export async function addResource(
  stepId: string,
  res: Omit<StepResource, 'id'>,
): Promise<void> {
  const step = await db.steps.get(stepId)
  if (!step) return
  const resources = [...step.resources, { ...res, id: uid() }]
  await updateStep(stepId, { resources })
}

export async function removeResource(stepId: string, resourceId: string): Promise<void> {
  const step = await db.steps.get(stepId)
  if (!step) return
  await updateStep(stepId, {
    resources: step.resources.filter((r) => r.id !== resourceId),
  })
}
