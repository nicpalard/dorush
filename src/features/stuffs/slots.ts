// Définition des slots d'équipement d'un stuff Dofus.
//
// On garde des IDs applicatifs lisibles (string) plutôt que les superTypeIds
// DofusDB : ça découple notre UI de l'éventuel changement de numérotation côté
// DofusDB, et surtout ça permet de distinguer `ring1` / `ring2` ou les 6 slots
// de dofus (qui partagent le même superTypeId côté jeu).
//
// Le mapping slot → superTypeId(s) DofusDB compatible sera ajouté plus tard,
// quand on construira le picker d'items (étape 3).

export type StuffSlotId =
  | 'hat'
  | 'cape'
  | 'amulet'
  | 'ring1'
  | 'ring2'
  | 'belt'
  | 'boots'
  | 'weapon'
  | 'shield'
  | 'pet'
  | 'dofus1'
  | 'dofus2'
  | 'dofus3'
  | 'dofus4'
  | 'dofus5'
  | 'dofus6'

export interface StuffSlotDef {
  id: StuffSlotId
  label: string
  /** Regroupement visuel pour l'UI (main équipement vs. dofus/trophées). */
  group: 'gear' | 'dofus'
  /**
   * ID DofusDB du superType compatible avec ce slot (items.superTypeId).
   * Plusieurs slots peuvent partager le même superTypeId : ring1/ring2 = 3,
   * les 6 slots de dofus = 13. C'est justement pour ça qu'on n'identifie pas
   * nos slots via superTypeId en base — on garde des IDs applicatifs distincts.
   */
  acceptedSuperTypeId: number
}

/**
 * Mapping confirmé via `data/item-types.json` (propriété raw.superType) :
 *   1=Amulette · 2=Arme · 3=Anneau · 4=Ceinture · 5=Bottes · 7=Bouclier
 *   10=Chapeau · 11=Cape · 12=Familier · 13=Dofus/Trophée/Prysmaradite
 */
export const SLOTS: readonly StuffSlotDef[] = [
  { id: 'hat',    label: 'Chapeau',   group: 'gear',  acceptedSuperTypeId: 10 },
  { id: 'cape',   label: 'Cape',      group: 'gear',  acceptedSuperTypeId: 11 },
  { id: 'amulet', label: 'Amulette',  group: 'gear',  acceptedSuperTypeId: 1  },
  { id: 'ring1',  label: 'Anneau 1',  group: 'gear',  acceptedSuperTypeId: 3  },
  { id: 'ring2',  label: 'Anneau 2',  group: 'gear',  acceptedSuperTypeId: 3  },
  { id: 'belt',   label: 'Ceinture',  group: 'gear',  acceptedSuperTypeId: 4  },
  { id: 'boots',  label: 'Bottes',    group: 'gear',  acceptedSuperTypeId: 5  },
  { id: 'weapon', label: 'Arme',      group: 'gear',  acceptedSuperTypeId: 2  },
  { id: 'shield', label: 'Bouclier',  group: 'gear',  acceptedSuperTypeId: 7  },
  { id: 'pet',    label: 'Familier',  group: 'gear',  acceptedSuperTypeId: 12 },
  { id: 'dofus1', label: 'Dofus 1',   group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus2', label: 'Dofus 2',   group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus3', label: 'Dofus 3',   group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus4', label: 'Dofus 4',   group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus5', label: 'Dofus 5',   group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus6', label: 'Dofus 6',   group: 'dofus', acceptedSuperTypeId: 13 },
] as const

export const SLOT_IDS: readonly StuffSlotId[] = SLOTS.map((s) => s.id)

export function getSlotDef(id: StuffSlotId): StuffSlotDef | undefined {
  return SLOTS.find((s) => s.id === id)
}

/**
 * Mapping slot applicatif → position DofusDB (utilisée dans les criterions `Pn`).
 * Source : `itemSuperTypes.positions` dans le dump DofusDB.
 *   0=amulette, 1=arme, 2=anneau 1, 3=ceinture, 4=anneau 2, 5=bottes,
 *   6=chapeau, 7=cape, 8=familier, 9-14=dofus 1-6, 15=bouclier.
 */
export const SLOT_POSITION: Record<StuffSlotId, number> = {
  amulet: 0,
  weapon: 1,
  ring1:  2,
  belt:   3,
  ring2:  4,
  boots:  5,
  hat:    6,
  cape:   7,
  pet:    8,
  dofus1: 9,
  dofus2: 10,
  dofus3: 11,
  dofus4: 12,
  dofus5: 13,
  dofus6: 14,
  shield: 15,
}
