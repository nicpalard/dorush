// "Ajouter une action" sous forme de rangée d'icônes Dofus qui se déploie
// depuis le bouton "+". Une fois un kind choisi, un form inline s'affiche
// juste en dessous (ou la modale s'ouvre pour dungeon-achievements).

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type StepActionInput, type StepActionKind } from '@/db/schema'
import { DungeonPickerModal } from './DungeonPickerModal'
import { StuffPickerModal } from './StuffPickerModal'
import { BreedPickerModal } from './BreedPickerModal'
import {
  ACTION_KINDS,
  getActionIcon,
  getActionLabel,
} from '@/features/routes/actionIcons'

interface Props {
  onCreate: (action: StepActionInput) => void
  onCancel: () => void
  contextLevel?: number
}

export function AddActionMenu({ onCreate, onCancel, contextLevel }: Props) {
  const [kind, setKind] = useState<StepActionKind | null>(null)
  const [dungeonModalOpen, setDungeonModalOpen] = useState(false)
  const [stuffModalOpen, setStuffModalOpen] = useState(false)
  const [breedModalOpen, setBreedModalOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  if (dungeonModalOpen) {
    return (
      <DungeonPickerModal
        contextLevel={contextLevel}
        onCancel={() => {
          setDungeonModalOpen(false)
          onCancel()
        }}
        onConfirm={({ dungeonId, achievementIds, strategyVideoUrl }) => {
          onCreate({
            kind: 'dungeon-achievements',
            dungeonId,
            achievementIds,
            ...(strategyVideoUrl ? { strategyVideoUrl } : {}),
          })
          setDungeonModalOpen(false)
        }}
      />
    )
  }

  if (stuffModalOpen) {
    return (
      <StuffPickerModal
        contextLevel={contextLevel}
        onCancel={() => {
          setStuffModalOpen(false)
          onCancel()
        }}
        onConfirm={({ stuffId }) => {
          onCreate({ kind: 'equip-stuff', stuffId })
          setStuffModalOpen(false)
        }}
      />
    )
  }

  if (breedModalOpen) {
    return (
      <BreedPickerModal
        onCancel={() => {
          setBreedModalOpen(false)
          onCancel()
        }}
        onConfirm={({ breedId }) => {
          onCreate({ kind: 'change-breed', breedId })
          setBreedModalOpen(false)
        }}
      />
    )
  }

  if (kind == null) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        {ACTION_KINDS.map((k, idx) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              if (k === 'dungeon-achievements') setDungeonModalOpen(true)
              else if (k === 'equip-stuff') setStuffModalOpen(true)
              else if (k === 'change-breed') setBreedModalOpen(true)
              else setKind(k)
            }}
            title={getActionLabel(k)}
            aria-label={getActionLabel(k)}
            style={{ animationDelay: `${idx * 40}ms` }}
            className="w-12 h-12 rounded-sm border-2 border-arcane-500/40 bg-ink-900/50 hover:border-gold-500 hover:bg-ink-800/80 hover:shadow-[0_0_8px_rgba(245,197,66,0.35)] transition-colors flex items-center justify-center p-1.5 animate-pop-in"
          >
            <img src={getActionIcon(k)} alt="" className="w-full h-full object-contain" />
          </button>
        ))}
        <button
          onClick={onCancel}
          style={{ animationDelay: `${ACTION_KINDS.length * 40}ms` }}
          className="w-12 h-12 text-white/40 hover:text-blood-300 text-lg rounded-sm border-2 border-arcane-500/20 hover:border-blood-500/50 transition-colors animate-pop-in"
          title="Annuler"
          aria-label="Annuler"
        >
          ✕
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-sm border border-arcane-500/40 bg-ink-900/80 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <button
          onClick={() => setKind(null)}
          className="flex items-center gap-1.5 text-[11px] font-mono text-white/40 hover:text-white"
        >
          <span>←</span>
          <img src={getActionIcon(kind)} alt="" className="w-4 h-4 object-contain" />
          <span>{getActionLabel(kind)}</span>
        </button>
        <button
          onClick={onCancel}
          className="text-white/40 hover:text-white text-xs"
          aria-label="Annuler"
        >
          ✕
        </button>
      </div>
      {kind === 'farm-area'    && <FarmAreaForm    onCreate={onCreate} />}
      {kind === 'travel-to'    && <TravelToForm    onCreate={onCreate} />}
      {kind === 'reach-level'  && <ReachLevelForm  onCreate={onCreate} />}
    </div>
  )
}

