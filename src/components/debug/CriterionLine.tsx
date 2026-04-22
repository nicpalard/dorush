// Ligne de condition pour une section "Conditions" d'une entité Dofus.
// N'affiche rien si le criterion est vide. Sinon montre <label>: <tokens DofusDB>

import { useReadableCriterion } from '@/features/criterions/useReadableCriterion'
import { ReadableCriterion } from './ReadableCriterion'

export function CriterionLine({
  label,
  criterion,
  icon,
  variant = 'default',
}: {
  label: string
  criterion: string | null | undefined
  icon?: string
  variant?: 'default' | 'warning' | 'info'
}) {
  const trimmed = (criterion ?? '').trim()
  const tokens = useReadableCriterion(trimmed || null)

  if (!trimmed) return null

  const tone =
    variant === 'warning'
      ? 'border-blood-500/40 bg-blood-900/15 text-blood-200'
      : variant === 'info'
        ? 'border-arcane-500/40 bg-arcane-500/10 text-arcane-200'
        : 'border-arcane-500/30 bg-ink-800/40 text-white'

  return (
    <div className={`flex items-start gap-3 rounded-sm border px-3 py-2 ${tone}`}>
      {icon && <span className="text-base shrink-0 leading-tight">{icon}</span>}
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50 mr-2">
          {label}
        </span>
        {tokens != null ? (
          <ReadableCriterion tokens={tokens} />
        ) : (
          <span className="italic opacity-60">{trimmed}</span>
        )}
      </div>
    </div>
  )
}
