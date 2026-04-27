// Résolution des libellés de caractéristiques depuis la table locale
// `characteristics` (synchronisée depuis DofusDB). Conforme à la règle
// "zéro hardcoding" : les noms "Force", "Sagesse", "PA"… ne vivent plus
// dans le code, ils viennent de `characteristics.name`.

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

/**
 * Hook qui retourne un Map `charId → name` pour TOUTES les caractéristiques
 * synchronisées. Pratique pour les composants qui affichent plusieurs stats
 * (picker, panel de bonus) sans multiplier les queries Dexie.
 *
 * Retourne une Map vide tant que la table n'a pas hydraté — le consommateur
 * doit fallback sur `#${charId}` ou une string brute le temps du premier rendu.
 */
export function useCharacteristicLabels(): Map<number, string> {
  const rows = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const out = new Map<number, string>()
  for (const r of rows ?? []) {
    if (r.name) out.set(r.id, r.name)
  }
  return out
}

/** Version sync : lookup direct dans un `charsById` déjà en scope. */
export function getCharacteristicLabel(
  charsById: Map<number, { name?: string }> | undefined,
  charId: number,
): string {
  return charsById?.get(charId)?.name ?? `#${charId}`
}