/* ---------- Helpers communs ---------- */

function EntitySelect({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: number | string | ''
  onChange: (v: number | string) => void
  options: Array<{ id: number | string; name: string }>
  placeholder: string
}) {
  return (
    <select
      value={value === '' ? '' : String(value)}
      onChange={(e) => {
        const v = e.target.value
        const asNum = Number(v)
        onChange(
          Number.isFinite(asNum) && !Number.isNaN(asNum) && /^\d+$/.test(v) ? asNum : v,
        )
      }}
      className="w-full bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-white focus:outline-none focus:border-gold-500"
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {options.map((o) => (
        <option key={o.id} value={String(o.id)}>
          {o.name}
        </option>
      ))}
    </select>
  )
}

function PrimaryBtn({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="btn-gold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  )
}

/* ---------- Forms ---------- */

function FarmAreaForm({ onCreate }: { onCreate: (a: StepActionInput) => void }) {
  const subareas = useLiveQuery(() => db.subareas.orderBy('name').toArray(), [], [])
  const [subareaId, setSubareaId] = useState<number | ''>('')
  const [duration, setDuration] = useState<string>('')
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const arr = (subareas ?? []).filter((s) => (s.name ?? '').toLowerCase().includes(q))
    return arr.slice(0, 100)
  }, [subareas, query])

  return (
    <div className="space-y-2">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filtrer les zones…"
        className="w-full bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-white/90 focus:outline-none focus:border-gold-500"
      />
      <EntitySelect
        value={subareaId}
        onChange={(v) => setSubareaId(Number(v))}
        options={filtered.map((s) => ({ id: s.id, name: s.name ?? `#${s.id}` }))}
        placeholder="Choisir une zone…"
      />
      <input
        type="text"
        inputMode="numeric"
        value={duration}
        onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))}
        placeholder="Durée estimée (min, optionnel)"
        className="w-full bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
      />
      <PrimaryBtn
        disabled={subareaId === ''}
        onClick={() => {
          if (subareaId === '') return
          onCreate({
            kind: 'farm-area',
            subareaId: Number(subareaId),
            ...(duration ? { durationMin: Number(duration) } : {}),
          })
        }}
      >
        Ajouter
      </PrimaryBtn>
    </div>
  )
}

function TravelToForm({ onCreate }: { onCreate: (a: StepActionInput) => void }) {
  const [x, setX] = useState<string>('')
  const [y, setY] = useState<string>('')
  const [label, setLabel] = useState<string>('')
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-1.5">
        <input
          type="text"
          inputMode="numeric"
          value={x}
          onChange={(e) => setX(e.target.value.replace(/[^\d-]/g, ''))}
          placeholder="x"
          className="bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-center tabular-nums text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
        />
        <input
          type="text"
          inputMode="numeric"
          value={y}
          onChange={(e) => setY(e.target.value.replace(/[^\d-]/g, ''))}
          placeholder="y"
          className="bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-center tabular-nums text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
        />
      </div>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Note (ex: Zaap Astrub centre)"
        className="w-full bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
      />
      <PrimaryBtn
        disabled={x === '' && y === ''}
        onClick={() => {
          const coords = x !== '' && y !== '' ? { x: Number(x), y: Number(y) } : undefined
          onCreate({
            kind: 'travel-to',
            ...(coords ? { coords } : {}),
            ...(label ? { note: label } : {}),
          })
        }}
      >
        Ajouter
      </PrimaryBtn>
    </div>
  )
}

function ReachLevelForm({ onCreate }: { onCreate: (a: StepActionInput) => void }) {
  const [level, setLevel] = useState<string>('')
  return (
    <div className="space-y-2">
      <input
        type="text"
        inputMode="numeric"
        value={level}
        onChange={(e) => setLevel(e.target.value.replace(/[^\d]/g, ''))}
        placeholder="Niveau à atteindre (1-200)"
        className="w-full bg-ink-900 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm text-center tabular-nums text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
      />
      <PrimaryBtn
        disabled={!level}
        onClick={() => {
          if (!level) return
          const n = Math.min(200, Math.max(1, Number(level)))
          onCreate({ kind: 'reach-level', level: n })
        }}
      >
        Ajouter
      </PrimaryBtn>
    </div>
  )
}
