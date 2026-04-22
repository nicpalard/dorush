import { useRawModal, type RawModalEntry } from '@/features/debug/rawModal'

/**
 * Petit bouton "bug" placé sur n'importe quelle entité. Au clic, ouvre la modale
 * globale qui affiche le JSON brut (raw payload + entité complète).
 */
export function RawButton({
  title,
  subtitle,
  data,
  size = 'sm',
  className = '',
}: RawModalEntry & {
  size?: 'xs' | 'sm' | 'md'
  className?: string
}) {
  const open = useRawModal((s) => s.open)
  const sizeCls = size === 'xs' ? 'h-5 w-5 text-[10px]' : size === 'md' ? 'h-7 w-7 text-sm' : 'h-6 w-6 text-xs'
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        open({ title, subtitle, data })
      }}
      className={`inline-flex items-center justify-center rounded-full border border-arcane-500/40 bg-ink-900/70 hover:border-gold-400 hover:text-gold-300 text-white/60 transition-all ${sizeCls} ${className}`}
      title="Voir le raw payload DofusDB"
      aria-label="Voir le raw payload DofusDB"
    >
      🐛
    </button>
  )
}
