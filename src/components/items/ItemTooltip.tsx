import { useMemo, useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item } from '@/db/schema'
import { formatItemEffects, type RawItemEffect } from '@/features/items/effects'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { useReadableCriterion } from '@/features/criterions/useReadableCriterion'
import { ReadableCriterion } from '@/components/debug/ReadableCriterion'

/**
 * Bloc d'info visuel façon tooltip DofusDB : titre + niveau, liste d'effets
 * avec icônes + ranges (ex "301 à 400 Vitalité"), nom de panoplie, catégorie,
 * poids, prix, description.
 */
export function ItemTooltip({ item }: { item: Item }) {
  const raw = item.raw as Record<string, unknown>
  const rawEffects = (raw.effects as RawItemEffect[] | undefined) ?? []
  const criterions = (raw.criterions as string | undefined) ?? ''
  const criterionsTarget = (raw.criterionsTarget as string | undefined) ?? ''

  const effectsRef = useLiveQuery(() => db.effects.toArray(), [], [])
  const charsRef = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const itemSet = useLiveQuery(
    () => (item.itemSetId != null ? db.itemSets.get(item.itemSetId) : undefined),
    [item.itemSetId],
  )

  const effectsById = useMemo(
    () => new Map((effectsRef ?? []).map((e) => [e.id, e])),
    [effectsRef],
  )
  const charsById = useMemo(
    () => new Map((charsRef ?? []).map((c) => [c.id, c])),
    [charsRef],
  )
  const formatted = useMemo(
    () =>
      formatItemEffects(rawEffects, effectsById, charsById).filter(
        // On masque les effets à ±0 (valeurs placeholder ou effets neutralisés) :
        // un tooltip qui affiche "+0 Vitalité" pollue plus qu'il n'informe.
        (e) => e.numericValue !== 0,
      ),
    [rawEffects, effectsById, charsById],
  )

  return (
    <div className="w-[320px] rounded-sm border border-arcane-500/40 bg-ink-900/95 backdrop-blur-sm shadow-xl p-4 text-sm">
      {/* Titre + icône */}
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-display font-bold text-white text-base leading-tight">
            {item.name ?? `Item #${item.id}`}
          </div>
          <div className="text-white/60 text-xs mt-0.5">
            Niveau {item.level ?? '?'}
          </div>
        </div>
        {item.img && (
          <div className="h-14 w-14 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/30 flex items-center justify-center">
            <img src={item.img} alt="" className="w-full h-full object-contain" />
          </div>
        )}
      </div>

      {/* Effets — PA/PM/Invocations/Portée mis en avant, ce sont les stats
          rares qui font le stuff et qu'on ne veut pas rater d'un coup d'œil. */}
      {formatted.length > 0 && (
        <div className="mt-3">
          <div className="text-white font-semibold text-[13px] mb-1.5">Effets</div>
          <ul className="space-y-1">
            {formatted.map((e, i) => {
              const icon = getCharacteristicIcon(e.characteristicId)
              const isKeyStat =
                e.characteristicId === 1  || // PA
                e.characteristicId === 23 || // PM
                e.characteristicId === 26 || // Invocations
                e.characteristicId === 19    // Portée
              return (
                <li
                  key={i}
                  className={`flex items-center gap-2 text-[13px] ${
                    isKeyStat
                      ? 'font-bold text-gold-200'
                      : e.isPositive
                        ? 'text-white/90'
                        : 'text-blood-400 font-semibold'
                  }`}
                >
                  {icon ? (
                    <img src={icon} alt="" className="h-4 w-4 shrink-0 object-contain" />
                  ) : (
                    <span className="h-4 w-4 shrink-0 rounded-sm bg-ink-800 border border-arcane-500/30" />
                  )}
                  <span>{e.rendered}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {/* Panoplie */}
      {itemSet && (
        <div className="mt-3 text-gold-300 font-display text-[13px]">
          {itemSet.name}
        </div>
      )}

      {/* Conditions d'équipement */}
      {(criterions.trim() || criterionsTarget.trim()) && (
        <div className="mt-3 pt-3 border-t border-arcane-500/20">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-gold-400 mb-2">
            Conditions
          </div>
          <ul className="space-y-1.5">
            {criterions.trim() && (
              <CriterionItem
                kind="usage"
                criterion={criterions}
              />
            )}
            {criterionsTarget.trim() && (
              <CriterionItem
                kind="target"
                criterion={criterionsTarget}
              />
            )}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * Une ligne de condition dans le tooltip. Rendu compact avec :
 *   - une barre verticale colorée à gauche (orange = usage, bleu = cible)
 *   - un mini label "usage" / "cible"
 *   - les tokens lisibles à droite
 * Pas de cadre complet, ça allège le tooltip.
 */
function CriterionItem({
  kind,
  criterion,
}: {
  kind: 'usage' | 'target'
  criterion: string
}) {
  const tokens = useReadableCriterion(criterion.trim() || null)
  const accent =
    kind === 'usage'
      ? 'border-blood-500/70'
      : 'border-arcane-500/70'

  return (
    <li className={`border-l-2 pl-2.5 py-0.5 ${accent}`}>
      <span className="text-[12px] leading-snug text-white/85">
        {tokens != null ? (
          <ReadableCriterion tokens={tokens} />
        ) : (
          <span className="italic opacity-60 font-mono">{criterion}</span>
        )}
      </span>
    </li>
  )
}

/**
 * Wrapper hover : enveloppe n'importe quel enfant et affiche le tooltip
 * d'item en portal au-dessus. Le tooltip est positionné près du curseur,
 * recalé pour rester dans le viewport.
 */
export function ItemHoverCard({
  itemId,
  children,
  disabled,
}: {
  itemId: number | null | undefined
  children: React.ReactNode
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const triggerRef = useRef<HTMLSpanElement>(null)

  const item = useLiveQuery(
    () => (itemId != null ? db.items.get(itemId) : undefined),
    [itemId],
  )

  useEffect(() => {
    if (!open) return
    const onScroll = () => setOpen(false)
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [open])

  if (disabled || itemId == null) return <>{children}</>

  const updatePos = (clientX: number, clientY: number) => {
    // Décalage à droite du curseur, recalé si ça déborde.
    const tooltipW = 340
    const tooltipH = 400 // estim, recadré en CSS max-h
    let x = clientX + 16
    let y = clientY + 16
    if (x + tooltipW > window.innerWidth) x = clientX - tooltipW - 16
    if (y + tooltipH > window.innerHeight) y = Math.max(8, window.innerHeight - tooltipH - 8)
    setPos({ x, y })
  }

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={(e) => {
          updatePos(e.clientX, e.clientY)
          setOpen(true)
        }}
        onMouseMove={(e) => {
          if (open) updatePos(e.clientX, e.clientY)
        }}
        onMouseLeave={() => setOpen(false)}
        className="contents"
      >
        {children}
      </span>
      {open && item &&
        createPortal(
          <div
            className="fixed z-[100] pointer-events-none animate-fade-in-up"
            style={{ left: pos.x, top: pos.y }}
          >
            <ItemTooltip item={item} />
          </div>,
          document.body,
        )}
    </>
  )
}
