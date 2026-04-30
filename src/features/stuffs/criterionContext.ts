// Construction du `CriterionContext` à partir d'un Stuff + ses bonus aggregés.
//
// Source de vérité unique pour évaluer si un item équipé respecte ses critères
// d'équipement. Utilisé par :
//   - `StuffDetailPage` : badge rouge sur les slots invalides
//   - `StuffCard`       : même badge dans la liste /stuffs (preview)
//   - tout autre composant qui aurait besoin d'évaluer un item dans le
//     contexte d'un stuff
//
// Convention : `stuff.targetLevel` est le niveau du PERSO (= ce que demande
// le criterion `PL`). Si non défini, fallback à 200 (= "perso max"). On n'utilise
// PAS le niveau dérivé (= max(item.level)) parce que c'est sémantiquement le
// niveau de l'ITEM, pas du joueur.
//
// Préviser un override de slots : utile pour le mode auto-gen qui simule un
// build alternatif (`proposedSlots`) sans modifier le stuff sauvé.
import type { Stuff } from '@/db/schema'
import type { CharacterSettings } from '@/features/character/settings'
import type { CriterionContext } from '@/features/criterions/evaluate'
import type { AggregatedBonuses } from '@/features/stuffs/aggregate'
import { SLOT_POSITION, type StuffSlotId } from '@/features/stuffs/slots'
import {
  basePaAtLevel,
  BASE_PM,
  itemBonusFor,
  statTotal,
} from '@/features/stuffs/stats'

const CHAR_PA = 1
const CHAR_PM = 23

/**
 * Construit le `CriterionContext` standard pour un stuff donné.
 *
 * @param stuff       Stuff (source pour targetLevel, base, parcho, alteration)
 * @param bonuses     Bonus aggrégés via `useStuffBonuses(stuff)`
 * @param overrideSlots Optionnel — si fourni, remplace `stuff.slots` pour le
 *                      calcul des `occupiedPositions` (utilisé par l'auto-gen
 *                      qui prévisualise un build alternatif).
 * @param characterSettings Profil joueur (classe, sexe, alignement, abo,
 *                      jobs) — alimente les criterions `PG`/`PS`/`Ps`/`Pa`/
 *                      `PE`/`PJ`. Sans ces données, ces criterions retournent
 *                      `unknown`.
 */
export function buildStuffCriterionContext(
  stuff: Stuff,
  bonuses: AggregatedBonuses,
  overrideSlots?: Partial<Record<StuffSlotId, number | null | undefined>>,
  characterSettings?: CharacterSettings,
): CriterionContext {
  const itemsBonus = bonuses.byCharId
  const effectiveLevel =
    stuff.targetLevel && stuff.targetLevel > 0 ? stuff.targetLevel : 200
  const alterationOn = stuff.alterationEnabled !== false
  const altBonus = alterationOn ? 1 : 0

  const paTotal = basePaAtLevel(effectiveLevel) + itemBonusFor(itemsBonus, CHAR_PA) + altBonus
  const pmTotal = BASE_PM + itemBonusFor(itemsBonus, CHAR_PM) + altBonus

  const slotsForCriterions = overrideSlots ?? stuff.slots
  const occupiedPositions = new Set<number>()
  for (const slotId of Object.keys(slotsForCriterions) as StuffSlotId[]) {
    if (slotsForCriterions[slotId] != null) {
      occupiedPositions.add(SLOT_POSITION[slotId])
    }
  }

  return {
    level: effectiveLevel,
    paTotal,
    pmTotal,
    strength:     statTotal(stuff.base, stuff.parcho, itemsBonus, 'strength'),
    chance:       statTotal(stuff.base, stuff.parcho, itemsBonus, 'chance'),
    intelligence: statTotal(stuff.base, stuff.parcho, itemsBonus, 'intelligence'),
    agility:      statTotal(stuff.base, stuff.parcho, itemsBonus, 'agility'),
    wisdom:       statTotal(stuff.base, stuff.parcho, itemsBonus, 'wisdom'),
    vitality:     statTotal(stuff.base, stuff.parcho, itemsBonus, 'vitality'),
    setCountsBySetId: bonuses.setCountsBySetId,
    occupiedPositions,
    breedId:        characterSettings?.breedId,
    sex:            characterSettings?.sex,
    alignmentSide:  characterSettings?.alignmentSide,
    alignmentLevel: characterSettings?.alignmentLevel,
    subscribed:     characterSettings?.subscribed,
    jobLevels:      characterSettings?.jobLevels,
  }
}
