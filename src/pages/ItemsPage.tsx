import { useState, useMemo, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item, type ItemType } from '@/db/schema'
import { clsx } from '@/lib/clsx'
import { RawButton } from '@/components/debug/RawButton'

// DofusDB categoryId mapping — confirmé via /item-types
const CATEGORIES = [
  { id: 0, key: 'equipment',   label: 'Équipement',  icon: '🛡', desc: 'Ce qui se porte' },
  { id: 2, key: 'resource',    label: 'Ressources',  icon: '🪵', desc: 'Matériaux / drops' },
  { id: 1, key: 'consumable',  label: 'Consommables', icon: '🧪', desc: 'Potions, pains, parchos' },
  { id: 3, key: 'quest',       label: 'Quête',        icon: '📜', desc: 'Objets de quête' },
  { id: 4, key: 'misc',        label: 'Divers',       icon: '✨', desc: 'Mutations, bénédictions, etc.' },
] as const

type CategoryKey = typeof CATEGORIES[number]['key']

export function ItemsPage() {
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [category, setCategory] = useState<CategoryKey>(
    (params.get('cat') as CategoryKey) || 'equipment',
  )
  const [superTypeFilter, setSuperTypeFilter] = useState<number | 'all'>('all')

  useEffect(() => {
    const next = new URLSearchParams()
    if (query) next.set('q', query)
    next.set('cat', category)
    setParams(next, { replace: true })
  }, [query, category, setParams])

  const totalCount = useLiveQuery(() => db.items.count(), [], 0) ?? 0
  const types = useLiveQuery(() => db.itemTypes.toArray(), [], [])
  const superTypes = useLiveQuery(() => db.itemSuperTypes.toArray(), [], [])

  const typesById = useMemo(() => new Map((types ?? []).map((t) => [t.id, t])), [types])
  const superTypesById = useMemo(
    () => new Map((superTypes ?? []).map((s) => [s.id, s])),
    [superTypes],
  )

  // IDs des item-types de la catégorie active
  const activeCatId = CATEGORIES.find((c) => c.key === category)!.id
  const typeIdsInCategory = useMemo(
    () => (types ?? []).filter((t) => t.categoryId === activeCatId).map((t) => t.id),
    [types, activeCatId],
  )

  // Super-types distincts présents dans la catégorie active
  const superTypesInCategory = useMemo(() => {
    const ids = new Set<number>()
    for (const t of types ?? []) {
      if (t.categoryId === activeCatId && t.superTypeId != null) ids.add(t.superTypeId)
    }
    return [...ids]
      .map((id) => ({ id, name: superTypesById.get(id)?.name ?? `#${id}` }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [types, activeCatId, superTypesById])

  // Compteurs par catégorie (pour affichage onglets)
  const countsByCategory = useLiveQuery(
    async () => {
      const counts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 }
      const typeToCat = new Map<number, number>()
      const ts = await db.itemTypes.toArray()
      for (const t of ts) if (t.categoryId != null) typeToCat.set(t.id, t.categoryId)
      // Si l'item a déjà categoryId dénormalisé on l'utilise, sinon on passe par typeId
      await db.items.each((it) => {
        const cat = it.categoryId ?? (it.typeId != null ? typeToCat.get(it.typeId) : undefined)
        if (cat != null) counts[cat] = (counts[cat] ?? 0) + 1
      })
      return counts
    },
    [],
    { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 } as Record<number, number>,
  ) as Record<number, number>

  // Liste filtrée
  const items = useLiveQuery(
    async (): Promise<Item[]> => {
      const q = query.trim().toLowerCase()
      const typeIdsFilter = superTypeFilter === 'all'
        ? typeIdsInCategory
        : typeIdsInCategory.filter((tid) => {
            const t = typesById.get(tid)
            return t?.superTypeId === superTypeFilter
          })
      if (typeIdsFilter.length === 0) return []

      const results: Item[] = []
      await db.items
        .where('typeId')
        .anyOf(typeIdsFilter)
        .filter((it) => !q || (it.name ?? '').toLowerCase().includes(q))
        .until(() => results.length >= 300)
        .each((it) => {
          results.push(it)
        })
      // Tri : par niveau décroissant
      results.sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
      return results
    },
    [query, superTypeFilter, typeIdsInCategory, typesById],
    [],
  )

  const hasItems = totalCount > 0
  const typesReady = (types?.length ?? 0) > 0

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="heading-dofus text-3xl">Items</h1>
          <p className="text-sm text-gold-200/70 mt-1">
            {totalCount.toLocaleString('fr-FR')} items en base ·{' '}
            <Link to="/sync" className="underline decoration-gold-500/60 hover:text-gold-100">
              synchroniser
            </Link>
          </p>
        </div>
      </header>

      {/* Tabs catégorie */}
      <div className="panel-parchment p-2 flex flex-wrap gap-1">
        {CATEGORIES.map((c) => {
          const count = countsByCategory[c.id] ?? 0
          const active = c.key === category
          return (
            <button
              key={c.key}
              onClick={() => {
                setCategory(c.key)
                setSuperTypeFilter('all')
              }}
              className={clsx(
                'px-4 py-2 rounded-sm border transition-all flex items-center gap-2 font-display uppercase tracking-wider text-sm',
                active
                  ? 'border-gold-500 bg-gold-700/20 text-gold-50 shadow-glow'
                  : 'border-gold-800/40 text-gold-200/70 hover:border-gold-600/60 hover:text-gold-100',
              )}
              title={c.desc}
            >
              <span>{c.icon}</span>
              <span>{c.label}</span>
              <span className="font-mono text-[10px] opacity-70">
                {count.toLocaleString('fr-FR')}
              </span>
            </button>
          )
        })}
      </div>

      {/* Filtres secondaires */}
      <div className="panel-parchment p-4 space-y-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Rechercher dans ${CATEGORIES.find((c) => c.key === category)!.label.toLowerCase()}…`}
          className="w-full bg-ink-800 border border-gold-800/60 rounded-sm px-3 py-2 font-body text-gold-50 placeholder:text-gold-300/40 focus:outline-none focus:border-gold-500"
        />
        {superTypesInCategory.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            <FilterChip
              active={superTypeFilter === 'all'}
              onClick={() => setSuperTypeFilter('all')}
            >
              Tout ({typeIdsInCategory.length} types)
            </FilterChip>
            {superTypesInCategory.map((s) => (
              <FilterChip
                key={s.id}
                active={superTypeFilter === s.id}
                onClick={() => setSuperTypeFilter(s.id)}
              >
                {s.name}
              </FilterChip>
            ))}
          </div>
        )}
      </div>

      {!hasItems ? (
        <div className="panel-parchment p-10 text-center text-gold-200/70">
          Aucun item en base. <Link to="/sync" className="underline">Synchroniser</Link>.
        </div>
      ) : !typesReady ? (
        <div className="panel-parchment p-10 text-center text-gold-200/70">
          Pour catégoriser les items, il faut synchroniser <span className="font-mono">item-types</span> et{' '}
          <span className="font-mono">item-super-types</span>.{' '}
          <Link to="/sync" className="underline">Aller à la Sync</Link>.
        </div>
      ) : (
        <>
          <div className="text-xs text-gold-300/60 font-mono uppercase tracking-wider">
            {(items ?? []).length} item(s) affiché(s) (max 300)
          </div>
          <div className="grid gap-2 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
            {(items ?? []).map((it) => (
              <ItemRow
                key={it.id}
                item={it}
                type={it.typeId ? typesById.get(it.typeId) : undefined}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function FilterChip({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'px-2.5 py-1 rounded-sm border text-xs font-mono uppercase tracking-wider transition-all',
        active
          ? 'border-gold-500 bg-gold-700/30 text-gold-50'
          : 'border-gold-800/50 text-gold-200/70 hover:border-gold-600/60 hover:text-gold-100',
      )}
    >
      {children}
    </button>
  )
}

function ItemRow({ item, type }: { item: Item; type?: ItemType }) {
  return (
    <Link
      to={`/items/${item.id}`}
      className="panel-parchment p-3 flex items-center gap-3 hover:shadow-glow transition-shadow"
    >
      <div className="h-12 w-12 rounded-sm bg-ink-800 border border-arcane-500/30 flex items-center justify-center overflow-hidden shrink-0">
        {item.img ? (
          <img src={item.img} alt={item.name} className="h-full w-full object-contain" loading="lazy" />
        ) : (
          <span className="text-xl opacity-30">🗡</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-display text-sm text-white truncate">{item.name ?? `#${item.id}`}</div>
        <div className="flex gap-1.5 mt-1 flex-wrap">
          {item.level != null && item.level > 0 && <span className="chip">Lv {item.level}</span>}
          {type?.name && (
            <span className="chip border-arcane-500/60 text-arcane-400 truncate max-w-[180px]">
              {type.name}
            </span>
          )}
        </div>
      </div>
      <RawButton
        title={item.name ?? `Item #${item.id}`}
        subtitle={`item #${item.id}`}
        data={item}
        size="xs"
        className="shrink-0"
      />
    </Link>
  )
}
