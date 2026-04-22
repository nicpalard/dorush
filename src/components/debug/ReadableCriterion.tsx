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
    default:        return null
  }
}

function renderToken(t: Token, key: React.Key): React.ReactNode {
  if (t == null) return null

  // Opérateur ou texte brut
  if (typeof t === 'string') {
    if (t === '|') return <span key={key} className="mx-1.5 font-mono text-arcane-300">OU</span>
    if (t === '&') return <span key={key} className="mx-1.5 font-mono text-arcane-300">ET</span>
    return <span key={key}>{t}</span>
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
