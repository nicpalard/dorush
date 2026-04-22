// Petit wrapper pour afficher un criterion string (ex: "CP<12|CM<6") avec
// résolution via l'API DofusDB /criterion. Tant que la résolution n'est pas
// arrivée, on affiche le string brut en italique.

import { useReadableCriterion } from '@/features/criterions/useReadableCriterion'
import { ReadableCriterion } from './ReadableCriterion'

export function DropCriterion({
  criterion,
  className = '',
}: {
  criterion: string
  className?: string
}) {
  const tokens = useReadableCriterion(criterion)
  if (tokens == null) {
    return <span className={`italic opacity-60 ${className}`}>{criterion}</span>
  }
  return <ReadableCriterion tokens={tokens} className={className} />
}
