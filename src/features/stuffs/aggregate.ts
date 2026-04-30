// Agrégation des bonus de stats pour un stuff.
//
// Deux sources de bonus :
//   1) les `effects` de chaque item équipé (parsés depuis raw.effects de DofusDB)
//   2) les bonus de panoplie : un itemSet a un tableau `effects[count-1]` qui
//      donne le tier de bonus actif selon le nombre d'items équipés du set.
//      Les tiers remplacent (pas cumulatifs) : 4 items équipés → effects[3] uniquement.
//
// Le résultat est une map `byCharId: Record<DofusDBCharId, signedAmount>`.
// On somme les valeurs sans distinguer flat vs %, car les IDs de caractéristique
// sont déjà distincts dans DofusDB (ex: 33 = Rés. Terre %, 54 = Rés. Terre flat).

import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Effect, type Item, type Stuff } from '@/db/schema'
import { inferEffectSign, type RawItemEffect } from '@/features/items/effects'

export interface ActiveSetBonus {
  setId: number
  name: string
  /** Nombre d'items du set actuellement équipés dans le stuff. */
  count: number
  /** Bonus ajoutés par ce tier, par char id DofusDB. */
  byCharId: Record<number, number>
}

export interface AggregatedBonuses {
  /** Somme totale par characteristic DofusDB id (items + panoplies). */
  byCharId: Record<number, number>
  /** Contribution propre des items (hors panoplies), pour debug / affichage. */
  itemsOnly: Record<number, number>
  /** Panoplies actives (≥ 2 items équipés du même set). */
  activeSets: ActiveSetBonus[]
  /**
   * Indique pour chaque char id si les effets qui l'alimentent sont exprimés
   * en % (source : `effect.isInPercent` côté DofusDB). Utilisé pour afficher
   * systématiquement le bon suffixe sans avoir à hardcoder par char.
   */
  isPercentByCharId: Record<number, boolean>
  /** Nombre d'items équipés par itemSetId (utilisé pour Pn criterion). */
  setCountsBySetId: Record<number, number>
}

const EMPTY: AggregatedBonuses = {
  byCharId: {},
  itemsOnly: {},
  activeSets: [],
  isPercentByCharId: {},
  setCountsBySetId: {},
}

export function accumulateEffects(
  target: Record<number, number>,
  effects: RawItemEffect[] | undefined,
  effectsById: Map<number, Effect>,
  isPercentOut?: Record<number, boolean>,
): void {
  if (!Array.isArray(effects)) return
  for (const raw of effects) {
    const ef = raw.effectId != null ? effectsById.get(raw.effectId) : undefined
    // Les effets offensifs d'arme (category=2 : lignes de dégâts élémentaires
    // et vols de stat sur hit) ne sont PAS des bonus permanents à cumuler
    // dans les totaux de stuff. Ils vivent dans la section "Attaques" côté UI.
    if (ef?.category === 2) continue
    const charId = raw.characteristic ?? ef?.characteristic
    // char <= 0 → pas un stat (ex: char=-1 dans les anciennes formes plates
    // d'effect ligne de dégâts qui aurait échappé au filtre category).
    if (charId == null || charId <= 0) continue
    // On prend le MAX absolu du range d'effet (`from`/`to`). Convention DofusDB :
    // généralement `from` ≤ `to`, mais on passe par Math.max pour être robuste
    // aux cas où un seul des deux est renseigné (valeur fixe) ou si l'ordre est
    // inversé. C'est le jet max de l'item — ce qu'on veut pour planifier un
    // stuff "forgé au max" sans avoir à y penser.
    const amount = Math.max(Math.abs(raw.from ?? 0), Math.abs(raw.to ?? 0))
    if (amount === 0) continue
    const sign = inferEffectSign(ef)
    target[charId] = (target[charId] ?? 0) + amount * sign
    if (isPercentOut && ef?.isInPercent) {
      isPercentOut[charId] = true
    }
  }
}

/**
 * Hook live Dexie qui recalcule les bonus dès qu'un item ou un set est modifié.
 * Dépendances : on re-run quand `stuff.slots` change (sérialisé en string).
 */
