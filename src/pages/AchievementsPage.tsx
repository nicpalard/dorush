import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Achievement } from '@/db/schema'
import { RawButton } from '@/components/debug/RawButton'
import { AchievementRewards } from '@/components/achievements/AchievementRewards'

export function AchievementsPage() {
  const [query, setQuery] = useState('')
  const [levelMin, setLevelMin] = useState<number | ''>('')
  const [levelMax, setLevelMax] = useState<number | ''>('')

  const count = useLiveQuery(() => db.achievements.count(), [], 0) ?? 0

  const achievements = useLiveQuery(
    async (): Promise<Achievement[]> => {
      const q = query.trim().toLowerCase()
      const res: Achievement[] = []
      await db.achievements
        .orderBy('level')
        .reverse()
        .filter((a) => {
          if (q && !(a.name ?? '').toLowerCase().includes(q)) return false
          if (levelMin !== '' && (a.level ?? 0) < levelMin) return false
          if (levelMax !== '' && (a.level ?? 0) > levelMax) return false
          return true
        })
        .until(() => res.length >= 200)
        .each((a) => {
          res.push(a)
        })
      return res
    },
    [query, levelMin, levelMax],
    [],
  )

  const rows = useMemo(() => achievements ?? [], [achievements])

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="heading-dofus text-3xl">Succès</h1>
          <p className="text-sm text-white/70 mt-1">
            {count.toLocaleString('fr-FR')} succès en base ·{' '}
            <Link to="/sync" className="underline decoration-gold-500/60 hover:text-white">
              synchroniser
            </Link>
          </p>
        </div>
      </header>

      <div className="panel-parchment p-4 flex flex-wrap items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un succès…"
          className="flex-1 min-w-[200px] bg-ink-800 border border-arcane-500/40 rounded-sm px-3 py-2 text-white placeholder:text-white/40 focus:outline-none focus:border-gold-500"
        />
        <input
          type="number"
          value={levelMin}
          onChange={(e) => setLevelMin(e.target.value === '' ? '' : Number(e.target.value))}
          placeholder="Lv min"
          className="w-24 bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-2 text-sm"
        />
        <input
          type="number"
          value={levelMax}
          onChange={(e) => setLevelMax(e.target.value === '' ? '' : Number(e.target.value))}
          placeholder="Lv max"
          className="w-24 bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-2 text-sm"
        />
      </div>

      {count === 0 ? (
        <div className="panel-parchment p-10 text-center text-white/70">
          Aucun succès en base. Lance la sync sur <span className="font-mono">achievements</span>.
          <div className="mt-4">
            <Link to="/sync" className="btn-gold inline-flex">Aller à la Sync</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="text-xs text-white/50 font-mono uppercase tracking-wider">
            {rows.length} succès affichés (max 200)
          </div>
          <div className="grid gap-2 grid-cols-1 md:grid-cols-2">
            {rows.map((a) => (
              <AchievementRow key={a.id} achievement={a} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function AchievementRow({ achievement }: { achievement: Achievement }) {
  return (
    <div className="panel-parchment p-3 relative space-y-2">
      <RawButton
        title={achievement.name ?? `Succès #${achievement.id}`}
        subtitle={`achievement #${achievement.id}`}
        data={achievement}
        size="xs"
        className="absolute top-2 right-2"
      />
      <div className="flex items-start gap-3">
      <div className="h-12 w-12 rounded-sm bg-ink-800 border border-arcane-500/30 flex items-center justify-center overflow-hidden shrink-0">
        {achievement.img ? (
          <img src={achievement.img} alt="" className="h-full w-full object-contain" loading="lazy" />
        ) : (
          <span className="text-xl opacity-30">🏆</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-display text-sm text-white truncate">
          {achievement.name ?? `#${achievement.id}`}
        </div>
        {achievement.description && (
          <div className="text-xs text-white/60 mt-0.5 line-clamp-2">{achievement.description}</div>
        )}
        <div className="flex gap-1.5 mt-1 flex-wrap">
          {achievement.level != null && achievement.level > 0 && (
            <span className="chip">Lv {achievement.level}</span>
          )}
          {achievement.points != null && achievement.points > 0 && (
            <span className="chip border-gold-500/50 text-gold-300">{achievement.points} pts</span>
          )}
        </div>
      </div>
      </div>
      <AchievementRewards achievementId={achievement.id} achievementLevel={achievement.level} />
    </div>
  )
}
