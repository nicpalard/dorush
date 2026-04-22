// Rendu du `readableCriterion` fourni par DofusDB sur /achievement-objectives.
// Structure (observée) :
//   [[ "Avoir tué ", { id, name:{fr,...}, ... }, " en ", "donjon" ]]
// Tableau extérieur = une condition (ou plusieurs jointes), tableau intérieur =
// séquence de segments (string littérale ou objet entité à nommer via .name FR).

import { toFr } from '@/lib/i18n'

export interface ReadableChunk {
  kind: 'text' | 'entity'
  text: string
  entityId?: number
  entityKind?: string   // monster, item, area, subarea... inféré du className
}

function entityKindFromClass(className: unknown): string | undefined {
  if (typeof className !== 'string') return undefined
  const lower = className.toLowerCase()
  if (lower.includes('monster')) return 'monster'
  if (lower.includes('item')) return 'item'
  if (lower.includes('quest')) return 'quest'
  if (lower.includes('achievement')) return 'achievement'
  if (lower.includes('area')) return 'area'
  if (lower.includes('subarea')) return 'subarea'
  if (lower.includes('spell')) return 'spell'
  if (lower.includes('breed')) return 'breed'
  return undefined
}

function normalizeSegment(seg: unknown): ReadableChunk {
  if (typeof seg === 'string') return { kind: 'text', text: seg }
  if (seg && typeof seg === 'object') {
    const obj = seg as Record<string, unknown>
    const name = toFr(obj.name as never) ?? toFr(obj.shortName as never)
    const id = typeof obj.id === 'number' ? obj.id : undefined
    const kind = entityKindFromClass(obj.className)
    if (name) {
      return { kind: 'entity', text: name, entityId: id, entityKind: kind }
    }
    // Fallback : si rien d'exploitable, on rend juste "[objet]"
    return { kind: 'text', text: `[#${id ?? '?'}]` }
  }
  return { kind: 'text', text: String(seg ?? '') }
}

/** Aplati un readableCriterion en liste de chunks prêts à rendre. */
export function flattenReadableCriterion(raw: unknown): ReadableChunk[] {
  if (!raw) return []
  // DofusDB wrap souvent dans [[...]] (un tableau externe avec une seule entrée).
  if (Array.isArray(raw)) {
    const chunks: ReadableChunk[] = []
    for (const outer of raw) {
      if (Array.isArray(outer)) {
        for (const seg of outer) chunks.push(normalizeSegment(seg))
      } else {
        chunks.push(normalizeSegment(outer))
      }
    }
    return chunks
  }
  return [normalizeSegment(raw)]
}

/** Version string unique (pour tooltips, chip). */
export function readableCriterionToText(raw: unknown): string {
  return flattenReadableCriterion(raw)
    .map((c) => c.text)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}
