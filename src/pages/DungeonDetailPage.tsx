import { Link, useParams } from 'react-router-dom'
import {
  useDungeon,
  useDungeonAchievements,
  useMonsters,
  useSubArea,
} from '@/features/resolvers/hooks'
import { MENU_ICONS } from '@/assets/icons/menu'
import { AchievementRewards } from '@/components/achievements/AchievementRewards'

export function DungeonDetailPage() {
  const { id } = useParams()
  const dungeonId = id ? Number(id) : NaN
  const dungeon = useDungeon(Number.isFinite(dungeonId) ? dungeonId : undefined)
  const monsters = useMonsters(dungeon?.monsterIds)
  const subarea = useSubArea(dungeon?.subareaId)
  const achievements = useDungeonAchievements(dungeon)

  if (!Number.isFinite(dungeonId)) return <p className="text-white/80">ID invalide.</p>
  if (dungeon === undefined) return <p className="text-white/80">Chargement…</p>
  if (!dungeon) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Donjon introuvable.</p>
        <Link to="/sync" className="btn-ghost mt-4 inline-flex">Sync</Link>
      </div>
    )
  }

  const boss = monsters?.find((m) => m.isBoss === true)
  const mobs = (monsters ?? []).filter((m) => m.id !== boss?.id)

  const levels = (monsters ?? []).flatMap((m) =>
    [m.levelMin, m.levelMax].filter((l): l is number => typeof l === 'number' && l > 0),
  )
  const levelMin = levels.length ? Math.min(...levels) : undefined
  const levelMax = levels.length ? Math.max(...levels) : undefined

  return (
    <div className="space-y-6">
      <Link to="/dungeons" className="text-sm text-gold-300 hover:text-white">
        ← Retour aux donjons
      </Link>

      <header className="panel-parchment p-6">
        <div className="flex gap-6 items-start flex-wrap">
          <div className="w-32 h-32 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/40 flex items-center justify-center">
            {boss?.img ? (
              <img
                src={boss.img}
                alt={boss.name}
                className="w-full h-full object-contain"
                title={`Boss : ${boss.name}`}
              />
            ) : (
              <img src={MENU_ICONS.dungeons} alt="" className="w-24 h-24 opacity-70" />
            )}
          </div>
          <div className="flex-1 min-w-[200px]">
            <h1 className="heading-dofus text-3xl">{dungeon.name ?? `Donjon #${dungeon.id}`}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              {dungeon.optimalPlayerLevel != null && (
                <span className="chip">Lv optimal {dungeon.optimalPlayerLevel}</span>
              )}
              {levelMin != null && levelMax != null && (
                <span className="chip border-blood-500/60 text-blood-400">
                  Lv mobs {levelMin}-{levelMax}
                </span>
              )}
              {subarea?.name && (
                <span className="chip border-moss-500/60 text-moss-400">📍 {subarea.name}</span>
              )}
              {dungeon.mapIds && (
                <span className="chip">{dungeon.mapIds.length} maps</span>
              )}
              {boss?.name && (
                <Link
                  to={`/bestiary/${boss.id}`}
                  className="chip border-blood-500/50 text-blood-400 hover:text-blood-300"
                >
                  ⚔ Boss : {boss.name}
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      {achievements && achievements.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-white mb-4">
            Succès liés <span className="text-white/60 text-sm">({achievements.length})</span>
          </h2>
          <div className="grid gap-2 grid-cols-1 md:grid-cols-2">
            {achievements.map((a) => (
              <div
                key={a.id}
                className="rounded-sm border border-arcane-500/30 bg-ink-800/40 p-3 space-y-2"
              >
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-arcane-500/30 flex items-center justify-center">
                    {a.img ? (
                      <img src={a.img} alt="" className="w-full h-full object-contain" />
                    ) : (
                      <img src={MENU_ICONS.achievements} alt="" className="w-8 h-8 opacity-70" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-white truncate">{a.name ?? `Succès #${a.id}`}</div>
                    {a.description && (
                      <div className="text-[11px] text-white/60 line-clamp-2">{a.description}</div>
                    )}
                    <div className="flex gap-1.5 mt-1">
                      {a.level != null && a.level > 0 && <span className="chip">Lv {a.level}</span>}
                      {a.points != null && a.points > 0 && (
                        <span className="chip border-gold-500/50 text-gold-300">{a.points} pts</span>
                      )}
                    </div>
                  </div>
                </div>
                <AchievementRewards achievementId={a.id} achievementLevel={a.level} />
              </div>
            ))}
          </div>
        </section>
      )}

      {monsters && monsters.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-white mb-4">
            Composition <span className="text-white/60 text-sm">({monsters.length})</span>
          </h2>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {/* Boss en premier, puis mobs */}
            {boss && <MonsterTile monster={boss} isBoss />}
            {mobs.map((m) => (
              <MonsterTile key={m.id} monster={m} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function MonsterTile({
  monster,
  isBoss,
}: {
  monster: import('@/db/schema').Monster
  isBoss?: boolean
}) {
  return (
    <Link
      to={`/bestiary/${monster.id}`}
      className={`panel-parchment p-3 transition-shadow ${
        isBoss ? 'hover:shadow-glow-blood border-blood-500/40' : 'hover:shadow-glow'
      }`}
    >
      <div className="aspect-square rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/30 flex items-center justify-center">
        {monster.img ? (
          <img src={monster.img} alt={monster.name} className="w-full h-full object-contain" />
        ) : (
          <img src={MENU_ICONS.monsters} alt="" className="w-2/3 h-2/3 opacity-70" />
        )}
      </div>
      <div className="mt-2">
        <div className="font-display text-sm text-white truncate">{monster.name}</div>
        <div className="flex gap-1.5 mt-1">
          {monster.levelMin != null && monster.levelMax != null && (
            <span className="chip">
              Lv{' '}
              {monster.levelMin === monster.levelMax
                ? monster.levelMin
                : `${monster.levelMin}-${monster.levelMax}`}
            </span>
          )}
          {isBoss && <span className="chip border-blood-500/60 text-blood-400">BOSS</span>}
        </div>
      </div>
    </Link>
  )
}
