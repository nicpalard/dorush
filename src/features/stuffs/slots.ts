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
  /** Regroupement visuel pour l'UI (main équipement vs. dofus/trophées). */
  group: 'gear' | 'dofus'
  /**
   * ID DofusDB du superType compatible avec ce slot (items.superTypeId).
   * Plusieurs slots peuvent partager le même superTypeId : ring1/ring2 = 3,
   * les 6 slots de dofus = 13. C'est justement pour ça qu'on n'identifie pas
   * nos slots via superTypeId en base — on garde des IDs applicatifs distincts.
   *
   * Le libellé affiché ("Anneau 1", "Dofus", …) n'est PAS stocké ici — il est
   * résolu via `useSlotLabels()` depuis la table locale `itemSuperTypes`
   * (cf. règle "zéro hardcoding").
   */
  acceptedSuperTypeId: number
}

/**
 * Mapping confirmé via `data/item-types.json` (propriété raw.superType) :
 *   1=Amulette · 2=Arme · 3=Anneau · 4=Ceinture · 5=Bottes · 7=Bouclier
 *   10=Chapeau · 11=Cape · 12=Familier · 13=Dofus/Trophée/Prysmaradite
 */
export const SLOTS: readonly StuffSlotDef[] = [
  { id: 'hat',    group: 'gear',  acceptedSuperTypeId: 10 },
  { id: 'cape',   group: 'gear',  acceptedSuperTypeId: 11 },
  { id: 'amulet', group: 'gear',  acceptedSuperTypeId: 1  },
  { id: 'ring1',  group: 'gear',  acceptedSuperTypeId: 3  },
  { id: 'ring2',  group: 'gear',  acceptedSuperTypeId: 3  },
  { id: 'belt',   group: 'gear',  acceptedSuperTypeId: 4  },
  { id: 'boots',  group: 'gear',  acceptedSuperTypeId: 5  },
  { id: 'weapon', group: 'gear',  acceptedSuperTypeId: 2  },
  { id: 'shield', group: 'gear',  acceptedSuperTypeId: 7  },
  { id: 'pet',    group: 'gear',  acceptedSuperTypeId: 12 },
  { id: 'dofus1', group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus2', group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus3', group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus4', group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus5', group: 'dofus', acceptedSuperTypeId: 13 },
  { id: 'dofus6', group: 'dofus', acceptedSuperTypeId: 13 },
] as const

export const SLOT_IDS: readonly StuffSlotId[] = SLOTS.map((s) => s.id)

/** IDs des 6 slots Dofus/Trophée/Prysmaradite (group: 'dofus'). */
export const DOFUS_SLOT_IDS: readonly StuffSlotId[] = SLOTS.filter(
  (s) => s.group === 'dofus',
).map((s) => s.id)

/**
 * `true` si le slot appartient au groupe "Dofus" (slots 9-14 côté jeu). C'est
 * là que s'applique la règle d'unicité : un même Dofus/Trophée ne peut
 * occuper qu'un seul slot à la fois.
 */
export function isDofusSlot(id: StuffSlotId): boolean {
  return DOFUS_SLOT_IDS.includes(id)
}

/**
 * IDs des deux slots d'anneaux. Règle Dofus : on peut équiper deux fois le
 * même anneau SAUF s'il est membre d'une panoplie (itemSetId > 0) — un
 * panoplie-ring compte comme "unique", comme les Dofus.
 */
export const RING_SLOT_IDS: readonly StuffSlotId[] = ['ring1', 'ring2']

export function isRingSlot(id: StuffSlotId): boolean {
  return id === 'ring1' || id === 'ring2'
}

/** L'autre slot d'anneau (ring1 ↔ ring2), pour la détection de doublon. */
export function otherRingSlot(id: StuffSlotId): StuffSlotId | null {
  if (id === 'ring1') return 'ring2'
  if (id === 'ring2') return 'ring1'
  return null
}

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

/**
 * Override par `typeId` des positions autorisées d'un item, quand la règle
 * côté client Dofus est plus restrictive que `superType.positions`.
 *
 * Pourquoi : DofusDB n'expose qu'une UNION de positions au niveau `superType`.
 * Ex: le superType 13 ("Dofus / Trophée / Prysmaradite") dit `[9..14]` — en
 * réalité, une Prysmaradite ne peut occuper QUE le premier slot Dofus.
 * Cette contrainte est hardcodée dans le client Dofus et pas exposée par l'API.
 *
 * Ajouter un mapping ici = restreindre `allowedPositionsForType(typeId)`.
 * Les typeIds absents de la map héritent simplement de `superType.positions`.
 */
const TYPE_POSITION_OVERRIDE: Record<number, readonly number[]> = {
  // Prysmaradite : slot Dofus 1 uniquement (position 9)
  217: [9],
  // TODO : Trophée / Dofus classiques si on veut les distinguer plus finement.
  //   Actuellement on laisse les 6 slots accessibles — à confirmer in-game.
}

/**
 * Retourne les positions autorisées pour un item étant donné son `typeId` et
 * les `superTypePositions` lues depuis DofusDB. Si un override spécifique
 * existe pour le `typeId`, il gagne. Sinon retombe sur les positions du
 * superType. Jamais `undefined` : renvoie `[]` si tout est vide.
 */
export function allowedPositionsForType(
  typeId: number | undefined,
  superTypePositions: readonly number[] | undefined,
): readonly number[] {
  if (typeId != null && TYPE_POSITION_OVERRIDE[typeId]) {
    return TYPE_POSITION_OVERRIDE[typeId]
  }
  return superTypePositions ?? []
}

/** Expose le mapping brut pour tests / tooling. */
export const TYPE_POSITION_OVERRIDES_FOR_TEST = TYPE_POSITION_OVERRIDE

/**
 * Retourne `true` si un item de ce `typeId` peut être équipé sur le slot
 * applicatif donné. Par défaut (typeId absent de l'override) → tous les slots
 * du superType sont autorisés, donc on répond `true`. Si override → on compare
 * la position applicative du slot aux positions autorisées.
 *
 * Utilisé par le picker pour masquer les Prysmaradites des slots Dofus 2-6.
 */
export function isTypeAllowedAtSlot(
  typeId: number | undefined,
  slotId: StuffSlotId,
): boolean {
  if (typeId == null) return true
  const override = TYPE_POSITION_OVERRIDE[typeId]
  if (!override) return true
  return override.includes(SLOT_POSITION[slotId])
}