export function useStuffBonuses(stuff: Stuff | undefined): AggregatedBonuses {
  const slotsKey = JSON.stringify(stuff?.slots ?? {})

  return (
    useLiveQuery(
      async () => {
        if (!stuff) return EMPTY

        const equippedIds = Object.values(stuff.slots).filter(
          (n): n is number => typeof n === 'number',
        )
        if (equippedIds.length === 0) return EMPTY

        const [items, effectsRows] = await Promise.all([
          db.items.where('id').anyOf(equippedIds).toArray(),
          db.effects.toArray(),
        ])
        const effectsById = new Map(effectsRows.map((e) => [e.id, e]))

        // --- Bonus par item ---
        const itemsOnly: Record<number, number> = {}
        const isPercentByCharId: Record<number, boolean> = {}
        for (const item of items) {
          const rawEffects = (item.raw as { effects?: RawItemEffect[] } | undefined)?.effects
          accumulateEffects(itemsOnly, rawEffects, effectsById, isPercentByCharId)
        }

        // --- Bonus de panoplie ---
        // DofusDB utilise `itemSetId = -1` (ou 0) pour signifier "pas de
        // panoplie". On les écarte explicitement, sinon ces items sont
        // comptés ensemble comme s'ils formaient un set "-1" géant et
        // déclenchent à tort des bonus + cassent la formule `Pk`.
        const setCounts = new Map<number, number>()
        for (const item of items) {
          if (item.itemSetId == null || item.itemSetId <= 0) continue
          setCounts.set(item.itemSetId, (setCounts.get(item.itemSetId) ?? 0) + 1)
        }

        const activeSets: ActiveSetBonus[] = []
        for (const [setId, count] of setCounts.entries()) {
          if (count < 2) continue
          const set = await db.itemSets.get(setId)
          if (!set) continue
          const tier = (set.raw as { effects?: RawItemEffect[][] } | undefined)?.effects?.[count - 1]
          const setBonuses: Record<number, number> = {}
          accumulateEffects(setBonuses, tier, effectsById, isPercentByCharId)
          activeSets.push({
            setId,
            name: set.name ?? `Panoplie #${setId}`,
            count,
            byCharId: setBonuses,
          })
        }

        // Tri des panoplies actives par nombre d'items décroissant
        activeSets.sort((a, b) => b.count - a.count)

        // --- Fusion items + panoplies ---
        const byCharId: Record<number, number> = { ...itemsOnly }
        for (const set of activeSets) {
          for (const [charIdStr, amount] of Object.entries(set.byCharId)) {
            const charId = Number(charIdStr)
            byCharId[charId] = (byCharId[charId] ?? 0) + amount
          }
        }

        const setCountsBySetId: Record<number, number> = {}
        for (const [setId, count] of setCounts.entries()) {
          setCountsBySetId[setId] = count
        }

        return { byCharId, itemsOnly, activeSets, isPercentByCharId, setCountsBySetId }
      },
      [stuff?.id, slotsKey],
      EMPTY,
    ) ?? EMPTY
  )
}

/** Lit un bonus item par id de caractéristique (0 si absent). */
export function bonusFor(agg: AggregatedBonuses | undefined, charId: number): number {
  return agg?.byCharId[charId] ?? 0
}

/**
 * Hook global : map char id → true si AU MOINS un effet pour cette char est
 * marqué `isInPercent` dans la table /effects de DofusDB.
 *
 * Sert à suffixer systématiquement "%" sur l'affichage sans hardcoder
 * char-par-char dans l'UI. En pratique chaque char est consistent
 * (soit toujours en %, soit toujours flat — DofusDB a des IDs distincts pour
 * "Poussée flat" (84) et "Poussée %" (158) par exemple).
 */
export function useCharIsPercent(): Record<number, boolean> {
  return (
    useLiveQuery(
      async () => {
        const effects = await db.effects.toArray()
        const out: Record<number, boolean> = {}
        for (const e of effects) {
          if (e.isInPercent && typeof e.characteristic === 'number') {
            out[e.characteristic] = true
          }
        }
        return out
      },
      [],
      {},
    ) ?? {}
  )
}

/** Nombre d'items équipés d'une panoplie donnée, pour affichage. */
export function itemsInSet(items: Item[], setId: number): number {
  return items.filter((it) => it.itemSetId === setId).length
}
