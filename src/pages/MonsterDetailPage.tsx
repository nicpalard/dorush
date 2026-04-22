import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useMonster, useMonsterRace, useSubAreas, useSpells, useItems } from '@/features/resolvers/hooks'
import type { MonsterDrop } from '@/db/schema'
import { ELEMENT_ICONS } from '@/assets/icons/elements'
import { RawButton } from '@/components/debug/RawButton'
import { DropCriterion } from '@/components/debug/DropCriterion'

export function MonsterDetailPage() {
  const { id } = useParams()
  const monsterId = id ? Number(id) : NaN
  const monster = useMonster(Number.isFinite(monsterId) ? monsterId : undefined)
  const race = useMonsterRace(monster?.raceId)
  const subareas = useSubAreas(monster?.subareaIds)
  const spells = useSpells(monster?.spellIds)
  const dropItemIds = (monster?.drops ?? []).map((d) => d.objectId)
  const items = useItems(dropItemIds)
  const itemsById = new Map((items ?? []).map((it) => [it.id, it]))

  const [showRaw, setShowRaw] = useState(false)

  if (!Number.isFinite(monsterId)) return <p className="text-gold-200">ID invalide.</p>
  if (monster === undefined) return <p className="text-gold-200">Chargement…</p>
  if (!monster) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-gold-100">Monstre introuvable en base locale.</p>
        <Link to="/sync" className="btn-ghost mt-4 inline-flex">Lancer une sync</Link>
      </div>
    )
  }

  const levelLabel =
    monster.levelMin != null && monster.levelMax != null
      ? monster.levelMin === monster.levelMax
        ? `Lv ${monster.levelMin}`
        : `Lv ${monster.levelMin} → ${monster.levelMax}`
      : null

  const grades = monster.grades ?? []
  const drops = (monster.drops ?? []).slice().sort(
    (a, b) => avgDropRate(b) - avgDropRate(a),
  )

  return (
    <div className="space-y-6">
      <Link to="/bestiary" className="text-sm text-gold-300 hover:text-gold-100">
        ← Retour au bestiaire
      </Link>

      <header className="panel-parchment p-6 flex gap-6 items-start flex-wrap">
        <div className="w-40 h-40 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-gold-800/40 flex items-center justify-center">
          {monster.img ? (
            <img src={monster.img} alt={monster.name} className="w-full h-full object-contain" />
          ) : (
            <span className="text-6xl opacity-30">🐾</span>
          )}
        </div>
        <div className="flex-1 min-w-[240px]">
          <div className="flex items-start gap-3">
            <h1 className="heading-dofus text-3xl flex-1">{monster.name ?? `Monstre #${monster.id}`}</h1>
            <RawButton
              title={monster.name ?? `Monstre #${monster.id}`}
              subtitle={`monster #${monster.id}`}
              data={monster}
              size="md"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {monster.isBoss && <span className="chip border-blood-500/60 text-blood-400">BOSS</span>}
            {monster.isMiniBoss && <span className="chip border-blood-500/40 text-blood-400/80">Mini-boss</span>}
            {monster.isQuestMonster && <span className="chip border-moss-500/60 text-moss-400">Quête</span>}
            {levelLabel && <span className="chip">{levelLabel}</span>}
            {race?.name && (
              <span className="chip border-arcane-500/60 text-arcane-400">{race.name}</span>
            )}
          </div>
          {subareas && subareas.length > 0 && (
            <div className="mt-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-gold-300/70 mb-1">
                Zones de présence
              </div>
              <div className="flex flex-wrap gap-1.5">
                {subareas.map((s) => (
                  <span key={s.id} className="chip">📍 {s.name ?? `Zone #${s.id}`}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      {drops.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-gold-100 mb-4">
            Butin <span className="text-gold-300/60 text-sm">({drops.length})</span>
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {drops.map((d) => {
              const item = itemsById.get(d.objectId)
              const rate = avgDropRate(d)
              return (
                <Link
                  key={d.objectId}
                  to={`/items?q=${encodeURIComponent(item?.name ?? '')}`}
                  className="flex items-center gap-3 p-2 rounded-sm border border-gold-800/40 bg-ink-800/40 hover:border-gold-600/60 hover:bg-ink-800/70 transition-colors"
                >
                  <div className="h-12 w-12 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-gold-800/40 flex items-center justify-center">
                    {item?.img ? (
                      <img src={item.img} alt="" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-xl opacity-30">🗡</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white truncate">
                      {item?.name ?? `Item #${d.objectId}`}
                    </div>
                    {d.criterions && (
                      <div
                        className="text-[10px] text-arcane-300 truncate"
                        title={d.criterions}
                      >
                        <DropCriterion criterion={d.criterions} />
                      </div>
                    )}
                  </div>
                  <DropRateBadge rate={rate} />
                  {item && (
                    <RawButton
                      title={item.name ?? `Item #${item.id}`}
                      subtitle={`drop — ${d.criterions ?? 'sans criterion'}`}
                      data={{ drop: d, item }}
                      size="xs"
                      className="shrink-0"
                    />
                  )}
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {spells && spells.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-gold-100 mb-4">
            Sorts <span className="text-gold-300/60 text-sm">({spells.length})</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            {spells.map((s) => (
              <span key={s.id} className="chip border-arcane-500/60 text-arcane-400">
                ✨ {s.name ?? `Sort #${s.id}`}
              </span>
            ))}
          </div>
        </section>
      )}

      {grades.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-gold-100 mb-4">Grades</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-white/80 border-b border-arcane-500/30">
                  <th className="text-left py-2 px-2">Lv</th>
                  <th className="text-right py-2 px-2">PV</th>
                  <th className="text-right py-2 px-2">PA</th>
                  <th className="text-right py-2 px-2">PM</th>
                  <th className="text-right py-2 px-2">Sagesse</th>
                  <th className="text-right py-2 px-2">XP</th>
                  <ResCol iconSrc={ELEMENT_ICONS.neutre} label="Neutre" />
                  <ResCol iconSrc={ELEMENT_ICONS.terre} label="Terre" />
                  <ResCol iconSrc={ELEMENT_ICONS.feu} label="Feu" />
                  <ResCol iconSrc={ELEMENT_ICONS.eau} label="Eau" />
                  <ResCol iconSrc={ELEMENT_ICONS.air} label="Air" />
                </tr>
              </thead>
              <tbody>
                {grades.map((g, i) => (
                  <tr key={i} className="border-b border-gold-800/20 hover:bg-ink-800/40">
                    <td className="py-1 px-2 font-mono">{g.level}</td>
                    <td className="py-1 px-2 text-right font-mono">{g.lifePoints}</td>
                    <td className="py-1 px-2 text-right font-mono">{g.actionPoints}</td>
                    <td className="py-1 px-2 text-right font-mono">{g.movementPoints}</td>
                    <td className="py-1 px-2 text-right font-mono">{g.wisdom ?? '—'}</td>
                    <td className="py-1 px-2 text-right font-mono text-moss-400">{g.gradeXp ?? '—'}</td>
                    <ResCell v={g.neutralResistance} />
                    <ResCell v={g.earthResistance} />
                    <ResCell v={g.fireResistance} />
                    <ResCell v={g.waterResistance} />
                    <ResCell v={g.airResistance} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel-parchment p-4">
        <button
          className="btn-ghost text-xs w-full justify-between"
          onClick={() => setShowRaw((v) => !v)}
        >
          <span>{showRaw ? '▼' : '▶'} Données brutes (JSON DofusDB)</span>
          <span className="font-mono opacity-50">{showRaw ? 'replier' : 'déplier'}</span>
        </button>
        {showRaw && (
          <pre className="mt-3 text-[11px] font-mono leading-snug text-gold-200/80 whitespace-pre-wrap break-all max-h-96 overflow-auto">
{JSON.stringify(monster.raw, null, 2)}
          </pre>
        )}
      </section>
    </div>
  )
}

function avgDropRate(d: MonsterDrop): number {
  const rates = [
    d.percentDropForGrade1,
    d.percentDropForGrade2,
    d.percentDropForGrade3,
    d.percentDropForGrade4,
    d.percentDropForGrade5,
  ].filter((r): r is number => typeof r === 'number')
  if (rates.length === 0) return 0
  return rates.reduce((a, b) => a + b, 0) / rates.length
}

function DropRateBadge({ rate }: { rate: number }) {
  const tier =
    rate >= 50 ? 'border-moss-500/60 text-moss-400'
    : rate >= 10 ? 'border-gold-500/60 text-gold-200'
    : rate >= 1 ? 'border-arcane-500/60 text-arcane-400'
    : 'border-blood-500/60 text-blood-400'
  const label = rate >= 1 ? `${rate.toFixed(rate < 10 ? 2 : 1)}%` : `${rate.toFixed(2)}%`
  return <span className={`chip ${tier} font-mono`}>{label}</span>
}

function ResCol({ label, iconSrc }: { label: string; iconSrc?: string }) {
  return (
    <th className="text-right py-2 px-2 whitespace-nowrap">
      <span className="inline-flex items-center gap-1 justify-end">
        {iconSrc && <img src={iconSrc} alt="" className="h-4 w-4 object-contain" />}
        <span className="sr-only md:not-sr-only">R. {label}</span>
      </span>
    </th>
  )
}

function ResCell({ v }: { v: number | undefined }) {
  if (v == null) return <td className="py-1 px-2 text-right font-mono">—</td>
  const color = v > 0 ? 'text-moss-400' : v < 0 ? 'text-blood-400' : 'text-gold-200/70'
  return <td className={`py-1 px-2 text-right font-mono ${color}`}>{v}</td>
}
