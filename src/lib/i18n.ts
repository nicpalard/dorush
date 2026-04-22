// DofusDB retourne les champs textuels sous forme d'objets multilingues
// { id, de, en, es, fr, pt } — même avec `?lang=fr`.
// Ce helper normalise ça en string FR (ou fallback).

export type LocalizedField =
  | string
  | null
  | undefined
  | { id?: string; de?: string; en?: string; es?: string; fr?: string; pt?: string }

const LANG_FALLBACK: Array<keyof Extract<LocalizedField, object>> = ['fr', 'en', 'es', 'de', 'pt']

export function toFr(value: LocalizedField): string | undefined {
  if (value == null) return undefined
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    for (const k of LANG_FALLBACK) {
      const v = value[k]
      if (typeof v === 'string' && v.length > 0) return v
    }
  }
  return undefined
}

/** Pour l'affichage : renvoie le nom FR ou un placeholder. */
export function displayName(value: LocalizedField, fallback = '—'): string {
  return toFr(value) ?? fallback
}
