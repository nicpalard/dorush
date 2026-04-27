// Modale de sélection d'une zone à farmer pour une action `farm-area`.
// Liste les subareas avec, pour chacune, sa plage de niveau, le nombre de
// monstres, l'XP moyenne au plus haut grade, et un aperçu des mobs.
//
// Le filtre "ajuster au niveau" applique la même fenêtre que la modale donjon
// (-10 / +15 autour du contextLevel) sur la borne basse de la plage de niveau
// de la zone — utile pour ne montrer que les zones rentables au niveau courant.

import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Monster, type SubArea } from '@/db/schema'
import { formatAmount } from '@/features/achievements/rewardFormulas'
import { MonsterThumb } from '@/components/monsters/MonsterThumb'
import { useIsMonsterFarmable } from '@/features/monsters/farmable'

interface Props {
  /** Niveau de référence pour le filtre "ajuster au niveau". */
  contextLevel?: number
  /** État initial pour éditer une action existante. */
  initial?: {
    subareaId: number
    durationMin?: number
    targetLevel?: number
  }
  onCancel: () => void
  onConfirm: (payload: {
    subareaId: number
    durationMin?: number
    targetLevel?: number
  }) => void
}

const LEVEL_WINDOW_DOWN = 10
const LEVEL_WINDOW_UP = 15
const PREVIEW_COUNT = 5
const PAGE_SIZE = 30

