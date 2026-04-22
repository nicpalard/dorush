import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import {
  setCharacterSettings,
  useCharacterSettings,
} from '@/features/character/settings'

/**
 * Badge niveau + classe cliquable dans le header, avec popover d'édition.
 * Les valeurs sont persistées en Dexie (kvStore) et toutes les features qui
 * calculent du reward / scaling lisent via `useCharacterSettings`.
 */
export function CharacterBadge() {
  const settings = useCharacterSettings()
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const breeds = useLiveQuery(() => db.breeds.orderBy('id').toArray(), [], [])
  const currentBreed = breeds?.find((b) => b.id === settings.breedId)

  // Ferme le popover au clic extérieur
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleLevel = (level: number) => {
    void setCharacterSettings({ level })
  }
  const handleBreed = (breedId: number | undefined) => {
    void setCharacterSettings({ breedId })
  }

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-arcane-500/50 bg-ink-700/60 hover:border-gold-400 hover:shadow-glow transition-all"
        title="Règle ton niveau et ta classe — utilisés pour les calculs de rewards"
      >
        {currentBreed?.img ? (
          <img src={currentBreed.img} alt="" className="h-5 w-5 rounded-sm object-contain" />
        ) : (
          <span className="text-sm">⚔</span>
        )}
        <span className="font-display font-bold text-sm text-white">
          Lv {settings.level}
        </span>
        {currentBreed?.name && (
          <span className="text-xs text-arcane-300 hidden sm:inline">{currentBreed.name}</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-40 w-72 panel-parchment p-4 space-y-3 animate-fade-in-up">
          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.2em] text-gold-400 mb-2">
              Niveau ({settings.level})
            </label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={200}
                value={settings.level}
                onChange={(e) => handleLevel(Number(e.target.value))}
                className="flex-1 accent-gold-400"
              />
              <input
                type="number"
                min={1}
                max={200}
                value={settings.level}
                onChange={(e) => handleLevel(Number(e.target.value))}
                className="w-16 bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1 text-sm text-white"
              />
            </div>
            <div className="flex gap-1 mt-2 flex-wrap">
              {[50, 100, 150, 190, 200].map((q) => (
                <button
                  key={q}
                  onClick={() => handleLevel(q)}
                  className="chip hover:border-gold-400 hover:text-gold-200"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.2em] text-gold-400 mb-2">
              Classe
            </label>
            <select
              value={settings.breedId ?? ''}
              onChange={(e) =>
                handleBreed(e.target.value === '' ? undefined : Number(e.target.value))
              }
              className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1.5 text-sm text-white"
            >
              <option value="">— aucune —</option>
              {(breeds ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <p className="text-[10px] text-white/50 leading-snug">
            Utilisé pour calculer l'XP et les kamas réels gagnés à chaque succès.
            À 200 tu vois le max théorique.
          </p>
        </div>
      )}
    </div>
  )
}
