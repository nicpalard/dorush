// Filtrage des items qu'un joueur normal ne peut pas équiper — items modo,
// staff, prysmaradites consommables, etc.

import type { Item } from '@/db/schema'

/**
 * Préfixes de criterions réservés au staff DofusDB. La signification précise
 * varie (statut compte / permission / niveau staff) et DofusDB ne les traduit
 * pas via l'endpoint /criterion. On les considère tous comme "non-équipables
 * par un joueur normal".
 *
 *   - KQ / KS / KK / KE : flags d'équipe Ankama (Knowledge Quality, Customer
 *     Service, Manager…)
 *   - KP                : autre flag admin observé
 *   - PX                : Player status / type de compte (utilisé par les
 *     items "(MJ)" comme le "Surpuissant Chacha de Combat (MJ)" et compagnie)
 */
const IMPOSSIBLE_CRITERION_RE = /\b(KQ|KS|KK|KE|KP|PX)[!=<>]/

/**
 * Détection par nom : certains items MJ n'ont pas de criterion (champ vide)
 * mais ont leur tag dans le nom : "(MJ)", "(Modérateur)", "(Mod)".
 * Match case-insensitive.
 */
const STAFF_NAME_RE = /\((mj|mod[ée]rateur|mod|admin|gm)\)/i

/** True si l'item ne peut PAS être équipé par un joueur normal et doit être
 *  écarté du pool de candidats.
 *  N.B. : on n'exclut PAS les prysmaradites (typeId 217) — elles sont
 *  équipables (uniquement slot dofus1, géré côté snapshot via
 *  `isTypeAllowedAtSlot`). */
export function isImpossibleItem(item: Item): boolean {
  const criterion = (item.raw as { criterions?: string } | undefined)?.criterions
  if (criterion && IMPOSSIBLE_CRITERION_RE.test(criterion)) return true

  if (item.name && STAFF_NAME_RE.test(item.name)) return true

  return false
}
