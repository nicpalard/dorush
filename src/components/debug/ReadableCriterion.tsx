// Rendu d'une structure tokenisée fournie par DofusDB (format unifié /criterion/...
// et readableCriterion des achievement-objectives).
//
// Formats supportés :
//   - achievement-objectives.readableCriterion  : [["Avoir tué ", {monster}, " en ", "donjon"]]
//   - /criterion/CP<12|CM<6                     : [["PA < ","12"],"|",["PM < ","6"]]
//
// Les opérateurs "&" et "|" sont traduits en "ET"/"OU".

import { Link } from 'react-router-dom'
import { toFr } from '@/lib/i18n'

type Token = unknown

function entityKindFromClass(className: unknown): string | undefined {
  if (typeof className !== 'string') return undefined
  const l = className.toLowerCase()
  // ⚠ Ordre important — `SpellStateData.id` est un state id, pas un spell id.
  // Si on matchait "spell" avant "state", on linkerait vers /spells/<stateId>
  // (= un sort aléatoire). `state` n'a pas d'href → tombe en span simple.
  if (l.includes('state')) return 'state'
  if (l.includes('monster')) return 'monster'
  if (l.includes('item')) return 'item'
  if (l.includes('quest')) return 'quest'
  if (l.includes('achievement')) return 'achievement'
  if (l.includes('subarea')) return 'subarea'
  if (l.includes('area')) return 'area'
  if (l.includes('spell')) return 'spell'
  if (l.includes('breed')) return 'breed'
  if (l.includes('dungeon')) return 'dungeon'
  return undefined
}

function entityHref(kind: string | undefined, id: number | undefined): string | null {
  if (id == null) return null
  switch (kind) {
    case 'monster': return `/bestiary/${id}`
    case 'item':    return `/items/${id}`
    case 'breed':   return `/classes/${id}`
    case 'dungeon': return `/dungeons/${id}`
    case 'spell':   return `/spells/${id}`
    default:        return null
  }
}

/**
 * Expand les placeholders DofusDB non-résolus embarqués dans une string token.
 * Format : `{{<type>,<id>[,<subId>]::<fallback>}}`. Vu sur les criterions
 * d'état de sort (ex. "Être dans l'état {{spell,24629,1::Armé}}") quand
 * l'API ne résout pas l'état jusqu'au bout. On affiche le fallback, linké
 * vers la page de l'entité quand c'est possible.
 */
const PLACEHOLDER_RE = /\{\{([^}]+)\}\}/g

function renderStringWithPlaceholders(s: string, keyPrefix: React.Key): React.ReactNode {
  if (!s.includes('{{')) return <span key={keyPrefix}>{s}</span>

  const parts: React.ReactNode[] = []
  let lastIdx = 0
  let i = 0
  let match: RegExpExecArray | null
  PLACEHOLDER_RE.lastIndex = 0
  while ((match = PLACEHOLDER_RE.exec(s)) !== null) {
    if (match.index > lastIdx) {
      parts.push(<span key={`${keyPrefix}-t${i++}`}>{s.slice(lastIdx, match.index)}</span>)
    }
    const inner = match[1]
    const sep = inner.indexOf('::')
    const meta = sep >= 0 ? inner.slice(0, sep) : inner
    const fallback = sep >= 0 ? inner.slice(sep + 2) : inner
    const [type, idStr] = meta.split(',')
    const id = Number(idStr)
    const href = Number.isFinite(id) ? entityHref(type, id) : null
    if (href) {
      parts.push(
        <Link
          key={`${keyPrefix}-p${i++}`}
          to={href}
          className="text-gold-300 underline decoration-gold-500/40 hover:text-gold-100"
          onClick={(e) => e.stopPropagation()}
        >
          {fallback}
        </Link>,
      )
    } else {
      parts.push(
        <span key={`${keyPrefix}-p${i++}`} className="text-gold-300">{fallback}</span>,
      )
    }
    lastIdx = match.index + match[0].length
  }
  if (lastIdx < s.length) {
    parts.push(<span key={`${keyPrefix}-t${i++}`}>{s.slice(lastIdx)}</span>)
  }
  return <>{parts}</>
}

function renderToken(t: Token, key: React.Key): React.ReactNode {
  if (t == null) return null

  // Opérateur ou texte brut
  if (typeof t === 'string') {
    if (t === '|') return <span key={key} className="mx-1.5 font-mono text-arcane-300">OU</span>
    if (t === '&') return <span key={key} className="mx-1.5 font-mono text-arcane-300">ET</span>
    return renderStringWithPlaceholders(t, key)
  }

  // Array = séquence de sous-tokens
  if (Array.isArray(t)) {
    return <span key={key}>{t.map((s, i) => renderToken(s, `${key}-${i}`))}</span>
  }

  // Objet = entité avec .name + .className
  if (typeof t === 'object') {
    const obj = t as Record<string, unknown>
    const name =
      toFr(obj.name as never) ??
      toFr(obj.shortName as never) ??
      `#${obj.id ?? '?'}`

    // Cas spécial : le nom contient un placeholder DofusDB non-résolu
    // (`{{spell,24629,1::Armé}}` sur les SpellStateData). Le placeholder
    // porte une référence PLUS spécifique (spell 24629) que l'objet englobant
    // (SpellStateData id=3360) — on rend via `renderStringWithPlaceholders`
    // sans wrap extérieur pour éviter des liens Dofus imbriqués invalides.
    if (name.includes('{{')) {
      return (
        <span key={key} className="text-gold-300">
          {renderStringWithPlaceholders(name, `${key}-n`)}
        </span>
      )
    }

    const kind = entityKindFromClass(obj.className)
    const id = typeof obj.id === 'number' ? obj.id : undefined
    const href = entityHref(kind, id)
    if (href) {
      return (
        <Link
          key={key}
          to={href}
          className="text-gold-300 underline decoration-gold-500/40 hover:text-gold-100"
          onClick={(e) => e.stopPropagation()}
        >
          {name}
        </Link>
      )
    }
    return <span key={key} className="text-gold-300">{name}</span>
  }

  return <span key={key}>{String(t)}</span>
}

export function ReadableCriterion({
  tokens,
  className = '',
}: {
  tokens: unknown
  className?: string
}) {
  if (tokens == null) return null
  if (Array.isArray(tokens)) {
    return (
      <span className={className}>
        {tokens.map((t, i) => renderToken(t, i))}
      </span>
    )
  }
  return <span className={className}>{renderToken(tokens, 0)}</span>
}
