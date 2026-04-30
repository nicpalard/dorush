// Explorateur XP : pour un stuff + un niveau donné, liste tous les monstres
// farmables avec l'XP qu'ils rapportent par combat (à la taille de groupe
// optimale, cf. `computeFarmStats`). Triable par XP, niveau, et par
// résistance pour repérer les mobs faibles dans un élément ciblé.
//
// Réutilise :
//   - `computeFarmStats` (taille opti + XP/combat à cette taille)
//   - `computeStuffWisdom` (sagesse totale du stuff sélectionné)
//   - `useIsMonsterFarmable` (filtre boss / quête / events / archi)

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Monster, type MonsterGrade } from '@/db/schema'
import { computeFarmStats } from '@/features/routes/farmStats'
import { useIsMonsterFarmable } from '@/features/monsters/farmable'
import { useCharacterSettings } from '@/features/character/settings'
import { computeStuffWisdom } from '@/features/stuffs/wisdom'
import { effectiveStuffLevel } from '@/features/stuffs/level'
import { MonsterThumb } from '@/components/monsters/MonsterThumb'
import { StuffPickerModal } from '@/components/routes/StuffPickerModal'
import { getElementIcon } from '@/assets/icons/elements'
import { useElementLabels, type ElementKey } from '@/features/elements/labels'
import type { DamageElement } from '@/features/dungeons/bestElement'

type SortKey = 'xp' | 'level' | 'res-terre' | 'res-feu' | 'res-eau' | 'res-air' | 'res-neutre'
type SortDir = 'asc' | 'desc'

const ELEMENTS: DamageElement[] = ['terre', 'feu', 'eau', 'air']

interface MonsterRow {
  monster: Monster
  grade: MonsterGrade
  level: number
  optimalMobs: number
  xpPerFight: number
  xpPerMob: number
  resistances: Record<ElementKey, number>
  /** Élément(s) avec la rés la plus basse (cf. `analyzeMonsterElements`). */
  weakest: ElementKey[]
}

