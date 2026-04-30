// Évaluation d'un criterion DofusDB contre l'état courant d'un stuff +
// profil joueur. Cf. memory `reference_dofusdb_criterions.md` pour la liste
// exhaustive des préfixes vérifiée via l'endpoint /criterion.
//
// Évaluables avec le state d'un STUFF SEUL :
//   - PL (Niveau Joueur)        → stuff.targetLevel
//   - CP (PA courants)          → PA total (baseline + items + altération)
//   - CM (PM courants)          → PM total
//   - CS / Sd (Sagesse)         → Sagesse totale (base + parcho + items)
//   - CI / CA / CC / CV         → Intel / Agi / Chance / Vita totales
//   - Pk (Bonus de panoplies)   → somme (count - 1) sur les sets ≥ 2 items
//   - Pn (Emplacement)          → superTypeId X occupé/vide (via stuff.slots)
//
// Évaluables avec un PROFIL JOUEUR (CharacterSettings) :
//   - PG (Classe)        → breedId
//   - PS (Sexe)          → sex
//   - Ps (Alignement)    → alignmentSide
//   - Pa (Niv. align.)   → alignmentLevel
//   - PJ (Métier)        → jobLevels (id,niveau via args)
//   - PE (Abonnement)    → subscribed
//
// Toujours `failed` : BI ("Objet non équipable" — flag interdit).
//
// Tout le reste (Qa/Qo/Qf, PO, CW, Pm, PZ/PK, HA, HS, An, SG, …) dépend
// d'un état runtime non inférable d'un stuff → `unknown`. Le consommateur
// décide quoi en faire (UI affiche en jaune ; solver mode strict exclut).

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
   * SuperTypes occupés dans le stuff (via `SLOT_POSITION` de slots.ts).
   * Utilisé pour évaluer `Pn=X` / `Pn!X` où X est un superTypeId DofusDB.
   */
  occupiedPositions?: Set<number>

  /** Profil joueur — facultatifs. Si undefined, les criterions associés
   *  retournent `unknown` (politique d'évaluation décidée par le consommateur). */
  breedId?: number
  sex?: number          // 0=M, 1=F
  alignmentSide?: number // 0=Neutre, 1=Bonta, 2=Brakmar, 3=Sufokia
  alignmentLevel?: number
  subscribed?: boolean
  /** Niveau par job (clé = jobId DofusDB). */
  jobLevels?: Record<number, number>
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
    // ── Stat-based (toujours évaluables sur un stuff) ──
    case 'PL':
      return compare(ctx.level, atom.operator, target) ? 'ok' : 'failed'
    case 'CP':
      return compare(ctx.paTotal, atom.operator, target) ? 'ok' : 'failed'
    case 'CM':
      return compare(ctx.pmTotal, atom.operator, target) ? 'ok' : 'failed'
    case 'CS':
    case 'Sd': // alias "Sagesse"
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

    // ── Profil joueur (CharacterSettings) ──
    case 'PG':
      return ctx.breedId == null
        ? 'unknown'
        : compare(ctx.breedId, atom.operator, target) ? 'ok' : 'failed'
    case 'PS':
      return ctx.sex == null
        ? 'unknown'
        : compare(ctx.sex, atom.operator, target) ? 'ok' : 'failed'
    case 'Ps':
      return ctx.alignmentSide == null
        ? 'unknown'
        : compare(ctx.alignmentSide, atom.operator, target) ? 'ok' : 'failed'
    case 'Pa':
      return ctx.alignmentLevel == null
        ? 'unknown'
        : compare(ctx.alignmentLevel, atom.operator, target) ? 'ok' : 'failed'
    case 'PE': {
      if (ctx.subscribed == null) return 'unknown'
      const v = ctx.subscribed ? 1 : 0
      return compare(v, atom.operator, target) ? 'ok' : 'failed'
    }
    case 'PJ':
      return evalJobLevel(atom, ctx)

    // ── Toujours faux ──
    case 'BI':
      // "Objet non équipable" — flag dur côté DofusDB
      return 'failed'

    default:
      return 'unknown'
  }
}

/**
 * `PJ{op}<jobId>,<level>` — Métier de niveau X.
 * Format observé : `PJ=2,30` = "Être Bûcheron de niveau 30 ou +".
 * Si on ne sait pas le niveau du joueur dans ce métier → `unknown`.
 */
function evalJobLevel(atom: CriterionAtom, ctx: CriterionContext): CriterionStatus {
  const jobId = Number(atom.value)
  const targetLvl = Number(atom.args?.[0] ?? 0)
  if (!Number.isFinite(jobId) || jobId <= 0) return 'unknown'
  const playerLvl = ctx.jobLevels?.[jobId]
  if (playerLvl == null) return 'unknown'
  return compare(playerLvl, atom.operator, targetLvl) ? 'ok' : 'failed'
}

/**
 * `Pk{op}N` — Bonus de panoplie : somme sur toutes les panoplies actives
 * du nombre de bonus dégagés. Une panoplie de N items contribue (N - 1)
 * bonus quand N ≥ 2 (chaque palier au-dessus de 1 = 1 bonus).
 *
 *   2 items pano X         → 1 bonus
 *   3 items pano X         → 2 bonus
 *   2 items X + 2 items Y  → 1 + 1 = 2 bonus
 *
 *   Pk<3 → OK si la somme totale est strictement < 3
 */
function evalActivePanoplies(
  op: string,
  value: number,
  ctx: CriterionContext,
): CriterionStatus {
  const counts = ctx.setCountsBySetId
  if (!counts) return 'unknown'
  let bonusCount = 0
  for (const n of Object.values(counts)) {
    if (n >= 2) bonusCount += n - 1
  }
  return compare(bonusCount, op, value) ? 'ok' : 'failed'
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
