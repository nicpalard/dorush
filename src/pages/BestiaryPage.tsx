import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Monster } from '@/db/schema'
import { RawButton } from '@/components/debug/RawButton'
import { MonsterCardContent } from '@/components/monsters/MonsterTooltip'

export function BestiaryPage() {
  const [query, setQuery] = useState('')
  const [bossOnly, setBossOnly] = useState(false)
  const [levelMin, setLevelMin] = useState<number | ''>('')
  const [levelMax, setLevelMax] = useState<number | ''>('')

  const monsters = useLiveQuery(
    async () => db.monsters.orderBy('name').toArray(),
    [],
    [],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (monsters ?? []).filter((m) => {
      if (bossOnly && !m.isBoss) return false
      const lv = m.levelMax ?? m.levelMin ?? 0
      if (levelMin !== '' && lv < levelMin) return false
      if (levelMax !== '' && (m.levelMin ?? lv) > levelMax) return false
      if (q && !(m.name ?? '').toLowerCase().includes(q)) return false
      return true
    }).slice(0, 300)
  }, [monsters, query, bossOnly, levelMin, levelMax])

  const totalCount = monsters?.length ?? 0

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="heading-dofus text-3xl">Bestiaire</h1>
          <p className="text-sm text-gold-200/70 mt-1">
            {totalCount.toLocaleString('fr-FR')} monstres en base ·{' '}
            <Link to="/sync" className="underline decoration-gold-500/60 hover:text-gold-100">
              synchroniser
            </Link>
          </p>
        </div>
      </header>

      <div className="panel-parchment p-4 flex flex-wrap items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un monstre…"
          className="flex-1 min-w-[200px] bg-ink-800 border border-gold-800/60 rounded-sm px-3 py-2 font-body text-gold-50 placeholder:text-gold-300/40 focus:outline-none focus:border-gold-500"
        />
        <label className="flex items-center gap-2 text-sm text-gold-200">
          <input type="checkbox" checked={bossOnly} onChange={(e) => setBossOnly(e.target.checked)} />
          Boss uniquement
        </label>
        <input
          type="number"
          value={levelMin}
          onChange={(e) => setLevelMin(e.target.value === '' ? '' : Number(e.target.value))}
          placeholder="Lv min"
          className="w-24 bg-ink-800 border border-gold-800/60 rounded-sm px-2 py-2 text-sm"
        />
        <input
          type="number"
          value={levelMax}
          onChange={(e) => setLevelMax(e.target.value === '' ? '' : Number(e.target.value))}
          placeholder="Lv max"
          className="w-24 bg-ink-800 border border-gold-800/60 rounded-sm px-2 py-2 text-sm"
        />
      </div>

      {totalCount === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((m) => (
            <MonsterCard key={m.id} monster={m} />
          ))}
        </div>
      )}
      {filtered.length === 0 && totalCount > 0 && (
        <p className="text-center text-gold-200/60 py-12">Aucun monstre ne matche les filtres.</p>
      )}
    </div>
  )
}

function MonsterCard({ monster }: { monster: Monster }) {
  return (
    <Link
      to={`/bestiary/${monster.id}`}
      className="panel-parchment relative block overflow-hidden hover:shadow-glow transition-shadow"
    >
      <RawButton
        title={monster.name ?? `Monstre #${monster.id}`}
        subtitle={`monster #${monster.id}`}
        data={monster}
        size="xs"
        className="absolute bottom-1.5 right-1.5 z-30"
      />
      <MonsterCardContent monster={monster} showRace showBadges />
    </Link>
  )
}

function EmptyState() {
  return (
    <div className="panel-parchment p-10 text-center">
      <div className="text-5xl">🧭</div>
      <p className="mt-4 text-gold-100">Aucun monstre en base.</p>
      <p className="mt-1 text-sm text-gold-200/60">
        Lance une synchronisation pour rapatrier le bestiaire complet.
      </p>
      <Link to="/sync" className="btn-gold mt-4 inline-flex">Aller à la Sync</Link>
    </div>
  )
}
