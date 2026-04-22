import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Monster, type MonsterRace } from '@/db/schema'
import { RawButton } from '@/components/debug/RawButton'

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

  const races = useLiveQuery(async () => db.monsterRaces.toArray(), [], [])
  const racesById = useMemo(
    () => new Map((races ?? []).map((r) => [r.id, r])),
    [races],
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
        <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((m) => (
            <MonsterCard key={m.id} monster={m} race={m.raceId ? racesById.get(m.raceId) : undefined} />
          ))}
        </div>
      )}
      {filtered.length === 0 && totalCount > 0 && (
        <p className="text-center text-gold-200/60 py-12">Aucun monstre ne matche les filtres.</p>
      )}
    </div>
  )
}

function MonsterCard({ monster, race }: { monster: Monster; race?: MonsterRace }) {
  const levelLabel =
    monster.levelMin != null && monster.levelMax != null
      ? monster.levelMin === monster.levelMax
        ? `Lv ${monster.levelMin}`
        : `Lv ${monster.levelMin}-${monster.levelMax}`
      : null

  return (
    <Link
      to={`/bestiary/${monster.id}`}
      className="panel-parchment group p-3 hover:shadow-glow transition-shadow relative"
    >
      <RawButton
        title={monster.name ?? `Monstre #${monster.id}`}
        subtitle={`monster #${monster.id}`}
        data={monster}
        size="xs"
        className="absolute top-1.5 right-1.5 z-10"
      />
      <div className="aspect-square rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/30 flex items-center justify-center">
        {monster.img ? (
          <img
            src={monster.img}
            alt={monster.name}
            className="h-full w-full object-contain group-hover:scale-105 transition-transform"
            loading="lazy"
          />
        ) : (
          <div className="text-4xl opacity-30">🐾</div>
        )}
      </div>
      <div className="mt-2 min-h-[3rem]">
        <div className="font-display text-sm text-white truncate">{monster.name ?? `#${monster.id}`}</div>
        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
          {levelLabel && <span className="chip">{levelLabel}</span>}
          {monster.isBoss && (
            <span className="chip border-blood-500/60 text-blood-400">BOSS</span>
          )}
          {race?.name && !monster.isBoss && (
            <span className="chip border-arcane-500/60 text-arcane-400 truncate max-w-[140px]">
              {race.name}
            </span>
          )}
        </div>
      </div>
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
