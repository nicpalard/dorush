// Popover affichant les top-K candidats considérés par le solveur pour un
// slot donné, avec leurs scores marginaux. Permet à l'utilisateur de
// "swap" manuellement vers un autre item — utile pour débugger l'algo et
// affiner les choix.
//
// Affiché par-dessus la grille de slots (portal), positionné à côté du slot
// cliqué. Click outside ou Esc pour fermer. Item courant (= choix algo)
// surligné en gold.

import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import type { SlotAlternative } from '@/features/stuffs/optimize'
import { useSlotLabels } from '@/features/stuffs/slotLabels'
import type { StuffSlotId } from '@/features/stuffs/slots'

interface Props {
  slotId: StuffSlotId
  alternatives: SlotAlternative[]
  /** Item actuellement choisi pour ce slot (highlight + premier de liste). */
  currentItemId: number | null | undefined
  /** Rect du déclencheur (cellule slot) — pour positionner le popover à côté. */
  anchorRect: DOMRect
  onSelect: (itemId: number) => void
  onClose: () => void
}

const POPOVER_WIDTH = 320

export function SlotAlternativesPopover({
  slotId,
  alternatives,
  currentItemId,
  anchorRect,
  onSelect,
  onClose,
}: Props) {
  const slotLabels = useSlotLabels()
  const slotLabel = slotLabels[slotId] ?? slotId
  const containerRef = useRef<HTMLDivElement>(null)

  const itemIds = useMemo(() => alternatives.map((a) => a.itemId), [alternatives])
  const items = useLiveQuery(
    () => (itemIds.length ? db.items.where('id').anyOf(itemIds).toArray() : []),
    [itemIds.join(',')],
    [],
  )
  const itemsById = useMemo(() => {
    const m = new Map<number, { id: number; name?: string; img?: string; level?: number }>()
    for (const it of items ?? []) m.set(it.id, it)
    return m
  }, [items])

  // Position : à droite du slot par défaut, recalée à gauche si débord.
  const pos = useMemo(() => {
    const margin = 8
    const estimatedHeight = Math.min(440, 70 + alternatives.length * 44)
    let x = anchorRect.right + margin
    let y = anchorRect.top
    if (x + POPOVER_WIDTH > window.innerWidth) {
      x = anchorRect.left - POPOVER_WIDTH - margin
    }
    if (x < margin) x = margin
    if (y + estimatedHeight > window.innerHeight) {
      y = Math.max(margin, window.innerHeight - estimatedHeight - margin)
    }
    return { x, y }
  }, [anchorRect, alternatives.length])

  // Esc + click outside.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onMouseDown = (e: MouseEvent) => {
      if (!containerRef.current) return
      if (containerRef.current.contains(e.target as Node)) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onMouseDown)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={containerRef}
      className="fixed z-[200] rounded-sm border border-arcane-500/50 bg-ink-950/95 backdrop-blur-sm shadow-[0_4px_20px_rgba(0,0,0,0.7)] overflow-hidden flex flex-col animate-fade-in-up"
      style={{ left: pos.x, top: pos.y, width: POPOVER_WIDTH, maxHeight: '70vh' }}
    >
      <header className="px-3 py-2 border-b border-arcane-500/30 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-[9px] uppercase tracking-[0.25em] text-arcane-300/80">
            Alternatives
          </div>
          <div className="text-sm font-display text-gold-100 truncate">
            {slotLabel}
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-white/40 hover:text-white text-xs px-1"
          title="Fermer (Esc)"
          aria-label="Fermer"
        >
          ✕
        </button>
      </header>

      <div className="overflow-auto flex-1 divide-y divide-arcane-500/15">
        {alternatives.length === 0 ? (
          <div className="p-4 text-xs text-white/40 italic">
            Aucune alternative disponible pour ce slot.
          </div>
        ) : (
          alternatives.map((alt, idx) => {
            const item = itemsById.get(alt.itemId)
            const isCurrent = alt.itemId === currentItemId
            return (
              <button
                key={alt.itemId}
                type="button"
                onClick={() => {
                  onSelect(alt.itemId)
                  onClose()
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                  isCurrent
                    ? 'bg-gold-500/15 hover:bg-gold-500/25'
                    : 'hover:bg-ink-800/60'
                }`}
              >
                <div className="text-[10px] font-mono text-white/30 tabular-nums w-5 text-right shrink-0">
                  {idx + 1}
                </div>
                <div className="h-9 w-9 shrink-0 rounded-sm overflow-hidden bg-ink-900/80 border border-arcane-500/30 flex items-center justify-center">
                  {item?.img ? (
                    <img src={item.img} alt="" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-base opacity-30">⋯</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`text-[12px] truncate ${isCurrent ? 'text-gold-100 font-semibold' : 'text-white/85'}`}>
                      {item?.name ?? `Item #${alt.itemId}`}
                    </span>
                    {isCurrent && (
                      <span
                        className="text-[8px] font-mono uppercase tracking-wider text-gold-300 shrink-0"
                        title="Choix actuel"
                      >
                        ✓ Actuel
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-white/45">
                    Lv {item?.level ?? '?'}
                  </div>
                </div>
                <div
                  className={`text-[11px] font-mono tabular-nums shrink-0 ${
                    alt.score >= 0 ? 'text-moss-300' : 'text-blood-300'
                  }`}
                  title="Score marginal"
                >
                  {alt.score >= 0 ? '+' : ''}
                  {Math.round(alt.score).toLocaleString('fr-FR')}
                </div>
              </button>
            )
          })
        )}
      </div>
    </div>,
    document.body,
  )
}
