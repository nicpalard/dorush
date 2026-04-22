// Types + helper pour merger steps et milestones d'une route en un tableau
// ordonné "timeline" prêt à être rendu.

import type { Milestone, Step } from '@/db/schema'

export type TimelineItem =
  | ({ kind: 'step' } & Step)
  | ({ kind: 'milestone' } & Milestone)

/** Merge steps + milestones d'une même route triés par `order`. */
export function buildTimeline(
  steps: Step[] | undefined,
  milestones: Milestone[] | undefined,
): TimelineItem[] {
  const items: TimelineItem[] = [
    ...(steps ?? []).map((s): TimelineItem => ({ kind: 'step', ...s })),
    ...(milestones ?? []).map((m): TimelineItem => ({ kind: 'milestone', ...m })),
  ]
  items.sort((a, b) => a.order - b.order)
  return items
}
