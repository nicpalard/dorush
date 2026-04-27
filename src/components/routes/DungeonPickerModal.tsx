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
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              {stage === 'pick-dungeon' ? 'Choisir un donjon' : 'Succès à cibler'}
            </div>
            <div className="flex items-center gap-3 mt-1 min-w-0">
              <h2 className="heading-dofus text-xl truncate">
                {selectedDungeon?.name ?? 'Donjons'}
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
              onChange={setAchievementIds}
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

/**
 * Liste des succès d'un donjon, séparée en deux sections :
 *   1. Succès atomiques (cliquables individuellement)
 *   2. Méta-succès (déps ⊆ atomiques de ce donjon)
 *
 * Auto-toggle bidirectionnel :
 *   - Cocher un atomique : si toutes les deps d'un méta sont cochées, le méta
 *     se coche automatiquement. Décocher une dep décoche le méta.
 *   - Cocher un méta : ajoute toutes ses deps à la sélection (donc le méta
 *     reste auto-coché par la règle ci-dessus). Décocher = retire le méta +
 *     toutes ses deps (bundle off).
 *
 * Le state remonte au parent via `onChange(nextIds)` — `nextIds` contient à
 * la fois les atomiques et les métas auto/explicitement sélectionnés (un
 * seul `achievementIds: number[]` flat persisté côté action).
 */
function AchievementList({
  dungeonId,
  selected,
  onChange,
}: {
  dungeonId: number
  selected: number[]
  onChange: (next: number[]) => void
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

  const atomics = achievements.filter(
    (a) => !a.needsAchievementIds || a.needsAchievementIds.length === 0,
  )
  const metas = achievements.filter(
    (a) => a.needsAchievementIds && a.needsAchievementIds.length > 0,
  )
  const achievementsById = new Map(achievements.map((a) => [a.id, a]))

  /**
   * Recalcule l'inclusion automatique des métas après un changement
   * d'atomiques. Pour chaque méta : présent dans la sélection ssi toutes
   * ses deps sont sélectionnées.
   */
  const reconcileMetas = (ids: number[]): number[] => {
    const set = new Set(ids)
    for (const m of metas) {
      const deps = m.needsAchievementIds ?? []
      const allDepsIn = deps.every((d) => set.has(d))
      if (allDepsIn) set.add(m.id)
      else set.delete(m.id)
    }
    return [...set]
  }

  const toggleAtomic = (id: number) => {
    const set = new Set(selected)
    if (set.has(id)) set.delete(id)
    else set.add(id)
    onChange(reconcileMetas([...set]))
  }

  const toggleMeta = (m: typeof metas[number]) => {
    const set = new Set(selected)
    const deps = m.needsAchievementIds ?? []
    if (set.has(m.id)) {
      // Bundle off : retire le méta + toutes ses deps.
      set.delete(m.id)
      for (const d of deps) set.delete(d)
    } else {
      // Bundle on : ajoute toutes les deps (le méta sera auto-ajouté
      // par reconcileMetas puisque toutes les deps seront dedans).
      for (const d of deps) set.add(d)
    }
    onChange(reconcileMetas([...set]))
  }

  const allAtomicIds = atomics.map((a) => a.id)
  const allAtomicSelected = allAtomicIds.length > 0 && allAtomicIds.every((id) => selected.includes(id))

  return (
    <div>
      <div className="px-6 py-2 flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-white/50 border-b border-arcane-500/10">
        <span>
          {atomics.length} succès
          {metas.length > 0 && (
            <span className="text-arcane-300 ml-2">+ {metas.length} méta</span>
          )}
        </span>
        <div className="flex gap-2">
          <button
            onClick={() =>
              onChange(reconcileMetas(allAtomicSelected ? [] : allAtomicIds))
            }
            className="text-arcane-300 hover:text-white"
          >
            {allAtomicSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
          </button>
        </div>
      </div>
      <ul className="divide-y divide-arcane-500/10">
        {atomics.map((a) => (
          <AchievementListItem
            key={a.id}
            achievement={a}
            checked={selected.includes(a.id)}
            onToggle={() => toggleAtomic(a.id)}
          />
        ))}
      </ul>

      {metas.length > 0 && (
        <>
          <div className="px-6 pt-4 pb-2 text-[10px] font-mono uppercase tracking-[0.25em] text-arcane-300 border-t border-arcane-500/20">
            Méta-succès
            <span className="ml-2 normal-case tracking-normal text-white/40">
              auto-validés quand tous les succès requis sont sélectionnés
            </span>
          </div>
          <ul className="divide-y divide-arcane-500/10">
            {metas.map((m) => (
              <AchievementListItem
                key={m.id}
                achievement={m}
                checked={selected.includes(m.id)}
                onToggle={() => toggleMeta(m)}
                deps={(m.needsAchievementIds ?? [])
                  .map((id) => achievementsById.get(id))
                  .filter((x): x is NonNullable<typeof x> => x != null)}
                depsSelected={selected}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function AchievementListItem({
  achievement: a,
  checked,
  onToggle,
  deps,
  depsSelected,
}: {
  achievement: { id: number; name?: string; img?: string; level?: number; points?: number }
  checked: boolean
  onToggle: () => void
  /** Si fourni : c'est un méta. Affiche la liste des deps requises. */
  deps?: Array<{ id: number; name?: string }>
  depsSelected?: number[]
}) {
  const isMeta = deps != null
  const depsSet = new Set(depsSelected ?? [])
  return (
    <li>
      <label className="flex items-start gap-3 px-6 py-2.5 hover:bg-ink-800/60 cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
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
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-white truncate">{a.name}</span>
            {isMeta && (
              <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-arcane-400/60 text-arcane-200 bg-arcane-900/30">
                Méta
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono text-white/50 flex items-center gap-2 flex-wrap">
            {a.level != null && a.level > 0 && <span>Lv {a.level}</span>}
            {a.points != null && a.points > 0 && (
              <span className="text-gold-300">{a.points} pts</span>
            )}
          </div>
          {isMeta && deps && deps.length > 0 && (
            <div className="text-[11px] text-white/50 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
              <span className="text-arcane-300/70 font-mono">requiert:</span>
              {deps.map((d, i) => (
                <span
                  key={d.id}
                  className={
                    depsSet.has(d.id) ? 'text-moss-300' : 'text-white/40'
                  }
                  title={depsSet.has(d.id) ? 'Sélectionné' : 'Non sélectionné'}
                >
                  {depsSet.has(d.id) ? '✓ ' : '○ '}
                  {d.name ?? `#${d.id}`}
                  {i < deps.length - 1 ? ',' : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      </label>
    </li>
  )
}
