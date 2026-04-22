// Auto-morph au boot : détecte les ressources dont la data stockée ne matche
// pas le mapping courant (ex: name encore un objet multilingue au lieu d'un
// string FR) et ré-applique getRow en silence. Évite au user de cliquer
// manuellement sur "Re-transformer" à chaque évolution du code de mapping.

import { RESOURCES, tableFor } from '@/features/sync/resources'
import { morphResource } from '@/features/sync/syncEngine'

export interface AutoMorphReport {
  resource: string
  morphed: number
  reason: string
}

function isStaleRow(row: Record<string, unknown>, resourceKey: string): string | null {
  if (row.name != null && typeof row.name === 'object') return 'name est un objet multilingue'
  if (row.description != null && typeof row.description === 'object')
    return 'description est un objet multilingue'
  // Raw présent mais name toujours absent alors qu'un fallback existe → morph
  if (row.raw && typeof row.raw === 'object' && row.name == null) {
    const raw = row.raw as Record<string, unknown>
    if (raw.name != null || raw.shortName != null || raw.longName != null) {
      return 'name absent alors qu\u2019un fallback (name/shortName/longName) existe dans raw'
    }
  }

  // Checks spécifiques par ressource : détecte les champs dénormalisés manquants
  // ajoutés dans des versions plus récentes de `getRow`.
  if (resourceKey === 'achievement-objectives') {
    const criterion = (row.criterion as string | undefined) ?? ''
    if (/EM>\d+/.test(criterion)) {
      if (!Array.isArray(row.monsterRefs) || (row.monsterRefs as unknown[]).length === 0) {
        return 'monsterRefs absent alors que criterion référence des monstres'
      }
      if (/EM>\d+,-?\d+,d/.test(criterion) && !Array.isArray(row.monsterDungeonRefs)) {
        return 'monsterDungeonRefs absent alors que criterion contient le flag donjon'
      }
    }
  }

  return null
}

export async function autoMorphIfStale(): Promise<AutoMorphReport[]> {
  const reports: AutoMorphReport[] = []
  for (const spec of RESOURCES) {
    const table = tableFor(spec)
    const count = await table.count()
    if (count === 0) continue
    // On prend un échantillon (premier row) pour détecter la staleness.
    const sample = (await table.limit(1).first()) as Record<string, unknown> | undefined
    if (!sample) continue
    const reason = isStaleRow(sample, spec.key)
    if (!reason) continue

    let morphed = 0
    try {
      await morphResource(spec, (p) => {
        if (p.done) morphed = p.fetched
      })
      reports.push({ resource: spec.key, morphed, reason })
      console.info(`[auto-morph] ${spec.key} re-transformé (${morphed} rows) — ${reason}`)
    } catch (err) {
      console.warn(`[auto-morph] ${spec.key} échoué :`, err)
    }
  }
  return reports
}
