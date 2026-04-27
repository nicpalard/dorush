// Placeholders d'inventaire pour les slots vides — fond visuel inspiré
// de l'UI Dofus in-game (silhouette de l'item attendu) plutôt qu'une
// étiquette texte. Mapping `StuffSlotId` → URL Vite de l'image.

import belt from '../img/inventory/belt.png'
import cape from '../img/inventory/cape.png'
import collar from '../img/inventory/collar.png'
import dofus from '../img/inventory/dofus.png'
import hat from '../img/inventory/hat.png'
import pet from '../img/inventory/pet.png'
import ring from '../img/inventory/ring.png'
import shield from '../img/inventory/shield.png'
import shoes from '../img/inventory/shoes.png'
import weapon from '../img/inventory/weapon.png'

import type { StuffSlotId } from '@/features/stuffs/slots'

const SLOT_PLACEHOLDERS: Record<StuffSlotId, string> = {
  hat,
  cape,
  amulet: collar,
  ring1: ring,
  ring2: ring,
  belt,
  boots: shoes,
  weapon,
  shield,
  pet,
  // Les 6 slots Dofus partagent la même silhouette (Dofus / Trophée / Prysmaradite).
  dofus1: dofus,
  dofus2: dofus,
  dofus3: dofus,
  dofus4: dofus,
  dofus5: dofus,
  dofus6: dofus,
}

export function getSlotPlaceholderIcon(slotId: StuffSlotId): string {
  return SLOT_PLACEHOLDERS[slotId]
}
