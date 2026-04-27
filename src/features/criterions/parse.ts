// Parser d'expressions de criterion Dofus vers un AST.
//
// Les libellés humains ("Succès obtenu", "PA ≥ 12"…) NE SONT PAS rendus ici :
// DofusDB expose l'endpoint `GET /criterion/<expr>?lang=fr` qui retourne une
// forme tokenisée lisible — consommé via `features/criterions/dofusdb.ts`.
// Ce module ne sert qu'à l'évaluation locale (est-ce que le criterion passe
// ou non ?) — cf. `features/criterions/evaluate.ts::evaluateCriterion`.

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
  return parseExpr(src, 0, src.length)

  function parseExpr(s: string, start: number, end: number): CriterionNode {
    let a = start
    let b = end
    while (a < b && s[a] === ' ') a++
    while (b > a && s[b - 1] === ' ') b--
    if (s[a] === '(' && s[b - 1] === ')' && matchesWhole(s, a, b)) {
      return parseExpr(s, a + 1, b - 1)
    }

    const splits = splitTopLevel(s, a, b)
    if (splits.length === 1) {
      const atom = parseAtom(s.slice(splits[0].start, splits[0].end).trim())
      if (atom) return atom
      return { kind: 'group', combinator: null, children: [] }
    }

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

/** Parse une chaîne criterion en AST, utilisé par `evaluateCriterion`. */
export function parseCriterionTree(input: string | undefined): CriterionNode | null {
  if (!input || !input.trim()) return null
  try {
    return tokenize(input)
  } catch {
    return null
  }
}
