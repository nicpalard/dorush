// Tooltip CSS-only — pas de portal, pas de lib externe. Le wrapper sert
// d'ancrage `relative group` ; le label apparaît en absolu au survol via
// `group-hover`. Pensé pour annoter une icône / un petit élément, pas pour
// porter du contenu riche (utiliser un panel dédié pour ça).
//
// Style aligné sur le panneau ItemTooltip principal (bordure arcane, fond
// ink semi-opaque + backdrop-blur), pour cohérence visuelle.

import type { ReactNode } from 'react'

interface TooltipProps {
  label: ReactNode
  children: ReactNode
  /** Position du label par rapport à la cible. Par défaut : au-dessus. */
  placement?: 'top' | 'bottom'
  /** Classes additionnelles sur le wrapper (utile pour `block` vs `inline-flex`). */
  className?: string
  /**
   * Surligne les children au survol (fond + ring arcane). Utile sur du texte
   * ou un cellule de tableau pour signaler que c'est interactif. Inutile sur
   * une icône (déjà visuellement distincte).
   */
  highlight?: boolean
}

export function Tooltip({
  label,
  children,
  placement = 'top',
  className = 'inline-flex items-center',
  highlight = false,
}: TooltipProps) {
  if (!label) return <>{children}</>

  // Position du bubble : top vs bottom — on inverse aussi la flèche
  // (collée au bord opposé à la direction du tooltip).
  const bubblePosition =
    placement === 'top'
      ? 'bottom-full mb-1.5'
      : 'top-full mt-1.5'
  const arrowPosition =
    placement === 'top'
      ? 'top-full -mt-[3px] border-r border-b'
      : 'bottom-full -mb-[3px] border-l border-t'
  const slideIn =
    placement === 'top'
      ? 'translate-y-1 group-hover:translate-y-0'
      : '-translate-y-1 group-hover:translate-y-0'

  const wrappedChildren = highlight ? (
    <span className="block rounded px-1 py-0.5 -mx-1 -my-0.5 transition-colors group-hover:bg-arcane-500/10 group-hover:ring-1 group-hover:ring-arcane-500/30">
      {children}
    </span>
  ) : (
    children
  )

  return (
    <span className={`relative group ${className}`}>
      {wrappedChildren}
      <span
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 ${bubblePosition} z-50
                    opacity-0 ${slideIn} group-hover:opacity-100
                    transition-all duration-150 ease-out
                    whitespace-nowrap
                    rounded border border-arcane-500/40
                    bg-ink-900/95 backdrop-blur-sm shadow-xl
                    px-2 py-1
                    text-[10px] font-mono tracking-wide text-white/95`}
      >
        {label}
        <span
          className={`absolute left-1/2 -translate-x-1/2 ${arrowPosition}
                      h-1.5 w-1.5 rotate-45
                      bg-ink-900 border-arcane-500/40`}
        />
      </span>
    </span>
  )
}
