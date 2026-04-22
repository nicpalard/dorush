import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Dungeon, type Monster } from '@/db/schema'
import { useBossMap } from '@/features/resolvers/hooks'
import { MENU_ICONS } from '@/assets/icons/menu'
import { RawButton } from '@/components/debug/RawButton'

export function DungeonsPage() {
  const [query, setQuery] = useState('')
  const dungeons = useLiveQuery(
    () => db.dungeons.orderBy('optimalPlayerLevel').toArray(),
    [],
    [],
  )
  const bossMap = useBossMap()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (dungeons ?? []).filter((d) => !q || (d.name ?? '').toLowerCase().includes(q))
  }, [dungeons, query])

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="heading-dofus text-3xl">Donjons</h1>
          <p className="text-sm text-white/70 mt-1">
            {(dungeons ?? []).length} donjons ·{' '}
            <Link to="/sync" className="underline decoration-gold-500/60 hover:text-white">
              synchroniser
            </Link>
          </p>
        </div>
      </header>

      <div className="panel-parchment p-4">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un donjon…"
          className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-3 py-2 text-white placeholder:text-white/40 focus:outline-none focus:border-gold-500"
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((d) => (
          <DungeonCard key={d.id} dungeon={d} boss={findBoss(d, bossMap)} />
        ))}
      </div>

      {(dungeons ?? []).length === 0 && (
        <div className="panel-parchment p-10 text-center text-white/70">
          Aucun donjon en base. <Link to="/sync" className="underline">Synchroniser</Link>.
        </div>
      )}
    </div>
  )
}

function findBoss(
  dungeon: Dungeon,
  bossMap: Map<number, Monster> | undefined,
): Monster | undefined {
  if (!bossMap || !dungeon.monsterIds) return undefined
  for (const id of dungeon.monsterIds) {
    const m = bossMap.get(id)
    if (m) return m
  }
  return undefined
}

function DungeonCard({ dungeon, boss }: { dungeon: Dungeon; boss?: Monster }) {
  return (
    <Link
      to={`/dungeons/${dungeon.id}`}
      className="panel-parchment p-4 hover:shadow-glow transition-shadow block relative"
    >
      <RawButton
        title={dungeon.name ?? `Donjon #${dungeon.id}`}
        subtitle={`dungeon #${dungeon.id}`}
        data={dungeon}
        size="xs"
        className="absolute top-2 right-2"
      />
      <div className="flex items-center gap-3">
        <div className="h-14 w-14 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/40 flex items-center justify-center">
          {boss?.img ? (
            <img
              src={boss.img}
              alt={boss.name}
              className="w-full h-full object-contain"
              loading="lazy"
              title={`Boss : ${boss.name}`}
            />
          ) : (
            <img src={MENU_ICONS.dungeons} alt="" className="w-10 h-10 opacity-70" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-white truncate">
            {dungeon.name ?? `Donjon #${dungeon.id}`}
          </div>
          <div className="mt-1 flex gap-2 flex-wrap">
            {dungeon.optimalPlayerLevel != null && (
              <span className="chip">Lv opt. {dungeon.optimalPlayerLevel}</span>
            )}
            {dungeon.monsterIds && dungeon.monsterIds.length > 0 && (
              <span className="chip">{dungeon.monsterIds.length} monstres</span>
            )}
            {boss?.name && (
              <span className="chip border-blood-500/50 text-blood-400 truncate max-w-[140px]">
                ⚔ {boss.name}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  )
}
