// Icônes d'éléments Dofus — utilisées pour les résistances et dégâts élémentaires.

import air from '../img/air.png'
import eau from '../img/eau.png'
import feu from '../img/feu.png'
import terre from '../img/terre.png'
import neutre from '../img/neutre.png'

export const ELEMENT_ICONS = {
  air,
  eau,
  feu,
  terre,
  neutre,
} as const

export type ElementKey = keyof typeof ELEMENT_ICONS

export function getElementIcon(key: ElementKey): string {
  return ELEMENT_ICONS[key]
}
