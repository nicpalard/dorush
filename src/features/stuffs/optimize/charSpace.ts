// Espace des caractéristiques "utiles" pour le builder de stuff.
//
// Stratégie data-driven : on parcourt tous les items du catalogue, on collecte
// les `characteristic` distincts apparaissant dans leurs effets via la table
// `effects`, et on en déduit le set des charIds qu'un équipement peut
// effectivement fournir. Évite l'inflation de l'UI avec des caracs ésotériques
// (effets de pièges, % rés crit fixe, etc.) qu'aucun item ne porte.
//
// Le set est calculé une fois par session (au premier mount) et mémoïsé via
// `useMemo` sur les arrays Dexie — ré-évaluation seulement si la table change
// (sync). Coût initial : O(items × effects/item) lookups + 2 toArray sur Dexie.

import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

interface RawEffect {
  effectId?: number
}

/**
 * Set des charIds DofusDB qui apparaissent dans au moins un effet d'item.
 * Vide tant que les tables `items` et `effects` ne sont pas hydratées.
 */
export function useItemProvidedCharIds(): Set<number> {
  const items = useLiveQuery(() => db.items.toArray(), [], [])
  const effectsRows = useLiveQuery(() => db.effects.toArray(), [], [])

  return useMemo(() => {
    if (!items || items.length === 0 || !effectsRows || effectsRows.length === 0) {
      return new Set<number>()
    }
    const charByEffectId = new Map<number, number>()
    for (const e of effectsRows) {
      if (e.characteristic != null) charByEffectId.set(e.id, e.characteristic)
    }
    const out = new Set<number>()
    for (const item of items) {
      const effects = (item.raw as { effects?: RawEffect[] } | undefined)?.effects
      if (!Array.isArray(effects)) continue
      for (const eff of effects) {
        const id = eff?.effectId
        if (typeof id !== 'number') continue
        const charId = charByEffectId.get(id)
        if (charId != null) out.add(charId)
      }
    }
    return out
  }, [items, effectsRows])
}
