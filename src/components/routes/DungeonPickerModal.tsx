// Modale de sélection donjon + succès ciblés pour une action
// `dungeon-achievements`. Flow en 2 écrans :
//   1. Liste des donjons (filtrable par niveau, recherche, image de boss)
//   2. Liste des succès du donjon choisi, cochables
// À la confirmation, on renvoie le tuple { dungeonId, achievementIds[] } au parent.

import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import {
  useBossMap,
  useDungeonAchievements,
} from '@/features/resolvers/hooks'

interface Props {
  /** Niveau de référence pour le filtre "ajuster au niveau". */
  contextLevel?: number
  /**
   * État initial pour éditer une action existante : ouvre direct la deuxième
   * étape (sélection des succès), pré-remplie.
   */
  initial?: {
    dungeonId: number
    achievementIds: number[]
    strategyVideoUrl?: string
  }
  onCancel: () => void
  onConfirm: (payload: {
    dungeonId: number
    achievementIds: number[]
    strategyVideoUrl?: string
  }) => void
}

// Fourchette autour du niveau contexte pour le filtre "ajuster au niveau".
const LEVEL_WINDOW_DOWN = 10
const LEVEL_WINDOW_UP = 15

export function DungeonPickerModal({ contextLevel, initial, onCancel, onConfirm }: Props) {
  const [stage, setStage] = useState<'pick-dungeon' | 'pick-achievements'>(
    initial ? 'pick-achievements' : 'pick-dungeon',
  )
  const [dungeonId, setDungeonId] = useState<number | null>(initial?.dungeonId ?? null)
  const [query, setQuery] = useState('')
  const [adjustToLevel, setAdjustToLevel] = useState(contextLevel != null)
  const [achievementIds, setAchievementIds] = useState<number[]>(initial?.achievementIds ?? [])
  const [strategyVideoUrl, setStrategyVideoUrl] = useState<string>(
    initial?.strategyVideoUrl ?? '',
  )

  // ESC pour fermer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const dungeons = useLiveQuery(() => db.dungeons.toArray(), [], [])
  const bossMap = useBossMap()

  const filteredDungeons = useMemo(() => {
    let arr = [...(dungeons ?? [])]
    const q = query.trim().toLowerCase()
    if (q) {
      arr = arr.filter((d) => (d.name ?? '').toLowerCase().includes(q))
    }
    if (adjustToLevel && contextLevel != null) {
      arr = arr.filter((d) => {
        const l = d.optimalPlayerLevel ?? 0
        return l >= contextLevel - LEVEL_WINDOW_DOWN && l <= contextLevel + LEVEL_WINDOW_UP
      })
    }
    arr.sort(
      (a, b) =>
        (a.optimalPlayerLevel ?? 0) - (b.optimalPlayerLevel ?? 0) ||
        (a.name ?? '').localeCompare(b.name ?? ''),
    )
    return arr
  }, [dungeons, query, adjustToLevel, contextLevel])

  const selectedDungeon =
    dungeonId != null ? (dungeons ?? []).find((d) => d.id === dungeonId) : undefined

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 backdrop-blur-sm p-4 pt-16 animate-fade-in-up"
      onClick={onCancel}
    >
      <div
        className="panel-parchment w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              {stage === 'pick-dungeon' ? 'Choisir un donjon' : 'Succès à cibler'}
            </div>
            <h2 className="heading-dofus text-xl mt-1 truncate">
              {selectedDungeon?.name ?? 'Donjons'}
            </h2>
            {stage === 'pick-dungeon' && contextLevel != null && (
              <p className="text-[11px] font-mono text-white/50 mt-0.5">
                Contexte : niveau {contextLevel}
              </p>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            {stage === 'pick-achievements' && (
              <button
                onClick={() => setStage('pick-dungeon')}
                className="btn-ghost text-xs"
              >
                ← Changer de donjon
              </button>
            )}
            <button onClick={onCancel} className="btn-ghost text-xs">
              Annuler
            </button>
          </div>
        </header>

        {/* Barre de filtres (étape 1 seulement) */}
        {stage === 'pick-dungeon' && (
          <div className="px-6 py-3 border-b border-arcane-500/20 flex items-center gap-3 flex-wrap">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un donjon…"
              className="flex-1 min-w-[220px] bg-ink-900/60 border border-gold-800/40 rounded-sm px-3 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
            />
            {contextLevel != null && (
              <label className="flex items-center gap-2 text-xs font-mono text-white/70 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={adjustToLevel}
                  onChange={(e) => setAdjustToLevel(e.target.checked)}
                  className="accent-gold-500"
                />
                Ajuster au niveau (± {LEVEL_WINDOW_DOWN}/{LEVEL_WINDOW_UP})
              </label>
            )}
            <span className="text-xs font-mono text-white/50 tabular-nums">
              {filteredDungeons.length} donjon{filteredDungeons.length > 1 ? 's' : ''}
            </span>
          </div>
        )}

        {/* Contenu */}
        <div className="overflow-auto flex-1">
          {stage === 'pick-dungeon' ? (
            <DungeonList
              dungeons={filteredDungeons}
              bossMap={bossMap}
              onPick={(id) => {
                setDungeonId(id)
                setAchievementIds([])
                setStage('pick-achievements')
              }}
            />
          ) : (
            <AchievementList
              dungeonId={dungeonId!}
              selected={achievementIds}
              onToggle={(id) =>
                setAchievementIds((ids) =>
                  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
                )
              }
              onSelectAll={(ids) => setAchievementIds(ids)}
              onClear={() => setAchievementIds([])}
            />
          )}
        </div>

        {/* Footer d'action (étape 2 seulement) : URL vidéo + confirm */}
        {stage === 'pick-achievements' && (
          <div className="px-6 py-3 border-t border-arcane-500/20 space-y-2.5">
            <label className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-white/50 shrink-0">
                🎬 Vidéo stratégie
              </span>
              <input
                type="url"
                value={strategyVideoUrl}
                onChange={(e) => setStrategyVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=…  (optionnel)"
                className="flex-1 min-w-0 bg-ink-900/60 border border-gold-800/40 rounded-sm px-2.5 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
              />
            </label>
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-mono text-white/50">
                {achievementIds.length} succès sélectionné{achievementIds.length > 1 ? 's' : ''}
              </span>
              <button
                className="btn-gold text-xs"
                onClick={() => {
                  if (dungeonId == null) return
                  onConfirm({
                    dungeonId,
                    achievementIds,
                    strategyVideoUrl: strategyVideoUrl.trim() || undefined,
                  })
                }}
              >
                ⊕ Ajouter l'action
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* --------- Étape 1 : liste des donjons --------- */

function DungeonList({
  dungeons,
  bossMap,
  onPick,
}: {
  dungeons: Array<{ id: number; name?: string; img?: string; optimalPlayerLevel?: number; monsterIds?: number[] }>
  bossMap: Map<number, { id: number; name?: string; img?: string }>
  onPick: (dungeonId: number) => void
}) {
  if (dungeons.length === 0) {
    return (
      <div className="p-10 text-center text-white/50 font-mono text-sm">
        Aucun donjon trouvé avec ces filtres.
      </div>
    )
  }
  return (
    <ul className="divide-y divide-arcane-500/10">
      {dungeons.map((d) => {
        // On retrouve le boss en matchant le(s) monstre(s) du donjon marqués isBoss
        const boss = (d.monsterIds ?? []).map((id) => bossMap.get(id)).find((m) => m != null)
        return (
          <li key={d.id}>
            <button
              onClick={() => onPick(d.id)}
              className="w-full flex items-center gap-3 px-6 py-2.5 text-left hover:bg-ink-800/60 transition-colors"
            >
              <div className="h-12 w-12 shrink-0 rounded-sm overflow-hidden bg-ink-900/80 border border-blood-500/40 flex items-center justify-center">
                {boss?.img ? (
                  <img src={boss.img} alt={boss.name ?? ''} className="w-full h-full object-contain" />
                ) : (
                  <span className="text-xl opacity-30">⚔</span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm text-white truncate">{d.name ?? `Donjon #${d.id}`}</div>
                {boss?.name && (
                  <div className="text-[11px] font-mono text-white/50 truncate">
                    Boss : {boss.name}
                  </div>
                )}
              </div>
              {d.optimalPlayerLevel != null && d.optimalPlayerLevel > 0 && (
                <span className="chip border-gold-500/50 text-gold-300 shrink-0">
                  Lv {d.optimalPlayerLevel}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/* --------- Étape 2 : liste des succès du donjon --------- */

function AchievementList({
  dungeonId,
  selected,
  onToggle,
  onSelectAll,
  onClear,
}: {
  dungeonId: number
  selected: number[]
  onToggle: (id: number) => void
  onSelectAll: (ids: number[]) => void
  onClear: () => void
}) {
  const dungeon = useLiveQuery(() => db.dungeons.get(dungeonId), [dungeonId])
  const achievements = useDungeonAchievements(dungeon)

  if (!achievements) {
    return <div className="p-10 text-center text-white/50">Chargement…</div>
  }
  if (achievements.length === 0) {
    return (
      <div className="p-10 text-center text-white/50 font-mono text-sm">
        Aucun succès référencé pour ce donjon.
      </div>
    )
  }

  const allIds = achievements.map((a) => a.id)
  const allSelected = allIds.every((id) => selected.includes(id))

  return (
    <div>
      <div className="px-6 py-2 flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-white/50 border-b border-arcane-500/10">
        <span>{achievements.length} succès</span>
        <div className="flex gap-2">
          <button
            onClick={() => (allSelected ? onClear() : onSelectAll(allIds))}
            className="text-arcane-300 hover:text-white"
          >
            {allSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
          </button>
        </div>
      </div>
      <ul className="divide-y divide-arcane-500/10">
        {achievements.map((a) => {
          const checked = selected.includes(a.id)
          return (
            <li key={a.id}>
              <label className="flex items-start gap-3 px-6 py-2.5 hover:bg-ink-800/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(a.id)}
                  className="mt-1 accent-gold-500"
                />
                <div className="h-10 w-10 shrink-0 rounded-sm overflow-hidden bg-ink-900/60 border border-arcane-500/30 flex items-center justify-center">
                  {a.img ? (
                    <img src={a.img} alt="" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-lg opacity-30">🏆</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-white truncate">{a.name}</div>
                  <div className="text-[11px] font-mono text-white/50 flex items-center gap-2">
                    {a.level != null && a.level > 0 && <span>Lv {a.level}</span>}
                    {a.points != null && a.points > 0 && (
                      <span className="text-gold-300">{a.points} pts</span>
                    )}
                  </div>
                </div>
              </label>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
