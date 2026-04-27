// Résolution des libellés d'élément Dofus (Terre/Feu/Eau/Air/Neutre) depuis
// la table locale `characteristics`, elle-même alimentée par le dump DofusDB.
//
// Principe (cf. memory `feedback_data_driven_everything.md`) : zéro libellé
// hardcodé. Les 5 noms d'éléments existent dans DofusDB comme noms de
// caractéristiques "bonus dmg élémentaire" (ids 88-92) — on les pull from
// there via Dexie.
//
// La seule constante hardcodée ici est `ELEMENT_CHAR_ID` : le mapping
// elementId → characteristicId. Il est stable par convention Dofus et ne
// peut pas lui-même être déduit de la DB (pas de table de correspondance
// directe "elementId 2 = characteristicId 89").

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

/** Identifiant sémantique stable de l'élément, côté code. */
export type ElementKey = 'neutre' | 'terre' | 'feu' | 'eau' | 'air'

/**
 * `elementId` (champ DofusDB `effect.elementId`) → `ElementKey`.
 * Ordre : 0 Neutre, 1 Terre, 2 Feu, 3 Eau, 4 Air.
 */
export const ELEMENT_ID_TO_KEY: Record<number, ElementKey> = {
  0: 'neutre',
  1: 'terre',
  2: 'feu',
  3: 'eau',
  4: 'air',
}

/**
 * `ElementKey` → `characteristicId` de la carac "Dommages <Élément>"
 * (table `characteristics`). Utilisé pour récupérer le label FR lisible
 * via `characteristics.name`.
 */
export const ELEMENT_CHAR_ID: Record<ElementKey, number> = {
  neutre: 92,
  terre:  88,
  feu:    89,
  eau:    90,
  air:    91,
}

/**
 * Version sync du resolver : signature identique à l'ancien `ELEMENT_LABEL`
 * mais prend le cache `charsById` en argument (déjà chargé dans le parent).
 * Fallback sur la clé en capitalisation si la DB n'est pas encore hydratée.
 */
export function getElementLabel(
  charsById: Map<number, { name?: string }> | undefined,
  key: ElementKey,
): string {
  const charId = ELEMENT_CHAR_ID[key]
  const name = charsById?.get(charId)?.name
  if (name) return name
  // Fallback pré-hydratation : capitalisation cosmétique, jamais censé
  // rester affiché longtemps (Dexie résout en quelques ms).
  return key.charAt(0).toUpperCase() + key.slice(1)
}

/**
 * Variante par `elementId` brut (0-4), pratique quand on a directement
 * l'ID DofusDB sans être passé par `ELEMENT_ID_TO_KEY`.
 */
export function getElementLabelById(
  charsById: Map<number, { name?: string }> | undefined,
  elementId: number,
): string | undefined {
  const key = ELEMENT_ID_TO_KEY[elementId]
  if (!key) return undefined
  return getElementLabel(charsById, key)
}

/**
 * Hook React pour les composants qui n'ont pas déjà un `charsById` en scope.
 * Retourne un Record<ElementKey, string> hydraté depuis Dexie. Objet stable
 * tant que les caracs ne changent pas (useLiveQuery re-run sur update).
 *
 * Les fallbacks capitalisés ne sont affichés qu'au tout premier rendu
 * (avant hydratation Dexie), après quoi `characteristics.name` prend le
 * relais — tu ne les verras quasi jamais en prod.
 */
export function useElementLabels(): Record<ElementKey, string> {
  const chars = useLiveQuery(
    async () => {
      const ids = Object.values(ELEMENT_CHAR_ID)
      return db.characteristics.bulkGet(ids)
    },
    [],
    [],
  )
  const out: Record<ElementKey, string> = {
    neutre: 'Neutre',
    terre:  'Terre',
    feu:    'Feu',
    eau:    'Eau',
    air:    'Air',
  }
  if (chars) {
    const keys: ElementKey[] = ['neutre', 'terre', 'feu', 'eau', 'air']
    keys.forEach((k, i) => {
      const c = chars[i]
      if (c?.name) out[k] = c.name
    })
  }
  return out
}

/**
 * Bridge entre le vocabulaire EN du parser de sorts (`fire`/`water`/…) et
 * notre `ElementKey` FR. On garde les 2 vocabulaires pour compatibilité
 * historique ; à terme, unifier sur `ElementKey`.
 */
export type SpellElementKey = 'fire' | 'water' | 'earth' | 'air' | 'neutral'
const SPELL_TO_FR: Record<SpellElementKey, ElementKey> = {
  fire:    'feu',
  water:   'eau',
  earth:   'terre',
  air:     'air',
  neutral: 'neutre',
}
export function spellElementToKey(spellEl: SpellElementKey): ElementKey {
  return SPELL_TO_FR[spellEl]
}
