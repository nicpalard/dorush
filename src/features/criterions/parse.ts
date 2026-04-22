// DEPRECATED — ne plus utiliser. Les mappings de préfixes étaient du guesswork
// (CP est en fait "PA", pas "Classe Pandawa" ; CM est "PM", pas "Compagnon").
//
// Utiliser à la place `features/criterions/dofusdb.ts::getReadableCriterion`
// qui appelle l'endpoint officiel `GET /criterion/<string>` et cache en Dexie.
//
// Le fichier est conservé uniquement pour référence historique et fallback
// ultra-minimal si l'API DofusDB n'est pas atteignable.

export type Operator = '=' | '!' | '>' | '<' | '>=' | '<=' | '!='

export interface CriterionAtom {
  prefix: string
  operator: Operator
  value: string
  args?: string[]     // "147,0,d" → ['0', 'd']
  raw: string
}

export interface CriterionGroup {
  kind: 'group'
  /** combiner = null pour un seul enfant, '&' ou '|' sinon */
  combinator: '&' | '|' | null
  children: CriterionNode[]
}

export type CriterionNode = CriterionAtom | CriterionGroup

const PREFIX_LABELS: Record<string, string> = {
  // Joueur
  PL: 'Niveau joueur',
  SC: 'Sexe',
  CB: 'Classe',         // Class (breed)
  CP: 'Classe',         // Alt class code
  CM: 'Compagnon',
  Ms: 'Mission',
  Mt: 'Mode',
  ST: 'Statut',
  // Possession / Objets
  PO: 'Objet possédé',
  OI: 'Objet équipé',
  Pn: 'Panoplie',
  Pm: 'Personnage',
  Pj: 'Succès de personnage',
  // Quêtes / Succès
  Qa: 'Quête',
  HA: 'Succès obtenu',
  HS: 'Étape de succès',
  // Monstres / Items
  EM: 'Monstre tué',
  HD: 'Item obtenu',
  EA: 'Exploit',
  EB: 'Invocation',
  BE: 'Bonus d\u2019événement',
  DD: 'Donjon terminé',
  // Zones
  Sc: 'Subarea',
  Az: 'Zone',
  CU: 'Classe de monture',
}

const OPERATOR_LABELS: Record<Operator, string> = {
  '=': '=',
  '!': '≠',
  '>': '>',
  '<': '<',
  '>=': '≥',
  '<=': '≤',
  '!=': '≠',
}

const ATOM_RE = /^([A-Za-z]{1,3})(>=|<=|!=|[=!><])(-?\d+(?:,[\w\d-]+)*)$/

function parseAtom(token: string): CriterionAtom | null {
  const m = token.match(ATOM_RE)
  if (!m) return null
  const [, prefix, op, rest] = m
  const parts = rest.split(',')
  return {
    prefix,
    operator: op as Operator,
    value: parts[0],
    args: parts.slice(1),
    raw: token,
  }
}

/** Tokenise une criterion en respectant les parenthèses et les combinators. */
function tokenize(input: string): CriterionNode {
  const src = input.trim()
  // Expression récursive : détecte parenthèses et splits par &/| au niveau 0.
  return parseExpr(src, 0, src.length)

  function parseExpr(s: string, start: number, end: number): CriterionNode {
    // Trim outer parentheses wrapping the whole range
    let a = start
    let b = end
    while (a < b && s[a] === ' ') a++
    while (b > a && s[b - 1] === ' ') b--
    if (s[a] === '(' && s[b - 1] === ')' && matchesWhole(s, a, b)) {
      return parseExpr(s, a + 1, b - 1)
    }

    // Split by top-level '&' or '|'
    const splits = splitTopLevel(s, a, b)
    if (splits.length === 1) {
      // Single atom or nested group
      const atom = parseAtom(s.slice(splits[0].start, splits[0].end).trim())
      if (atom) return atom
      // Non-atom, may be (A&B) — attempt again stripping spaces
      return { kind: 'group', combinator: null, children: [] }
    }

    // Determine dominant combinator (we assume homogeneous for simplicity)
    const combinator = splits[0].sep as '&' | '|'
    const children: CriterionNode[] = splits.map((part) => parseExpr(s, part.start, part.end))
    return { kind: 'group', combinator, children }
  }

  function matchesWhole(s: string, a: number, b: number): boolean {
    let depth = 0
    for (let i = a; i < b; i++) {
      const c = s[i]
      if (c === '(') depth++
      else if (c === ')') {
        depth--
        if (depth === 0 && i < b - 1) return false
      }
    }
    return depth === 0
  }

  function splitTopLevel(
    s: string,
    a: number,
    b: number,
  ): Array<{ start: number; end: number; sep: string }> {
    const parts: Array<{ start: number; end: number; sep: string }> = []
    let depth = 0
    let lastStart = a
    let lastSep = ''
    for (let i = a; i < b; i++) {
      const c = s[i]
      if (c === '(') depth++
      else if (c === ')') depth--
      else if (depth === 0 && (c === '&' || c === '|')) {
        parts.push({ start: lastStart, end: i, sep: lastSep })
        lastStart = i + 1
        lastSep = c
      }
    }
    parts.push({ start: lastStart, end: b, sep: lastSep })
    return parts
  }
}

function atomToReadable(atom: CriterionAtom): string {
  const label = PREFIX_LABELS[atom.prefix] ?? atom.prefix
  const op = OPERATOR_LABELS[atom.operator] ?? atom.operator
  const val = atom.value + (atom.args && atom.args.length > 0 ? ` (${atom.args.join(', ')})` : '')
  return `${label} ${op} ${val}`
}

function nodeToReadable(node: CriterionNode): string {
  if ('prefix' in node) return atomToReadable(node)
  if (node.children.length === 0) return ''
  if (node.combinator == null || node.children.length === 1) {
    return nodeToReadable(node.children[0])
  }
  const sep = node.combinator === '&' ? ' ET ' : ' OU '
  return '(' + node.children.map(nodeToReadable).join(sep) + ')'
}

/** Convertit une chaîne criterion en français lisible. */
export function readableCriterion(input: string | undefined): string {
  if (!input || !input.trim()) return ''
  try {
    const tree = tokenize(input)
    return nodeToReadable(tree)
      .replace(/^\(|\)$/g, '') // enlève les parens extérieures superflues
  } catch {
    return input
  }
}

/** Parse en arbre (utile pour rendu React plus riche si besoin plus tard). */
export function parseCriterionTree(input: string | undefined): CriterionNode | null {
  if (!input || !input.trim()) return null
  try {
    return tokenize(input)
  } catch {
    return null
  }
}