export function XpExplorerPage() {
  const charSettings = useCharacterSettings()

  // ---- Inputs utilisateur ----
  const [stuffId, setStuffId] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [playerLevel, setPlayerLevel] = useState<number>(200)
  const [mapBonus, setMapBonus] = useState<number>(charSettings.xpBonus ?? 0)
  const [query, setQuery] = useState('')
  const [lvlMin, setLvlMin] = useState<number | ''>('')
  const [lvlMax, setLvlMax] = useState<number | ''>('')
  const [weaknessFilter, setWeaknessFilter] = useState<DamageElement | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('xp')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  // ---- Data ----
  const isFarmable = useIsMonsterFarmable()
  const allMonsters = useLiveQuery(() => db.monsters.toArray(), [], [] as Monster[])

  // Stuff sélectionné + tout ce qu'il faut pour calculer sa sagesse.
  const selectedStuff = useLiveQuery(
    async () => (stuffId ? await db.stuffs.get(stuffId) : undefined),
    [stuffId],
  )
  const stuffItemIds = useMemo(() => {
    if (!selectedStuff) return [] as number[]
    return Object.values(selectedStuff.slots).filter(
      (n): n is number => typeof n === 'number',
    )
  }, [selectedStuff])
  const stuffItems = useLiveQuery(
    () =>
      stuffItemIds.length > 0
        ? db.items.where('id').anyOf(stuffItemIds).toArray()
        : [],
    [stuffItemIds.join(',')],
    [],
  )
  const allEffects = useLiveQuery(() => db.effects.toArray(), [], [])
  const stuffSetIds = useMemo(() => {
    const set = new Set<number>()
    for (const it of stuffItems ?? []) {
      if (it.itemSetId != null) set.add(it.itemSetId)
    }
    return [...set]
  }, [stuffItems])
  const itemSets = useLiveQuery(
    () =>
      stuffSetIds.length > 0
        ? db.itemSets.where('id').anyOf(stuffSetIds).toArray()
        : [],
    [stuffSetIds.join(',')],
    [],
  )

  const wisdom = useMemo(() => {
    if (!selectedStuff) return 0
    const itemsById = new Map((stuffItems ?? []).map((it) => [it.id, it]))
    const effectsById = new Map((allEffects ?? []).map((e) => [e.id, e]))
    const setsById = new Map((itemSets ?? []).map((s) => [s.id, s]))
    return computeStuffWisdom(selectedStuff, itemsById, effectsById, setsById)
  }, [selectedStuff, stuffItems, allEffects, itemSets])

  const stuffLevel = useMemo(() => {
    if (!selectedStuff) return null
    const itemsById = new Map((stuffItems ?? []).map((it) => [it.id, it]))
    return effectiveStuffLevel(selectedStuff, itemsById)
  }, [selectedStuff, stuffItems])

  // ---- Calcul des lignes ----
  // Pour chaque monstre, on calcule la taille de groupe optimale et l'XP/combat
  // à cette taille — strictement la même formule que `farm-area` (zone), mais
  // appliquée à un seul monstre à la fois.
  const rows = useMemo<MonsterRow[]>(() => {
    if (!allMonsters || allMonsters.length === 0) return []
    const out: MonsterRow[] = []
    for (const m of allMonsters) {
      if (!isFarmable(m)) continue
      const grade = m.grades?.[m.grades.length - 1]
      if (!grade || (grade.level ?? 0) <= 0) continue

      const stats = computeFarmStats({
        monsters: [m],
        playerLevel,
        wisdom,
        mapRewardRate: mapBonus,
      })
      if (!stats) continue

      const resistances: Record<ElementKey, number> = {
        terre:  numOr(grade.earthResistance,   NaN),
        feu:    numOr(grade.fireResistance,    NaN),
        eau:    numOr(grade.waterResistance,   NaN),
        air:    numOr(grade.airResistance,     NaN),
        neutre: numOr(grade.neutralResistance, NaN),
      }
      // "Faiblesse" = rés finie la plus basse parmi les 4 éléments jouables
      // (neutre exclu — pas un build standard).
      const playable = ELEMENTS
        .map((k) => ({ k, v: resistances[k] }))
        .filter((e) => Number.isFinite(e.v))
      let weakest: ElementKey[] = []
      if (playable.length > 0) {
        const min = Math.min(...playable.map((e) => e.v))
        weakest = playable.filter((e) => e.v === min).map((e) => e.k)
      }

      out.push({
        monster: m,
        grade,
        level: grade.level,
        optimalMobs: stats.optimalMobsPerFight,
        xpPerFight: stats.xpPerFight,
        xpPerMob: stats.xpPerFight / stats.optimalMobsPerFight,
        resistances,
        weakest,
      })
    }
    return out
  }, [allMonsters, isFarmable, playerLevel, wisdom, mapBonus])

  // ---- Filtres + tri ----
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows
      .filter((r) => {
        if (lvlMin !== '' && r.level < lvlMin) return false
        if (lvlMax !== '' && r.level > lvlMax) return false
        if (q && !(r.monster.name ?? '').toLowerCase().includes(q)) return false
        if (weaknessFilter && !r.weakest.includes(weaknessFilter)) return false
        return true
      })
      .sort((a, b) => sortRows(a, b, sortKey, sortDir))
      .slice(0, 500)
  }, [rows, query, lvlMin, lvlMax, weaknessFilter, sortKey, sortDir])

  const labels = useElementLabels()

  return (
    <div className="space-y-6">
      {pickerOpen && (
        <StuffPickerModal
          contextLevel={playerLevel}
          initial={stuffId ? { stuffId } : undefined}
          onCancel={() => setPickerOpen(false)}
          onConfirm={({ stuffId: id }) => {
            setStuffId(id)
            setPickerOpen(false)
          }}
        />
      )}

      <header>
        <h1 className="heading-dofus text-3xl">Explorateur XP</h1>
        <p className="text-sm text-gold-200/70 mt-1">
          XP par combat à la taille de groupe optimale, pour le stuff + niveau
          choisis. Trie par meilleure XP ou par faiblesse élémentaire pour
          repérer les cibles d'un build mono-élément.
        </p>
      </header>

      {/* ---- Barre de configuration ---- */}
      <div className="panel-parchment p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          {/* Stuff */}
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
              Stuff
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="btn-ghost text-xs min-w-[180px] justify-start text-left"
              >
                {selectedStuff
                  ? `${selectedStuff.name}${stuffLevel != null ? ` · Lv ${stuffLevel}` : ''}`
                  : '— Choisir un stuff —'}
              </button>
              {selectedStuff && (
                <button
                  type="button"
                  onClick={() => setStuffId(null)}
                  className="btn-ghost text-[10px]"
                  title="Désélectionner"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="text-[10px] text-white/50 font-mono tabular-nums">
              Sagesse appliquée : <span className="text-gold-300">{wisdom}</span>
            </div>
          </div>

          {/* Niveau */}
          <NumberField
            label="Niveau perso"
            value={playerLevel}
            min={1}
            max={200}
            onChange={(v) => setPlayerLevel(Math.max(1, Math.min(200, v || 1)))}
            width="w-24"
          />

          {/* Bonus map */}
          <NumberField
            label="Bonus XP %"
            value={mapBonus}
            min={0}
            max={500}
            onChange={(v) => setMapBonus(Math.max(0, v || 0))}
            width="w-24"
            hint="Almanax + zone hebdo + abo"
          />

          {/* Lvl min/max */}
          <NumberField
            label="Lv min"
            value={lvlMin === '' ? null : lvlMin}
            min={0}
            max={200}
            onChange={(v) => setLvlMin(Number.isFinite(v) ? v : '')}
            onClear={() => setLvlMin('')}
            width="w-20"
          />
          <NumberField
            label="Lv max"
            value={lvlMax === '' ? null : lvlMax}
            min={0}
            max={200}
            onChange={(v) => setLvlMax(Number.isFinite(v) ? v : '')}
            onClear={() => setLvlMax('')}
            width="w-20"
          />

          {/* Recherche */}
          <div className="flex-1 min-w-[200px] flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
              Recherche
            </label>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nom de monstre…"
              className="bg-ink-800 border border-gold-800/60 rounded-sm px-3 py-1.5 font-body text-gold-50 placeholder:text-gold-300/40 text-sm focus:outline-none focus:border-gold-500"
            />
          </div>
        </div>

        {/* Faiblesse + tri */}
        <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-arcane-500/20">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
              Faiblesse
            </span>
            <button
              type="button"
              onClick={() => setWeaknessFilter(null)}
              className={chipCls(weaknessFilter === null)}
              title="Tous les monstres"
            >
              tous
            </button>
            {ELEMENTS.map((el) => (
              <button
                key={el}
                type="button"
                onClick={() =>
                  setWeaknessFilter(weaknessFilter === el ? null : el)
                }
                className={chipCls(weaknessFilter === el)}
                title={`Mobs faibles en ${labels[el]}`}
              >
                <img
                  src={getElementIcon(el)}
                  alt=""
                  className="h-4 w-4 object-contain"
                />
                <span>{labels[el]}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto text-xs text-white/60 font-mono tabular-nums">
            {filtered.length} monstre{filtered.length > 1 ? 's' : ''}
            {rows.length !== filtered.length && (
              <span className="text-white/40"> / {rows.length}</span>
            )}
          </div>
        </div>
      </div>

      {/* ---- Tableau ---- */}
      {rows.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="panel-parchment overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ink-900/60 border-b border-arcane-500/30">
                <tr className="text-[10px] uppercase tracking-wider text-gold-400/80">
                  <th className="text-left p-2 pl-3">Monstre</th>
                  <ThSort
                    label="Lv"
                    active={sortKey === 'level'}
                    dir={sortDir}
                    onClick={() => toggleSort('level')}
                  />
                  <ThSort
                    label="Groupe opti"
                    active={false}
                    dir={sortDir}
                    onClick={undefined}
                  />
                  <ThSort
                    label="XP / combat"
                    active={sortKey === 'xp'}
                    dir={sortDir}
                    onClick={() => toggleSort('xp')}
                    align="right"
                  />
                  {ELEMENTS.map((el) => (
                    <ThElementSort
                      key={el}
                      element={el}
                      label={labels[el]}
                      active={sortKey === resSortKey(el)}
                      dir={sortDir}
                      onClick={() => toggleSort(resSortKey(el))}
                    />
                  ))}
                  <ThElementSort
                    element={null}
                    label={labels.neutre}
                    active={sortKey === 'res-neutre'}
                    dir={sortDir}
                    onClick={() => toggleSort('res-neutre')}
                  />
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <Row key={row.monster.id} row={row} weaknessFilter={weaknessFilter} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )

  function toggleSort(k: SortKey) {
    if (sortKey === k) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(k)
      // Defaults : XP descendant, niveau / résistances ascendant (faiblesse en haut)
      setSortDir(k === 'xp' ? 'desc' : k === 'level' ? 'desc' : 'asc')
    }
  }
}

// ---- Helpers de tri ----

function resSortKey(el: DamageElement): SortKey {
  return `res-${el}` as SortKey
}

function sortRows(a: MonsterRow, b: MonsterRow, key: SortKey, dir: SortDir): number {
  const sign = dir === 'asc' ? 1 : -1
  const get = (r: MonsterRow): number => {
    switch (key) {
      case 'xp':         return r.xpPerFight
      case 'level':      return r.level
      case 'res-terre':  return numOr(r.resistances.terre,  Number.POSITIVE_INFINITY)
      case 'res-feu':    return numOr(r.resistances.feu,    Number.POSITIVE_INFINITY)
      case 'res-eau':    return numOr(r.resistances.eau,    Number.POSITIVE_INFINITY)
      case 'res-air':    return numOr(r.resistances.air,    Number.POSITIVE_INFINITY)
      case 'res-neutre': return numOr(r.resistances.neutre, Number.POSITIVE_INFINITY)
    }
  }
  return sign * (get(a) - get(b))
}

function numOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

// ---- Composants internes ----

function Row({
  row,
  weaknessFilter,
}: {
  row: MonsterRow
  weaknessFilter: DamageElement | null
}) {
  const { monster, level, optimalMobs, xpPerFight, xpPerMob, resistances, weakest } = row
  return (
    <tr className="border-b border-arcane-500/10 hover:bg-ink-900/40 transition-colors">
      <td className="p-2 pl-3">
        <div className="flex items-center gap-2 min-w-0">
          <MonsterThumb monster={monster} size="md" />
          <Link
            to={`/bestiary/${monster.id}`}
            className="font-display text-sm text-gold-100 hover:text-gold-50 truncate"
          >
            {monster.name ?? `#${monster.id}`}
          </Link>
        </div>
      </td>
      <td className="p-2 text-center tabular-nums">{level}</td>
      <td className="p-2 text-center text-white/80 tabular-nums">
        ×{optimalMobs}
      </td>
      <td className="p-2 text-right">
        <div className="font-display text-base text-gold-200 tabular-nums">
          {Math.round(xpPerFight).toLocaleString('fr-FR')}
        </div>
        <div className="text-[10px] text-white/40 font-mono tabular-nums">
          {Math.round(xpPerMob).toLocaleString('fr-FR')}/mob
        </div>
      </td>
      {ELEMENTS.map((el) => (
        <ResCell
          key={el}
          value={resistances[el]}
          highlight={weakest.includes(el)}
          dim={weaknessFilter !== null && weaknessFilter !== el}
        />
      ))}
      <ResCell value={resistances.neutre} highlight={false} dim={false} />
    </tr>
  )
}

function ResCell({
  value,
  highlight,
  dim,
}: {
  value: number
  highlight: boolean
  dim: boolean
}) {
  if (!Number.isFinite(value)) {
    return <td className="p-2 text-center text-white/30 tabular-nums">—</td>
  }
  // Code couleur : vert = faible (= bon à taper), rouge = résistant.
  // Seuils choisis sur la plage typique des mobs Dofus (-25 à 80).
  const color =
    value <= 0 ? 'text-emerald-300'
    : value < 20 ? 'text-emerald-400/90'
    : value < 40 ? 'text-amber-300/90'
    : value < 60 ? 'text-orange-300/90'
    : 'text-rose-400'

  return (
    <td
      className={`p-2 text-center tabular-nums ${color} ${highlight ? 'font-bold' : ''} ${dim ? 'opacity-30' : ''}`}
    >
      {value > 0 ? `+${value}` : value}
    </td>
  )
}

function ThSort({
  label,
  active,
  dir,
  onClick,
  align = 'center',
}: {
  label: string
  active: boolean
  dir: SortDir
  onClick: (() => void) | undefined
  align?: 'left' | 'center' | 'right'
}) {
  const alignCls = align === 'right' ? 'text-right' : align === 'left' ? 'text-left' : 'text-center'
  return (
    <th className={`p-2 ${alignCls}`}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1 hover:text-gold-200 transition-colors ${active ? 'text-gold-300' : ''}`}
        >
          <span>{label}</span>
          {active && <span>{dir === 'asc' ? '▲' : '▼'}</span>}
        </button>
      ) : (
        <span>{label}</span>
      )}
    </th>
  )
}

function ThElementSort({
  element,
  label,
  active,
  dir,
  onClick,
}: {
  element: DamageElement | null
  label: string
  active: boolean
  dir: SortDir
  onClick: () => void
}) {
  const iconKey: ElementKey = element ?? 'neutre'
  return (
    <th className="p-2 text-center">
      <button
        type="button"
        onClick={onClick}
        title={`Trier par résistance ${label}`}
        className={`inline-flex items-center gap-1 hover:text-gold-200 transition-colors ${active ? 'text-gold-300' : ''}`}
      >
        <img src={getElementIcon(iconKey)} alt={label} className="h-4 w-4 object-contain" />
        {active && <span>{dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    </th>
  )
}

function NumberField({
  label,
  value,
  onChange,
  onClear,
  min,
  max,
  width = 'w-24',
  hint,
}: {
  label: string
  value: number | null
  onChange: (v: number) => void
  onClear?: () => void
  min?: number
  max?: number
  width?: string
  hint?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
        {label}
      </label>
      <div className="flex items-center gap-1">
        <input
          type="number"
          value={value ?? ''}
          min={min}
          max={max}
          onChange={(e) => {
            const raw = e.target.value
            if (raw === '' && onClear) onClear()
            else onChange(Number(raw))
          }}
          className={`bg-ink-800 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm tabular-nums focus:outline-none focus:border-gold-500 ${width}`}
        />
      </div>
      {hint && <span className="text-[9px] text-white/40 font-mono">{hint}</span>}
    </div>
  )
}

function chipCls(active: boolean): string {
  return [
    'inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border text-xs transition-colors',
    active
      ? 'border-gold-400 bg-gold-500/15 text-gold-100'
      : 'border-arcane-500/40 text-white/70 hover:border-gold-500/60 hover:text-gold-200',
  ].join(' ')
}

function EmptyState() {
  return (
    <div className="panel-parchment p-10 text-center text-white/60">
      <p className="text-sm">
        Aucun monstre en base — synchronise d'abord les données depuis la{' '}
        <Link to="/sync" className="underline decoration-gold-500/60 hover:text-gold-100">
          page Sync
        </Link>
        .
      </p>
    </div>
  )
}
