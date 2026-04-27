// CRUD basique pour les stuffs. Volontairement simple : pas de transaction
// inutile, pas d'agrégation — tout ça viendra avec l'éditeur de stuff.

import { db, type Stuff } from '@/db/schema'
import {
  clampBase,
  clampParcho,
  maxStatAchievable,
  pointsAvailableAtLevel,
  pointsSpentExcluding,
  type CharaKey,
} from './stats'
import {
  DOFUS_SLOT_IDS,
  isDofusSlot,
  isRingSlot,
  isTypeAllowedAtSlot,
  otherRingSlot,
  SLOTS,
  type StuffSlotId,
} from './slots'

function uid() {
  return crypto.randomUUID()
}

export async function createStuff(input: {
  name: string
  targetLevel?: number
}): Promise<string> {
  const now = Date.now()
  const stuff: Stuff = {
    id: uid(),
    name: input.name,
    targetLevel: input.targetLevel,
    slots: {},
    createdAt: now,
    updatedAt: now,
  }
  await db.stuffs.put(stuff)
  return stuff.id
}

export async function updateStuff(id: string, patch: Partial<Stuff>): Promise<void> {
  await db.stuffs.update(id, { ...patch, updatedAt: Date.now() })
}

export async function renameStuff(id: string, name: string): Promise<void> {
  await updateStuff(id, { name })
}

export async function deleteStuff(id: string): Promise<void> {
  await db.stuffs.delete(id)
}

/**
 * Équipe tous les items d'une panoplie sur le stuff.
 *
 * Pour chaque item :
 *   1. Si déjà équipé sur un slot valide → on le laisse.
 *   2. Sinon on cherche le premier slot vide compatible (superType).
 *   3. Si aucun slot libre, on overwrite le premier slot compatible dont
 *      l'item équipé n'est PAS de la même panoplie (on écrase du non-set avant
 *      d'écraser du set).
 *
 * Slots dupliqués gérés : 2 anneaux, 6 dofus — chaque item s'installe dans le
 * prochain slot libre du même superType.
 */
export async function equipWholeSet(stuffId: string, setId: number): Promise<void> {
  const [stuff, itemSet] = await Promise.all([
    db.stuffs.get(stuffId),
    db.itemSets.get(setId),
  ])
  if (!stuff || !itemSet) return

  const itemIds = itemSet.itemIds ?? []
  if (itemIds.length === 0) return

  const items = await db.items.where('id').anyOf(itemIds).toArray()
  const setItemIdSet = new Set(itemIds)
  const nextSlots: Partial<Record<StuffSlotId, number>> = { ...stuff.slots }

  for (const item of items) {
    if (item.superTypeId == null) continue
    // Candidats = slots acceptant ce superType, filtrés par la règle de position
    // (ex: Prysmaradite → slot Dofus 1 uniquement).
    const candidates = SLOTS.filter(
      (s) =>
        s.acceptedSuperTypeId === item.superTypeId &&
        isTypeAllowedAtSlot(item.typeId, s.id),
    )
    if (candidates.length === 0) continue

    // Déjà équipé sur l'un des slots compatibles → rien à faire
    if (candidates.some((s) => nextSlots[s.id] === item.id)) continue

    // Premier slot vide
    const emptySlot = candidates.find((s) => nextSlots[s.id] == null)
    if (emptySlot) {
      nextSlots[emptySlot.id] = item.id
      continue
    }

    // Sinon : premier slot où l'item équipé n'est PAS de la même panoplie
    const overridable = candidates.find((s) => {
      const occupantId = nextSlots[s.id]
      return occupantId != null && !setItemIdSet.has(occupantId)
    })
    if (overridable) {
      nextSlots[overridable.id] = item.id
    }
    // Si tout est occupé par du set, on ne force pas — l'utilisateur a déjà
    // mieux équipé.
  }

  await updateStuff(stuffId, { slots: nextSlots })
}

/**
 * Équipe (ou remplace) un item dans un slot donné. Passer `null` retire l'item.
 * On n'auto-place pas le deuxième anneau ou un 2ᵉ dofus identique — c'est au
 * picker de proposer le bon slot à l'utilisateur.
 */
