// Hooks pour récupérer les "meilleurs sorts" d'un stuff + classe.
//
// Pipeline :
//   breed.breedSpellsId → pour chaque spellId, récupérer le grade le plus
//   élevé débloqué au niveau du perso (stuff.targetLevel ?? 200).
//   Puis scoreSpellLevel(stuff) → tri desc par perAp → top N.

import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db, type SpellLevel, type Stuff, type Spell, type Breed } from '@/db/schema'
import { useStuffBonuses } from '@/features/stuffs/aggregate'
import {
  buildDamageContext,
  comboDamagePerTurn,
  scoreSpellLevel,
  type ComboTurnResult,
  type SpellDamageScore,
} from './damage'

/** Récupère le meilleur grade (= le plus haut) débloqué au niveau donné. */
function pickBestGrade(
  levels: SpellLevel[],
  playerLevel: number,
): SpellLevel | null {
  const eligible = levels.filter(
    (l) => (l.minPlayerLevel ?? 0) <= playerLevel,
  )
  if (eligible.length === 0) return null
  return eligible.reduce((best, cur) =>
    (cur.grade ?? 0) > (best.grade ?? 0) ? cur : best,
  )
}

export interface BestSpellRow {
  spell: Spell
  level: SpellLevel
  score: SpellDamageScore
}

/** Hook : top sorts d'une classe classés par dégâts/PA pour un stuff donné. */
export function useBestSpellsForStuff(
  stuff: Stuff,
  breedId: number | undefined,
  topN: number = 8,
): BestSpellRow[] {
  const bonuses = useStuffBonuses(stuff)
  const itemsBonus = bonuses.byCharId
  const effectiveLevel = stuff.targetLevel ?? 200

  const breed = useLiveQuery(
    () => (breedId != null ? db.breeds.get(breedId) : undefined),
    [breedId],
  ) as Breed | undefined

  const spellIds = useMemo(() => breed?.breedSpellsId ?? [], [breed])

  // Charge les sorts et leurs grades en batch.
  const data = useLiveQuery(
    async () => {
      if (spellIds.length === 0) return null
      const spells = await db.spells.where('id').anyOf(spellIds).toArray()
      const levels = await db.spellLevels
        .where('spellId')
        .anyOf(spellIds)
        .toArray()
      return { spells, levels }
    },
    [spellIds.join(',')],
  )

  return useMemo(() => {
    if (!data) return []
    const { spells, levels } = data

    // Regroupe les grades par spellId
    const levelsBySpell = new Map<number, SpellLevel[]>()
    for (const l of levels) {
      const sid = l.spellId
      if (sid == null) continue
      if (!levelsBySpell.has(sid)) levelsBySpell.set(sid, [])
      levelsBySpell.get(sid)!.push(l)
    }

    const ctx = buildDamageContext(stuff, itemsBonus)
    const rows: BestSpellRow[] = []

    for (const s of spells) {
      const grades = levelsBySpell.get(s.id) ?? []
      const best = pickBestGrade(grades, effectiveLevel)
      if (!best) continue
      const score = scoreSpellLevel(best, ctx)
      if (!score) continue
      rows.push({ spell: s, level: best, score })
    }

    rows.sort((a, b) => b.score.perTurn - a.score.perTurn)
    return rows.slice(0, topN)
  }, [data, stuff, itemsBonus, effectiveLevel, topN])
}

/** Pour chaque classe, les dégâts attendus par tour réalisables avec `stuff`
 *  en combinant ses sorts (greedy sur le PA pool du stuff, en respectant
 *  `maxCastPerTurn` sur chaque sort).
 *
 *  Trié desc par dmg/tour total. */
export interface BestBreedRow {
  breed: Breed
  combo: ComboTurnResult
  /** Sort "lead" (celui qui contribue le plus de dégâts) — pour l'UI. */
  leadSpell: Spell | null
  /** Résolution spellId → Spell pour les sorts du combo (affichage tooltip). */
  spellsBySpellId: Map<number, Spell>
}

export function useBestBreedsForStuff(
  stuff: Stuff,
  topN: number = 5,
): BestBreedRow[] {
  const bonuses = useStuffBonuses(stuff)
  const itemsBonus = bonuses.byCharId
  const effectiveLevel = stuff.targetLevel ?? 200

  // Charge toutes les classes + tous leurs sorts en une passe. C'est cher
  // mais reste raisonnable (19 classes × ~20 sorts × ~6 grades = quelques
  // milliers de rows, tout tient en RAM Dexie).
  const data = useLiveQuery(async () => {
    const breeds = await db.breeds.toArray()
    const allSpellIds = [
      ...new Set(breeds.flatMap((b) => b.breedSpellsId ?? [])),
    ]
    if (allSpellIds.length === 0) return { breeds, spellsById: new Map<number, Spell>(), levelsBySpell: new Map<number, SpellLevel[]>() }
    const spells = await db.spells.where('id').anyOf(allSpellIds).toArray()
    const levels = await db.spellLevels.where('spellId').anyOf(allSpellIds).toArray()

    const spellsById = new Map(spells.map((s) => [s.id, s]))
    const levelsBySpell = new Map<number, SpellLevel[]>()
    for (const l of levels) {
      const sid = l.spellId
      if (sid == null) continue
      if (!levelsBySpell.has(sid)) levelsBySpell.set(sid, [])
      levelsBySpell.get(sid)!.push(l)
    }
    return { breeds, spellsById, levelsBySpell }
  }, [])

  return useMemo(() => {
    if (!data) return []
    const { breeds, spellsById, levelsBySpell } = data
    // Le contexte de dégâts (caracs du stuff) est invariant sur toutes les classes.
    const ctx = buildDamageContext(stuff, itemsBonus)

    const rows: BestBreedRow[] = []
    for (const breed of breeds) {
      const spellIds = breed.breedSpellsId ?? []
      const scores: SpellDamageScore[] = []
      const spellById = new Map<number, Spell>()
      for (const sid of spellIds) {
        const spell = spellsById.get(sid)
        if (!spell) continue
        spellById.set(sid, spell)
        const grades = levelsBySpell.get(sid) ?? []
        const picked = pickBestGrade(grades, effectiveLevel)
        if (!picked) continue
        const sc = scoreSpellLevel(picked, ctx)
        if (!sc) continue
        scores.push(sc)
      }
      if (scores.length === 0) continue
      const combo = comboDamagePerTurn(scores, ctx)
      const leadSpell = combo.lead ? spellById.get(combo.lead.spellId) ?? null : null
      rows.push({ breed, combo, leadSpell, spellsBySpellId: spellById })
    }

    rows.sort((a, b) => b.combo.totalDamage - a.combo.totalDamage)
    return rows.slice(0, topN)
  }, [data, stuff, itemsBonus, effectiveLevel, topN])
}
