// Page détail d'un succès : image + nom + description + récompenses + objectives
// Lien depuis toute liste de succès (timeline route, AchievementsPage, etc.)

import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { RawButton } from '@/components/debug/RawButton'
import { AchievementRewards } from '@/components/achievements/AchievementRewards'
import { ReadableCriterion } from '@/components/debug/ReadableCriterion'

export function AchievementDetailPage() {
  const { id: idParam } = useParams()
  const id = Number(idParam)
  const valid = Number.isFinite(id)

  const achievement = useLiveQuery(
    () => (valid ? db.achievements.get(id) : undefined),
    [id],
  )
  const objectives = useLiveQuery(
    () =>
      valid
        ? db.achievementObjectives.where('achievementId').equals(id).sortBy('id')
        : [],
    [id],
    [],
  )

  if (!valid) return <p className="text-white/80">ID invalide.</p>
  if (achievement === undefined) {
    return <p className="text-white/70 font-mono text-sm">Chargement…</p>
  }
  if (achievement == null) {
    return (
      <p className="text-white/70">
        Succès introuvable. <Link to="/achievements" className="underline">Retour à la liste</Link>.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div className="text-[11px] font-mono uppercase tracking-wider text-white/40">
        <Link to="/achievements" className="hover:text-white">← Succès</Link>
      </div>

      <header className="panel-parchment p-5 relative">
        <RawButton
          title={achievement.name ?? `Succès #${achievement.id}`}
          subtitle={`achievement #${achievement.id}`}
          data={achievement}
          size="xs"
          className="absolute top-3 right-3"
        />
        <div className="flex items-start gap-4">
          <div className="h-24 w-24 shrink-0 rounded-sm overflow-hidden bg-ink-800 border-2 border-amber-500/70 flex items-center justify-center">
            {achievement.img ? (
              <img src={achievement.img} alt="" className="w-full h-full object-contain" />
            ) : (
              <span className="text-4xl opacity-30">🏆</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="heading-dofus text-2xl">{achievement.name ?? `#${achievement.id}`}</h1>
            {achievement.description && (
              <p className="text-sm text-white/75 mt-2">{achievement.description}</p>
            )}
            <div className="flex gap-1.5 mt-3 flex-wrap">
              {achievement.level != null && achievement.level > 0 && (
                <span className="chip">Lv {achievement.level}</span>
              )}
              {achievement.points != null && achievement.points > 0 && (
                <span className="chip border-gold-500/50 text-gold-300">
                  {achievement.points} pts
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {objectives && objectives.length > 0 && (
        <section className="panel-parchment p-5 space-y-3">
          <h2 className="heading-dofus text-lg">Objectifs</h2>
          <ul className="space-y-2">
            {objectives.map((o) => (
              <li
                key={o.id}
                className="rounded-sm border border-arcane-500/20 bg-ink-900/40 p-3"
              >
                <div className="text-sm text-white">
                  {o.name ?? <span className="font-mono text-white/60">#{o.id}</span>}
                </div>
                {o.readableCriterion != null && (
                  <div className="mt-1 text-xs text-white/70">
                    <ReadableCriterion tokens={o.readableCriterion} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel-parchment p-5 space-y-3">
        <h2 className="heading-dofus text-lg">Récompenses</h2>
        <AchievementRewards achievementId={achievement.id} achievementLevel={achievement.level} />
      </section>
    </div>
  )
}
