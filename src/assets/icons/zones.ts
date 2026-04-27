// Pictogrammes de zone — shared entre l'affichage des zones d'arme et la
// future preview de zone de sort. Les noms de clés viennent du module
// `features/zones/zones.ts` (type `ZoneIconKey`), on se contente ici de
// faire le lien avec les imports Vite.

import circle from '../img/effects/circle.png'
import cone from '../img/effects/cone.png'
import cross from '../img/effects/cross.png'
import crossWithoutCenter from '../img/effects/crossWithoutCenter.png'
import diamond from '../img/effects/diamond.png'
import fork from '../img/effects/fork.png'
import halfCircle from '../img/effects/halfCircle.png'
import horizontalLine from '../img/effects/horizontalLine.png'
import line from '../img/effects/line.png'
import lineAway from '../img/effects/lineAway.png'
import rectangle from '../img/effects/rectangle.png'
import square from '../img/effects/square.png'
import star from '../img/effects/star.png'

import type { ZoneIconKey } from '@/features/zones/zones'

const ZONE_ICONS: Record<ZoneIconKey, string> = {
  circle,
  cone,
  cross,
  crossWithoutCenter,
  diamond,
  fork,
  halfCircle,
  horizontalLine,
  line,
  lineAway,
  rectangle,
  square,
  star,
}

/** Retourne l'URL d'icône Vite pour une clé de zone, `undefined` si inconnue. */
export function getZoneIcon(key: ZoneIconKey | null | undefined): string | undefined {
  if (!key) return undefined
  return ZONE_ICONS[key]
}
