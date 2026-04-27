// Icônes d'éléments Dofus — utilisées pour les résistances et dégâts élémentaires.

import air from '../img/air.png'
import eau from '../img/eau.png'
import feu from '../img/feu.png'
import terre from '../img/terre.png'
import neutre from '../img/neutre.png'
import multiElement from '../img/multiElement.png'
import dmgPoussee from '../img/dmgPoussee.png'

export const ELEMENT_ICONS = {
  air,
  eau,
  feu,
  terre,
  neutre,
  // Utilisé pour les effets d'arme "en dégâts" mais sans élément spécifique
  // (si DofusDB publie un jour un vrai cas multi-élément).
  multiElement,
} as const

export type ElementKey = keyof typeof ELEMENT_ICONS

export function getElementIcon(key: ElementKey): string {
  return ELEMENT_ICONS[key]
}

/**
 * Icône dédiée aux effets de poussée/attire (Attire X cases, Repousse X cases,
 * etc.). Ce sont des effets d'arme `category=2, useDice=false, elementId=-1` :
 * pas des lignes de dégâts élémentaires mais des déplacements d'unité. Une
 * icône d'élément n'a aucun sens sur eux, dmgPoussee en est l'équivalent
 * Dofus.
 */
export const PUSH_DAMAGE_ICON: string = dmgPoussee
