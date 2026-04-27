// Modale de sélection d'un stuff pour une action `equip-stuff`.
// Affiche la liste des stuffs de l'utilisateur avec les mêmes `StuffCard` que
// la page /stuffs (même rendu, même design), avec recherche + filtre niveau.

import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '@/db/schema'
import { StuffCard } from '@/components/stuffs/StuffCard'
import { effectiveStuffLevel } from '@/features/stuffs/level'

interface Props {
  /** Niveau de référence pour le filtre "ajuster au niveau". */
  contextLevel?: number
  initial?: { stuffId: string }
  onCancel: () => void
  onConfirm: (payload: { stuffId: string }) => void
}

const LEVEL_WINDOW_DOWN = 10
const LEVEL_WINDOW_UP = 15

export function StuffPickerModal({ contextLevel, initial, onCancel, onConfirm }: Props) {
  const [selected, setSelected] = useState<string | null>(initial?.stuffId ?? null)
  const [query, setQuery] = useState('')
  const [adjustToLevel, setAdjustToLevel] = useState(contextLevel != null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const stuffs = useLiveQuery(
    () => db.stuffs.orderBy('updatedAt').reverse().toArray(),
    [],
    [],
  )

  // Pré-charge tous les items équipés de tous les stuffs en UNE requête,
  // pour pouvoir calculer le niveau effectif (= max item.level) en sync.
  const allEquippedItemIds = useMemo(() => {
    const set = new Set<number>()
    for (const s of stuffs ?? []) {
      for (const v of Object.values(s.slots)) {
        if (typeof v === 'number') set.add(v)
      }
    }
    return [...set]
  }, [stuffs])
  const items = useLiveQuery(
    () => (allEquippedItemIds.length > 0 ? db.items.where('id').anyOf(allEquippedItemIds).toArray() : []),
    [allEquippedItemIds.join(',')],
    [],
  )
  const itemsById = useMemo(() => new Map((items ?? []).map((it) => [it.id, it])), [items])

  const filtered = useMemo(() => {
    let arr = [...(stuffs ?? [])]
    const q = query.trim().toLowerCase()
    if (q) arr = arr.filter((s) => s.name.toLowerCase().includes(q))
    if (adjustToLevel && contextLevel != null) {
      arr = arr.filter((s) => {
        const l = effectiveStuffLevel(s, itemsById)
        return l >= contextLevel - LEVEL_WINDOW_DOWN && l <= contextLevel + LEVEL_WINDOW_UP
      })
    }
    arr.sort(
      (a, b) =>
        effectiveStuffLevel(a, itemsById) - effectiveStuffLevel(b, itemsById) ||
        a.name.localeCompare(b.name),
    )
    return arr
  }, [stuffs, query, adjustToLevel, contextLevel, itemsById])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 backdrop-blur-sm p-4 pt-16 animate-fade-in-up"
      onClick={onCancel}
    >
      <div
        className="panel-parchment w-full max-w-6xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              {initial ? 'Changer le stuff' : 'Équiper un stuff'}
            </div>
            <div className="flex items-center gap-3 mt-1 min-w-0">
              <h2 className="heading-dofus text-xl">Mes stuffs</h2>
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
          <button onClick={onCancel} className="btn-ghost text-xs shrink-0">
            Annuler
          </button>
        </header>

        {/* Recherche + filtre niveau */}
        <div className="px-6 py-3 border-b border-arcane-500/20 flex items-center gap-3 flex-wrap">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un stuff…"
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
            {filtered.length} stuff{filtered.length > 1 ? 's' : ''}
          </span>
        </div>

        {/* Liste */}
        <div className="overflow-auto flex-1 p-4">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-white/50 font-mono text-sm space-y-3">
              {stuffs && stuffs.length === 0 ? (
                <>
                  <div>Aucun stuff créé.</div>
                  <Link to="/stuffs" className="btn-ghost text-xs inline-flex">
                    Créer un stuff
                  </Link>
                </>
              ) : (
                <div>Aucun stuff ne correspond à la recherche.</div>
              )}
            </div>
          ) : (
            <div className="grid gap-5 grid-cols-1 xl:grid-cols-2">
              {filtered.map((s) => (
                <StuffCard
                  key={s.id}
                  stuff={s}
                  selected={selected === s.id}
                  onClick={() => setSelected(s.id)}
                  onDoubleClick={() => onConfirm({ stuffId: s.id })}
                  fallbackBreedId={1}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-arcane-500/20 flex items-center justify-between gap-4">
          <span className="text-xs font-mono text-white/50">
            {selected
              ? 'Stuff sélectionné — clique Ajouter ou double-clique une carte'
              : 'Sélectionne un stuff dans la liste'}
          </span>
          <button
            className="btn-gold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={!selected}
            onClick={() => selected && onConfirm({ stuffId: selected })}
          >
            {initial ? '⟳ Remplacer' : '⊕ Ajouter l\u2019action'}
          </button>
        </div>
      </div>
    </div>
  )
}

