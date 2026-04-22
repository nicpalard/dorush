// Modale de sélection d'une classe Dofus pour l'action `change-breed`.
// Les breeds étant peu nombreuses (≈18) et stables, on affiche tout en grille
// avec l'image de la classe + son nom. Pas de recherche nécessaire.

import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'

interface Props {
  initial?: { breedId: number }
  onCancel: () => void
  onConfirm: (payload: { breedId: number }) => void
}

export function BreedPickerModal({ initial, onCancel, onConfirm }: Props) {
  const [selected, setSelected] = useState<number | null>(initial?.breedId ?? null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const breeds = useLiveQuery(() => db.breeds.orderBy('name').toArray(), [], [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 backdrop-blur-sm p-4 pt-16 animate-fade-in-up"
      onClick={onCancel}
    >
      <div
        className="panel-parchment w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              {initial ? 'Changer de classe' : 'Choisir une classe'}
            </div>
            <h2 className="heading-dofus text-xl mt-1">Classes</h2>
          </div>
          <button onClick={onCancel} className="btn-ghost text-xs shrink-0">
            Annuler
          </button>
        </header>

        {/* Grille des classes */}
        <div className="overflow-auto flex-1 p-4">
          {!breeds || breeds.length === 0 ? (
            <div className="p-10 text-center text-white/50 font-mono text-sm">
              Aucune classe en base. Lance la sync sur{' '}
              <a href="/sync" className="underline font-mono">breeds</a>.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {breeds.map((b) => {
                const isSelected = selected === b.id
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelected(b.id)}
                    onDoubleClick={() => onConfirm({ breedId: b.id })}
                    className={`flex flex-col items-center gap-2 rounded-sm border-2 p-3 transition-all ${
                      isSelected
                        ? 'border-amber-400 bg-amber-900/30 shadow-glow-amber'
                        : 'border-arcane-500/40 bg-ink-800/70 hover:border-gold-500/60 hover:bg-ink-800'
                    }`}
                  >
                    <div className="h-20 w-20 flex items-center justify-center">
                      {b.img ? (
                        <img src={b.img} alt={b.name ?? ''} className="w-full h-full object-contain" />
                      ) : (
                        <span className="text-3xl opacity-30">🎭</span>
                      )}
                    </div>
                    <div className="font-display text-sm text-white text-center truncate w-full">
                      {b.name ?? `#${b.id}`}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-arcane-500/20 flex items-center justify-between gap-4">
          <span className="text-xs font-mono text-white/50">
            {selected
              ? 'Classe sélectionnée — clique Valider ou double-clique une carte'
              : 'Sélectionne une classe'}
          </span>
          <button
            className="btn-gold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={selected == null}
            onClick={() => selected != null && onConfirm({ breedId: selected })}
          >
            {initial ? '⟳ Changer' : '⊕ Ajouter l\u2019action'}
          </button>
        </div>
      </div>
    </div>
  )
}