export function ZonePickerModal({ contextLevel, initial, onCancel, onConfirm }: Props) {
  const [subareaId, setSubareaId] = useState<number | null>(initial?.subareaId ?? null)
  const [duration, setDuration] = useState<string>(
    initial?.durationMin != null ? String(initial.durationMin) : '',
  )
  const [targetLevel, setTargetLevel] = useState<string>(
    initial?.targetLevel != null ? String(initial.targetLevel) : '',
  )
  const [query, setQuery] = useState('')
  const [adjustToLevel, setAdjustToLevel] = useState(contextLevel != null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  // ESC pour fermer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const subareas = useLiveQuery(() => db.subareas.toArray(), [], [] as SubArea[])
  const allMonsters = useLiveQuery(() => db.monsters.toArray(), [], [] as Monster[])
  const isFarmable = useIsMonsterFarmable()

  // Index : subareaId → liste des monstres farmables de cette zone. Filtre
  // boss / quêtes / archis / avis / événementiels / Pwâk via `isFarmable`.
  // Une seule passe pour ne pas faire du N+1 par zone.
  const monstersBySubarea = useMemo(() => {
    const m = new Map<number, Monster[]>()
    for (const mon of allMonsters ?? []) {
      if (!isFarmable(mon)) continue
      for (const sid of mon.subareaIds ?? []) {
        const arr = m.get(sid)
        if (arr) arr.push(mon)
        else m.set(sid, [mon])
      }
    }
    return m
  }, [allMonsters, isFarmable])

  // Stats par zone, dérivées des monstres farmables : plage de niveau + XP
  // moyenne au plus haut grade (= grade 5 / B8 typiquement).
  const stats = useMemo(() => {
    const m = new Map<number, ZoneStats>()
    for (const [sid, mobs] of monstersBySubarea) {
      m.set(sid, computeZoneStats(mobs))
    }
    return m
  }, [monstersBySubarea])

  const filteredZones = useMemo(() => {
    let arr = (subareas ?? []).filter((s) => {
      const st = stats.get(s.id)
      // On élimine les zones sans aucun monstre (transitions, intérieurs, etc.).
      return st && st.monsterCount > 0
    })
    const q = query.trim().toLowerCase()
    if (q) arr = arr.filter((s) => (s.name ?? '').toLowerCase().includes(q))
    if (adjustToLevel && contextLevel != null) {
      arr = arr.filter((s) => {
        const st = stats.get(s.id)
        if (!st) return false
        // Filtre sur le niveau MAX de la zone (le mob le plus haut détermine
        // la rentabilité — un Lv 1 ne va pas farmer une zone lvl 1-200 par ex).
        return (
          st.levelMax >= contextLevel - LEVEL_WINDOW_DOWN &&
          st.levelMax <= contextLevel + LEVEL_WINDOW_UP
        )
      })
    }
    // Tri par XP/mob décroissante (les zones les plus rentables en haut),
    // tiebreak alphabétique pour stabiliser l'ordre.
    arr.sort((a, b) => {
      const sa = stats.get(a.id)!
      const sb = stats.get(b.id)!
      return sb.avgXp - sa.avgXp || (a.name ?? '').localeCompare(b.name ?? '')
    })
    return arr
  }, [subareas, stats, query, adjustToLevel, contextLevel])

  // Reset pagination quand les filtres changent.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [query, adjustToLevel, contextLevel])

  const visibleZones = filteredZones.slice(0, visibleCount)
  const selected = subareaId != null ? (subareas ?? []).find((s) => s.id === subareaId) : undefined

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 backdrop-blur-sm p-4 pt-16 animate-fade-in-up"
      onClick={onCancel}
    >
      <div
        className="panel-parchment w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
              Choisir une zone à farmer
            </div>
            <div className="flex items-center gap-3 mt-1 min-w-0">
              <h2 className="heading-dofus text-xl truncate">
                {selected?.name ?? 'Zones'}
              </h2>
              {contextLevel != null && (
                <span
                  className="chip border-gold-500/60 text-gold-300 shrink-0"
                  title="Niveau du perso à cet instant de la route"
                >
                  Lv {contextLevel}
                </span>
              )}
            </div>
          </div>
          <button onClick={onCancel} className="btn-ghost text-xs">
            Annuler
          </button>
        </header>

        <div className="px-6 py-3 border-b border-arcane-500/20 flex items-center gap-3 flex-wrap">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une zone…"
            className="flex-1 min-w-[220px] bg-ink-900/60 border border-gold-800/40 rounded-sm px-3 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
          />
          {contextLevel != null && (
            <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={adjustToLevel}
                onChange={(e) => setAdjustToLevel(e.target.checked)}
                className="accent-gold-500"
              />
              Ajuster au niveau (± {LEVEL_WINDOW_DOWN}/{LEVEL_WINDOW_UP})
            </label>
          )}
          <span className="text-xs text-white/50 tabular-nums">
            {filteredZones.length} zone{filteredZones.length > 1 ? 's' : ''}
          </span>
        </div>

        <div className="overflow-auto flex-1">
          {visibleZones.length === 0 ? (
            <div className="p-10 text-center text-white/50 text-sm">
              Aucune zone trouvée avec ces filtres.
            </div>
          ) : (
            <ul className="divide-y divide-arcane-500/10">
              {visibleZones.map((s) => (
                <ZoneRow
                  key={s.id}
                  subarea={s}
                  stats={stats.get(s.id)!}
                  monsters={monstersBySubarea.get(s.id) ?? []}
                  selected={subareaId === s.id}
                  onPick={() => setSubareaId(s.id)}
                />
              ))}
            </ul>
          )}
          {visibleCount < filteredZones.length && (
            <div className="p-3 text-center">
              <button
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="btn-ghost text-xs"
              >
                Voir plus ({filteredZones.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-arcane-500/20 flex items-center gap-3 flex-wrap">
          <label className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wider text-white/50 shrink-0">
              🎯 Niveau cible
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={targetLevel}
              onChange={(e) => setTargetLevel(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="lvl (optionnel)"
              className="w-24 bg-ink-900/60 border border-gold-800/40 rounded-sm px-2.5 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
            />
          </label>
          <label className="flex items-center gap-2 flex-1 min-w-[180px]">
            <span className="text-[10px] uppercase tracking-wider text-white/50 shrink-0">
              ⏱ Durée
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={duration}
              onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="min (optionnel)"
              className="flex-1 min-w-0 bg-ink-900/60 border border-gold-800/40 rounded-sm px-2.5 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
            />
          </label>
          <button
            className="btn-gold text-xs"
            disabled={subareaId == null}
            onClick={() => {
              if (subareaId == null) return
              onConfirm({
                subareaId,
                ...(duration ? { durationMin: Number(duration) } : {}),
                ...(targetLevel ? { targetLevel: Number(targetLevel) } : {}),
              })
            }}
          >
            ⊕ Ajouter l'action
          </button>
        </div>
      </div>
    </div>
  )
}

/* --------- Sous-composant : ligne zone --------- */

function ZoneRow({
  subarea,
  stats,
  monsters,
  selected,
  onPick,
}: {
  subarea: SubArea
  stats: ZoneStats
  monsters: Monster[]
  selected: boolean
  onPick: () => void
}) {
  // Aperçu : 5 premiers mobs triés par niveau croissant.
  const preview = useMemo(
    () =>
      [...monsters]
        .sort((a, b) => (a.levelMin ?? 0) - (b.levelMin ?? 0))
        .slice(0, PREVIEW_COUNT),
    [monsters],
  )
  const overflow = monsters.length - preview.length

  return (
    <li>
      <button
        onClick={onPick}
        className={`w-full text-left px-6 py-3 transition-colors ${
          selected
            ? 'bg-gold-500/10 border-l-2 border-gold-400'
            : 'hover:bg-ink-800/60 border-l-2 border-transparent'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-display text-sm text-white truncate">
                {subarea.name ?? `Zone #${subarea.id}`}
              </span>
              <span className="text-[11px] text-white/50 tabular-nums shrink-0">
                Lv {stats.levelMin === stats.levelMax
                  ? stats.levelMin
                  : `${stats.levelMin}-${stats.levelMax}`}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-white/55 tabular-nums">
              {stats.monsterCount} monstre{stats.monsterCount > 1 ? 's' : ''}
              {stats.avgXp > 0 && (
                <>
                  <span className="text-white/30 mx-1.5">·</span>
                  <span className="text-moss-300/80">
                    {formatAmount(Math.round(stats.avgXp))} XP/mob
                  </span>
                </>
              )}
            </div>
          </div>
          {preview.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              {preview.map((m) => (
                <MonsterThumb key={m.id} monster={m} size="md" />
              ))}
              {overflow > 0 && (
                <span className="text-[10px] text-white/50 pl-0.5">+{overflow}</span>
              )}
            </div>
          )}
        </div>
      </button>
    </li>
  )
}

/* --------- Stats par zone --------- */

interface ZoneStats {
  monsterCount: number
  levelMin: number
  levelMax: number
  /** Moyenne des `gradeXp` des monstres au plus haut grade dispo. */
  avgXp: number
  /** Total des `gradeXp` au plus haut grade. */
  totalXp: number
}

function computeZoneStats(monsters: Monster[]): ZoneStats {
  // `monsters` est déjà filtré côté caller (boss/archi/avis exclus).
  let levelMin = Number.POSITIVE_INFINITY
  let levelMax = 0
  let xpSum = 0
  let xpCount = 0
  for (const m of monsters) {
    const lo = m.levelMin
    const hi = m.levelMax ?? lo
    if (typeof lo === 'number' && lo > 0 && lo < levelMin) levelMin = lo
    if (typeof hi === 'number' && hi > levelMax) levelMax = hi
    const topGrade = m.grades?.[m.grades.length - 1]
    const xp = topGrade?.gradeXp
    if (typeof xp === 'number' && xp > 0) {
      xpSum += xp
      xpCount++
    }
  }
  if (!Number.isFinite(levelMin)) levelMin = 0
  return {
    monsterCount: monsters.length,
    levelMin,
    levelMax,
    avgXp: xpCount > 0 ? xpSum / xpCount : 0,
    totalXp: xpSum,
  }
}
