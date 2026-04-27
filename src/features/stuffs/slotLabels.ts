// Résolution des libellés de slots depuis la table `itemSuperTypes`
// (synchronisée depuis DofusDB). Conforme à la règle "zéro hardcoding" :
// "Anneau", "Chapeau", "Cape"… viennent de `itemSuperTypes.name`, pas de
// strings en dur côté code.
//
// Pour les slots dupliqués (`ring1/2`, `dofus1..6`) on ajoute un suffixe
// d'index — ça reste de la logique UI applicative, pas un label Dofus.
// Pour le superType 13 dont le nom DofusDB est "Dofus / Trophée /
// Prysmaradite", on raccourcit au premier segment ("Dofus") parce que le
// libellé complet serait illisible sur un slot de 80px de large.

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { DOFUS_SLOT_IDS, RING_SLOT_IDS, SLOTS, type StuffSlotId } from './slots'

/**
 * Suffixe "1"/"2"/… à coller derrière le nom du superType pour distinguer
 * plusieurs slots applicatifs qui partagent le même superTypeId.
 */
function indexSuffix(slotId: StuffSlotId): string {
  const ringIdx = RING_SLOT_IDS.indexOf(slotId)
  if (ringIdx >= 0) return ` ${ringIdx + 1}`
  const dofusIdx = DOFUS_SLOT_IDS.indexOf(slotId)
  if (dofusIdx >= 0) return ` ${dofusIdx + 1}`
  return ''
}

/**
 * Raccourcit un nom DofusDB composé "A / B / C" à "A". Utilisé pour le
 * superType 13 ("Dofus / Trophée / Prysmaradite" → "Dofus"). No-op sur les
 * noms simples.
 */
function shortenSuperTypeName(name: string): string {
  const i = name.indexOf(' / ')
  return i > 0 ? name.slice(0, i) : name
}

/**
 * Hook qui retourne un Record<StuffSlotId, string> des libellés de slot,
 * hydraté depuis `itemSuperTypes`. Pendant l'hydratation (ou si le sync
 * n'a pas tourné), fallback sur le premier slotId découpé — jamais
 * affiché long en prod car le sync est local et instantané.
 */
export function useSlotLabels(): Record<StuffSlotId, string> {
  const rows = useLiveQuery(
    () => db.itemSuperTypes.toArray(),
    [],
    [],
  )
  const nameById = new Map<number, string>()
  for (const r of rows ?? []) {
    if (r.name) nameById.set(r.id, r.name)
  }
  const out = {} as Record<StuffSlotId, string>
  for (const s of SLOTS) {
    const full = nameById.get(s.acceptedSuperTypeId)
    const base = full ? shortenSuperTypeName(full) : s.id
    out[s.id] = `${base}${indexSuffix(s.id)}`
  }
  return out
}
