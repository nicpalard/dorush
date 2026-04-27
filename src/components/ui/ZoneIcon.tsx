// Rendu d'une icône de zone (arme ou sort), coloré via CSS mask pour que
// les PNG blancs du dossier `assets/img/effects/` s'alignent sur la palette
// UI. Cas spécial : `inverted-circle` (code 73 'I') — ring vif + centre
// terne pour matérialiser "dégâts autour de la cible, cellule centrale
// épargnée". Sans ce composant, les call sites dupliquaient le mask inline.

import { getZoneIcon } from '@/assets/icons/zones'
import { shapeIconKey, type ZoneShape } from '@/features/zones/zones'

interface Props {
  shape: ZoneShape
  /** Label d'accessibilité — passé en `aria-label` + utilisé en alt implicite. */
  label: string
  /** Classes Tailwind pour la taille (ex: 'h-4 w-4'). Par défaut : `h-5 w-5`. */
  size?: string
  /**
   * Classe de fond principale (ring vif pour `inverted-circle`, icône entière
   * pour les autres). Par défaut : `bg-moss-400` — vert d'accent utilisé
   * pour les zones d'armes.
   */
  colorClass?: string
  /**
   * Classe de fond du centre "terne" pour `inverted-circle`. Ignoré pour les
   * autres shapes. Par défaut : `bg-moss-400/30` pour rester en famille avec
   * `colorClass` mais plus pâle.
   */
  innerColorClass?: string
}

export function ZoneIcon({
  shape,
  label,
  size = 'h-5 w-5',
  colorClass = 'bg-moss-400',
  innerColorClass = 'bg-moss-400/25',
}: Props) {
  const iconKey = shapeIconKey(shape)
  const iconUrl = getZoneIcon(iconKey)
  if (!iconUrl) return null

  // Style de mask partagé — un seul `url(...)` qu'on applique à potentiellement
  // plusieurs calques pour le cas bi-couleur.
  const maskStyle = {
    WebkitMaskImage: `url(${iconUrl})`,
    maskImage: `url(${iconUrl})`,
    WebkitMaskSize: 'contain',
    maskSize: 'contain',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
    maskPosition: 'center',
  } as const

  if (shape === 'inverted-circle') {
    // Superposition : grand cercle vif en fond, petit cercle terne par dessus
    // qui "efface" visuellement le centre. `inset-[30%]` positionne le centre
    // ~40% du diamètre du ring extérieur — proche de ce que Dofus affiche.
    return (
      <span
        role="img"
        aria-label={label}
        className={`relative inline-block ${size}`}
      >
        <span className={`absolute inset-0 ${colorClass}`} style={maskStyle} />
        <span className={`absolute inset-[30%] ${innerColorClass}`} style={maskStyle} />
      </span>
    )
  }

  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-block ${size} ${colorClass}`}
      style={maskStyle}
    />
  )
}
