// Wrapper drag-and-drop d'une `ActionRow`. La poignée est le marqueur d'icône
// à gauche (cf. `ActionRow.dragHandleProps`) — pas d'UI supplémentaire, juste
// un cursor grab au hover. La verticalité du tri est imposée côté `StepBlock`
// via le modifier `restrictToVerticalAxis`.

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { ComponentProps, CSSProperties } from 'react'
import { ActionRow } from './ActionRow'

type Props = Omit<ComponentProps<typeof ActionRow>, 'dragHandleProps'> & {
  /** id de l'action (sert de clé dnd-kit). */
  id: string
}

export function SortableActionRow({ id, ...rowProps }: Props) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    // Pendant le drag on remonte le z-index pour éviter que la rangée
    // suivante ne passe par-dessus pendant l'animation.
    zIndex: isDragging ? 20 : undefined,
    opacity: isDragging ? 0.6 : 1,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <ActionRow
        {...rowProps}
        dragHandleProps={{ attributes, listeners, setActivatorNodeRef }}
      />
    </div>
  )
}
