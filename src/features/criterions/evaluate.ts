// Évaluation d'un criterion DofusDB contre l'état courant d'un stuff.
//
// Préfixes évaluables (confirmés via l'endpoint DofusDB /criterion/...) :
//   - PL (Niveau Joueur)        → stuff.targetLevel
//   - CP (PA courants)          → PA total (baseline + items + altération)
//   - CM (PM courants)          → PM total
//   - CS (Capital Sagesse)      → Sagesse totale (base + parcho + items)
//   - CI (Capital Intelligence) → Intel totale
//   - CA (Capital Agilité)      → Agi totale
//   - CC (Capital Chance)       → Chance totale
//   - CV (Capital Vitalité)     → Vitalité totale (stat investie, PAS les PV)
//   - Pk (Bonus de panoplies)   → nombre de sets dont le bonus est actif (≥ 2 items)
//   - Pn (Emplacement)          → slot position X occupé ou non (via stuff.slots)
//
// Tout le reste (PJ, Qa, BI, PX, Qo, Ps, OS, Sc, PS, PO, Qf, Pm, PG, Pa, Sd,
// PZ, PE, SG, PK, CW, …) concerne des états de jeu (quêtes, succès, items
// possédés, prismes, events…) qu'on ne peut pas inférer depuis un stuff seul
// → `unknown`. Traité comme "OK par défaut" par le consommateur pour ne pas
// passer tout le stuff en rouge à cause de conditions indécidables.

import { parseCriterionTree, type CriterionAtom, type CriterionNode } from './parse'

export interface CriterionContext {
  /** Niveau effectif du perso (stuff.targetLevel ?? 200). */
  level: number
  /** PA total effectif (baseline + items + altération). */
  paTotal: number
  /** PM total effectif (baseline + items + altération). */
  pmTotal: number
  /** Totaux des 6 caractéristiques (base + parcho + items). */
  strength: number
  chance: number
  intelligence: number
  agility: number
  wisdom: number
  vitality: number
  /**
   * Nombre d'items équipés par itemSetId. Dérivé pour évaluer `Pk`
   * (nombre de panoplies avec bonus actif = nombre de sets avec count ≥ 2).
   */
  setCountsBySetId?: Record<number, number>
  /**
   * Positions de slot occupées dans le stuff. Clé = position DofusDB
   * (0=amulette, 1=arme, 2=anneau, 3=ceinture, 4=anneau2, 5=bottes,
   * 6=chapeau, 7=cape, 8=familier, 9-14=dofus, 15=bouclier).
   * Utilisé pour évaluer `Pn=X` / `Pn!X`.
   */
  occupiedPositions?: Set<number>
}

export type CriterionStatus = 'ok' | 'failed' | 'unknown'

/**
 * Résultat global d'une criterion :
 *   - `ok`       : tout ce qu'on sait évaluer est vrai
 *   - `failed`   : au moins un atome évaluable est faux (combiné selon la logique)
 *   - `unknown`  : aucune information décisive (à traiter comme OK par défaut)
 */
export function evaluateCriterion(
  criterion: string | undefined | null,
  ctx: CriterionContext,
): CriterionStatus {
  if (!criterion || !criterion.trim()) return 'ok'
  const tree = parseCriterionTree(criterion)
  if (!tree) return 'unknown'
  return evalNode(tree, ctx)
}

function evalNode(node: CriterionNode, ctx: CriterionContext): CriterionStatus {
  if ('prefix' in node) return evalAtom(node, ctx)
  if (node.children.length === 0) return 'unknown'

  const results = node.children.map((c) => evalNode(c, ctx))

  if (node.combinator === '|') {
    // Un seul enfant OK suffit. Sinon, si au moins un unknown, unknown.
    if (results.includes('ok')) return 'ok'
    if (results.includes('unknown')) return 'unknown'
    return 'failed'
  }

  // Combinator '&' (ou null pour un seul enfant) : tout doit passer.
  if (results.includes('failed')) return 'failed'
  if (results.includes('unknown')) return 'unknown'
  return 'ok'
}

function evalAtom(atom: CriterionAtom, ctx: CriterionContext): CriterionStatus {
  const target = Number(atom.value)
  if (!Number.isFinite(target)) return 'unknown'

  switch (atom.prefix) {
    case 'PL':
      return compare(ctx.level, atom.operator, target) ? 'ok' : 'failed'
    case 'CP':
      return compare(ctx.paTotal, atom.operator, target) ? 'ok' : 'failed'
    case 'CM':
      return compare(ctx.pmTotal, atom.operator, target) ? 'ok' : 'failed'
    case 'CS':
      return compare(ctx.wisdom, atom.operator, target) ? 'ok' : 'failed'
    case 'CI':
      return compare(ctx.intelligence, atom.operator, target) ? 'ok' : 'failed'
    case 'CA':
      return compare(ctx.agility, atom.operator, target) ? 'ok' : 'failed'
    case 'CC':
      return compare(ctx.chance, atom.operator, target) ? 'ok' : 'failed'
    case 'CV':
      return compare(ctx.vitality, atom.operator, target) ? 'ok' : 'failed'
    case 'Pk':
      return evalActivePanoplies(atom.operator, target, ctx)
    case 'Pn':
      return evalSlotOccupied(atom.operator, target, ctx)
    default:
      return 'unknown'
  }
}

/**
 * `Pk{op}N` — Bonus de panoplies (nombre de sets avec bonus actif).
 * Un set a son bonus actif dès qu'au moins 2 items de ce set sont équipés.
 *
 *   Pk<3 → OK si moins de 3 panoplies sont actives sur le stuff
 */
function evalActivePanoplies(
  op: string,
  value: number,
  ctx: CriterionContext,
): CriterionStatus {
  const counts = ctx.setCountsBySetId
  if (!counts) return 'unknown'
  let activeCount = 0
  for (const n of Object.values(counts)) {
    if (n >= 2) activeCount += 1
  }
  return compare(activeCount, op, value) ? 'ok' : 'failed'
}

/**
 * `Pn{op}X` — Emplacement/slot. X est une position DofusDB (0..15).
 * Convention : `Pn=X` = slot X occupé, `Pn!X` = slot X vide.
 *
 *   Pn!8 → OK si le slot familier (position 8) est vide
 */
function evalSlotOccupied(
  op: string,
  position: number,
  ctx: CriterionContext,
): CriterionStatus {
  const occupied = ctx.occupiedPositions
  if (!occupied) return 'unknown'
  const isOccupied = occupied.has(position)
  if (op === '=') return isOccupied ? 'ok' : 'failed'
  if (op === '!' || op === '!=') return !isOccupied ? 'ok' : 'failed'
  // Opérateurs <, >, etc. ne sont pas significatifs sur une position
  return 'unknown'
}

function compare(a: number, op: string, b: number): boolean {
  switch (op) {
    case '=':  return a === b
    case '!':
    case '!=': return a !== b
    case '>':  return a > b
    case '<':  return a < b
    case '>=': return a >= b
    case '<=': return a <= b
    default:   return false
  }
}