export async function equipItem(
  id: string,
  slotId: StuffSlotId,
  itemId: number | null,
): Promise<void> {
  const stuff = await db.stuffs.get(id)
  if (!stuff) return
  const nextSlots = { ...stuff.slots }
  if (itemId == null) {
    delete nextSlots[slotId]
  } else {
    // Garde-fou sur la règle de position : refuse silencieusement d'équiper un
    // item dont le typeId a un override incompatible avec ce slot (ex: placer
    // une Prysmaradite dans le slot Dofus 2). On log plutôt qu'on throw parce
    // que l'UI doit déjà empêcher le cas en amont via le picker.
    const item = await db.items.get(itemId)
    if (item && !isTypeAllowedAtSlot(item.typeId, slotId)) {
      console.warn(
        `[equipItem] Item ${itemId} (typeId ${item.typeId}) refusé sur slot ${slotId} ` +
          `— position non autorisée par TYPE_POSITION_OVERRIDE.`,
      )
      return
    }
    // Unicité dans les slots Dofus : un même Dofus/Trophée ne peut occuper
    // qu'un seul slot parmi dofus1..dofus6. Si l'item est déjà équipé sur
    // un autre slot Dofus, on le retire de là (déplacement plutôt qu'erreur).
    if (isDofusSlot(slotId)) {
      for (const other of DOFUS_SLOT_IDS) {
        if (other !== slotId && nextSlots[other] === itemId) {
          delete nextSlots[other]
        }
      }
    }
    // Unicité partielle pour les anneaux : on peut équiper deux fois le MÊME
    // anneau dans ring1 + ring2 SAUF s'il appartient à une panoplie (règle
    // Dofus — les anneaux de panoplie comptent comme "uniques" parce que le
    // bonus de set nécessite des items distincts). `itemSetId > 0` détecte
    // l'appartenance à un vrai set (-1 / absent = pas de set).
    if (isRingSlot(slotId)) {
      const other = otherRingSlot(slotId)
      if (other && nextSlots[other] === itemId) {
        const hasSet =
          item?.itemSetId != null && item.itemSetId > 0
        if (hasSet) {
          // Anneau de panoplie : déplace plutôt que dupliquer.
          delete nextSlots[other]
        }
        // Anneau hors panoplie : on laisse le doublon s'installer.
      }
    }
    nextSlots[slotId] = itemId
  }
  await updateStuff(id, { slots: nextSlots })
}

/**
 * Met à jour un point de stat "base" (points investis) pour une caractéristique.
 *
 * Clampe automatiquement la valeur sur le budget de points restants au niveau
 * visé — tenant compte des paliers (ex: vouloir 150 Force quand il ne reste
 * que 150 pts → on pose 100, car 150 Force = 100 + 50×2 = 200 pts).
 *
 * Si `targetLevel` n'est pas défini sur le stuff, on retombe sur 200 (budget
 * lvl 200) : c'est la convention déjà utilisée par le `BudgetFooter` pour
 * afficher "Dispo 995" par défaut, donc l'UX reste cohérente.
 */
export async function setBaseStat(id: string, key: CharaKey, value: number): Promise<void> {
  const stuff = await db.stuffs.get(id)
  if (!stuff) return
  let target = clampBase(value)
  const effectiveLevel = stuff.targetLevel ?? 200
  if (effectiveLevel > 1) {
    const totalBudget = pointsAvailableAtLevel(effectiveLevel)
    const spentElsewhere = pointsSpentExcluding(stuff.base, key)
    const remaining = Math.max(0, totalBudget - spentElsewhere)
    const maxForKey = maxStatAchievable(key, remaining)
    if (target > maxForKey) target = maxForKey
  }
  const next = { ...(stuff.base ?? {}), [key]: target }
  await updateStuff(id, { base: next })
}

/** Met à jour la valeur de parchotage pour une caractéristique (clamp 0-100). */
export async function setParchoStat(id: string, key: CharaKey, value: number): Promise<void> {
  const stuff = await db.stuffs.get(id)
  if (!stuff) return
  const next = { ...(stuff.parcho ?? {}), [key]: clampParcho(value) }
  await updateStuff(id, { parcho: next })
}

/**
 * Met 100 parcho sur les 6 caractéristiques (max Dofus). Raccourci pratique
 * pour un perso lvl 200 "full parcho" où on veut juste voir les totaux sans
 * se taper 6 inputs manuellement.
 */
export async function parchoAll(id: string): Promise<void> {
  const full: Record<CharaKey, number> = {
    vitality: 100,
    strength: 100,
    chance: 100,
    intelligence: 100,
    agility: 100,
    wisdom: 100,
  }
  await updateStuff(id, { parcho: full })
}

/** Remet à zéro tous les parchos. */
export async function parchoReset(id: string): Promise<void> {
  await updateStuff(id, { parcho: {} })
}

/** Active ou désactive l'altération de forgemagie (+1 PA/PM/PO). */
export async function setAlteration(id: string, enabled: boolean): Promise<void> {
  await updateStuff(id, { alterationEnabled: enabled })
}

/**
 * Remet le stuff à zéro : tous les slots vidés, base et parcho réinitialisés.
 * On conserve le nom, le niveau cible et l'altération — c'est juste la "feuille
 * de build" qu'on efface, pas la config de base du stuff.
 */
export async function resetStuff(id: string): Promise<void> {
  await updateStuff(id, {
    slots: {},
    base: {},
    parcho: {},
  })
}

export async function duplicateStuff(id: string): Promise<string | null> {
  const src = await db.stuffs.get(id)
  if (!src) return null
  const now = Date.now()
  const copy: Stuff = {
    ...src,
    id: uid(),
    name: `${src.name} (copie)`,
    slots: { ...src.slots },
    createdAt: now,
    updatedAt: now,
  }
  await db.stuffs.put(copy)
  return copy.id
}
