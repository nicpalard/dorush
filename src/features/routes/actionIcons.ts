// Mapping des `StepAction.kind` vers les icônes Dofus (menu icons).
// Centralisé ici pour éviter les emojis à droite à gauche.

import { MENU_ICONS, type MenuIconKey } from '@/assets/icons/menu'
import type { StepActionKind } from '@/db/schema'

const MAP: Record<StepActionKind, MenuIconKey> = {
  'dungeon-achievements': 'dungeons',
  'change-breed':         'breeds',
  'equip-stuff':          'stuffs',
  'farm-area':            'monsters',  // farmer = tuer des mobs
  'travel-to':            'worldmap',
  'reach-level':          'challenges',
}

/** Labels courts pour les boutons du picker "Ajouter une action". */
const LABELS: Record<StepActionKind, string> = {
  'dungeon-achievements': 'Donjon + succès',
  'change-breed':         'Changer de classe',
  'equip-stuff':          'Équiper un stuff',
  'farm-area':            'Farm une zone',
  'travel-to':            'Se déplacer',
  'reach-level':          'Atteindre un niv.',
}

/** Titres en forme verbale pour afficher au-dessus du contenu d'une action. */
const HEADERS: Record<StepActionKind, string> = {
  'dungeon-achievements': 'Réaliser le donjon',
  'change-breed':         'Changer de classe',
  'equip-stuff':          'Équiper le stuff',
  'farm-area':            'Farmer la zone',
  'travel-to':            'Se déplacer',
  'reach-level':          'Atteindre le niveau',
}

export function getActionIcon(kind: StepActionKind): string {
  return MENU_ICONS[MAP[kind]]
}

export function getActionLabel(kind: StepActionKind): string {
  return LABELS[kind]
}

export function getActionHeader(kind: StepActionKind): string {
  return HEADERS[kind]
}

export const ACTION_KINDS: StepActionKind[] = Object.keys(MAP) as StepActionKind[]
