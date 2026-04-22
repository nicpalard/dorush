import { useEffect } from 'react'
import { useRawModal } from '@/features/debug/rawModal'

export function RawModal() {
  const entry = useRawModal((s) => s.entry)
  const close = useRawModal((s) => s.close)

  useEffect(() => {
    if (!entry) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [entry, close])

  if (!entry) return null

  const copy = () => {
    void navigator.clipboard.writeText(JSON.stringify(entry.data, null, 2))
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 backdrop-blur-sm p-4 animate-fade-in-up"
      onClick={close}
    >
      <div
        className="panel-parchment w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              Raw payload DofusDB
            </div>
            <h2 className="heading-dofus text-xl mt-1 truncate">{entry.title}</h2>
            {entry.subtitle && (
              <p className="text-xs text-white/60 mt-0.5 truncate font-mono">{entry.subtitle}</p>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            <button className="btn-ghost text-xs" onClick={copy}>📋 Copier</button>
            <button className="btn-ghost text-xs" onClick={close}>✕ Fermer</button>
          </div>
        </header>
        <div className="overflow-auto px-6 py-4">
          <pre className="text-[11px] font-mono leading-snug text-white/85 whitespace-pre-wrap break-all">
{JSON.stringify(entry.data, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  )
}
