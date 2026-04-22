// Client léger pour l'API DofusDB (https://api.dofusdb.fr/)
// Pagination FeathersJS : { total, limit, skip, data }

export const DOFUSDB_BASE = 'https://api.dofusdb.fr'
export const DEFAULT_LANG = 'fr'

export interface FeathersPage<T> {
  total: number
  limit: number
  skip: number
  data: T[]
}

export interface ListParams {
  lang?: string
  limit?: number
  skip?: number
  /**
   * Champs sélectionnés (?$select[]=foo&$select[]=bar).
   * Laisse undefined pour tout récupérer.
   */
  select?: string[]
  /** Filtres MongoDB-like supplémentaires (ex: { level: { $gte: 100 } }) */
  filter?: Record<string, unknown>
}

function buildQuery(params: ListParams): string {
  const qs = new URLSearchParams()
  qs.set('lang', params.lang ?? DEFAULT_LANG)
  if (params.limit != null) qs.set('$limit', String(params.limit))
  if (params.skip != null) qs.set('$skip', String(params.skip))
  if (params.select) {
    for (const f of params.select) qs.append('$select[]', f)
  }
  if (params.filter) {
    // Sérialise un filtre plat simple (pas de $ ops imbriqués pour l'instant)
    for (const [k, v] of Object.entries(params.filter)) {
      if (typeof v === 'object' && v !== null) {
        for (const [op, val] of Object.entries(v as Record<string, unknown>)) {
          qs.append(`${k}[${op}]`, String(val))
        }
      } else {
        qs.append(k, String(v))
      }
    }
  }
  return qs.toString()
}

export async function fetchPage<T = unknown>(
  resource: string,
  params: ListParams = {},
  signal?: AbortSignal,
): Promise<FeathersPage<T>> {
  const url = `${DOFUSDB_BASE}/${resource}?${buildQuery(params)}`
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) {
    throw new Error(`DofusDB ${resource} HTTP ${res.status}`)
  }
  return (await res.json()) as FeathersPage<T>
}

export async function fetchOne<T = unknown>(
  resource: string,
  id: number | string,
  params: { lang?: string } = {},
  signal?: AbortSignal,
): Promise<T> {
  const url = `${DOFUSDB_BASE}/${resource}/${id}?lang=${params.lang ?? DEFAULT_LANG}`
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`DofusDB ${resource}/${id} HTTP ${res.status}`)
  return (await res.json()) as T
}

/**
 * Itère sur toutes les pages d'une ressource. Yield chaque lot pour permettre
 * un écrit en base incrémental sans tout garder en mémoire.
 */
export async function* iteratePages<T = unknown>(
  resource: string,
  params: Omit<ListParams, 'skip'> = {},
  signal?: AbortSignal,
): AsyncGenerator<{ page: FeathersPage<T>; skip: number }, void, void> {
  const pageSize = params.limit ?? 50
  let skip = 0
  let total = Infinity
  while (skip < total) {
    const page = await fetchPage<T>(resource, { ...params, limit: pageSize, skip }, signal)
    total = page.total
    yield { page, skip }
    if (page.data.length === 0) break
    skip += page.data.length
  }
}
