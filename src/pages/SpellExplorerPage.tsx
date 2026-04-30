// Explorateur de sorts : pour un stuff + un niveau donnés, trouve le meilleur
// sort offensif de CHAQUE classe. Une ligne par classe, classée par dmg/tour
// du sort lead.
//
// Filtres (AoE/mono, élément) restreignent le pool de sorts considéré : si
// "AoE only" est actif, on prend le meilleur sort AoE de chaque classe.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  db,
  type Breed,
  type Spell,
  type SpellLevel,
} from '@/db/schema'
import {
  buildDamageContext,
  scoreSpellLevel,
  type SpellDamageScore,
} from '@/features/spells/damage'
import type { Element } from '@/features/spells/parseEffects'
import { useStuffBonuses } from '@/features/stuffs/aggregate'
import { effectiveStuffLevel } from '@/features/stuffs/level'
import { StuffPickerModal } from '@/components/routes/StuffPickerModal'
import { getElementIcon } from '@/assets/icons/elements'
import {
  spellElementToKey,
  useElementLabels,
  type ElementKey,
} from '@/features/elements/labels'

type SortKey = 'perTurn' | 'expected' | 'perAp' | 'apCost' | 'range'
type SortDir = 'asc' | 'desc'
type AoeFilter = 'all' | 'mono' | 'aoe'

const ELEMENTS_ORDER: Element[] = ['fire', 'water', 'earth', 'air', 'neutral']

interface BreedRow {
  breed: Breed
  /** Meilleur sort de cette classe matchant les filtres (par sortKey actuel). */
  best: { spell: Spell; level: SpellLevel; score: SpellDamageScore } | null
}

export function SpellExplorerPage() {
  // ---- Inputs ----
  const [stuffId, setStuffId] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [playerLevel, setPlayerLevel] = useState<number>(200)
  const [aoeFilter, setAoeFilter] = useState<AoeFilter>('all')
  const [elementFilter, setElementFilter] = useState<Element | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('perTurn')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  // ---- Stuff sélectionné ----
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
  const stuffLevel = useMemo(() => {
    if (!selectedStuff) return null
    const itemsById = new Map((stuffItems ?? []).map((it) => [it.id, it]))
    return effectiveStuffLevel(selectedStuff, itemsById)
  }, [selectedStuff, stuffItems])

  // Override le `targetLevel` du stuff avec le niveau saisi (utilisé par
  // `buildDamageContext` pour basePA et par le filtre de grades).
  const effectiveStuff = useMemo(
    () =>
      selectedStuff
        ? { ...selectedStuff, targetLevel: playerLevel }
        : null,
    [selectedStuff, playerLevel],
  )

  // useStuffBonuses ne peut pas être appelé conditionnellement.
  const FALLBACK_STUFF = useMemo(
    () => ({
      id: '__fallback__',
      name: '',
      slots: {},
      createdAt: 0,
      updatedAt: 0,
    }),
    [],
  )
  const bonuses = useStuffBonuses(effectiveStuff ?? FALLBACK_STUFF)

  // ---- Charge toutes les classes + tous leurs sorts en une passe ----
  const data = useLiveQuery(async () => {
    const breeds = await db.breeds.toArray()
    const allSpellIds = [
      ...new Set(breeds.flatMap((b) => b.breedSpellsId ?? [])),
    ]
    if (allSpellIds.length === 0) {
      return {
        breeds,
        spellsById: new Map<number, Spell>(),
        levelsBySpell: new Map<number, SpellLevel[]>(),
      }
    }
    const spells = await db.spells.where('id').anyOf(allSpellIds).toArray()
    const levels = await db.spellLevels
      .where('spellId')
      .anyOf(allSpellIds)
      .toArray()
    const spellsById = new Map(spells.map((s) => [s.id, s]))
    const levelsBySpell = new Map<number, SpellLevel[]>()
    for (const l of levels) {
      if (l.spellId == null) continue
      if (!levelsBySpell.has(l.spellId)) levelsBySpell.set(l.spellId, [])
      levelsBySpell.get(l.spellId)!.push(l)
    }
    return { breeds, spellsById, levelsBySpell }
  }, [])

  // ---- Calcul : pour chaque classe, meilleur sort matchant filtres ----
  const rows = useMemo<BreedRow[]>(() => {
    if (!data || !effectiveStuff) return []
    const { breeds, spellsById, levelsBySpell } = data
    const ctx = buildDamageContext(effectiveStuff, bonuses.byCharId)

    const out: BreedRow[] = []
    for (const breed of breeds) {
      const candidates: { spell: Spell; level: SpellLevel; score: SpellDamageScore }[] = []
      for (const sid of breed.breedSpellsId ?? []) {
        const spell = spellsById.get(sid)
        if (!spell) continue
        const grades = levelsBySpell.get(sid) ?? []
        const eligible = grades.filter(
          (g) => (g.minPlayerLevel ?? 0) <= playerLevel,
        )
        if (eligible.length === 0) continue
        const best = eligible.reduce((a, b) =>
          (b.grade ?? 0) > (a.grade ?? 0) ? b : a,
        )
        const score = scoreSpellLevel(best, ctx)
        if (!score) continue
        // Filtres AoE / élément appliqués au pool, AVANT la sélection du best
        // → on prend "le meilleur sort qui matche", pas "le best ever puis on
        // le jette s'il ne matche pas".
        if (aoeFilter === 'mono' && score.isAoe) continue
        if (aoeFilter === 'aoe' && !score.isAoe) continue
        if (elementFilter && score.dominantElement !== elementFilter) continue
        candidates.push({ spell, level: best, score })
      }
      // Best = max selon sortKey courant (donc le tri = la métrique de sélection)
      const best = candidates.length > 0
        ? candidates.reduce((a, b) =>
            metricOf(b.score, sortKey) > metricOf(a.score, sortKey) ? b : a,
          )
        : null
      out.push({ breed, best })
    }
    return out
  }, [data, effectiveStuff, bonuses.byCharId, playerLevel, aoeFilter, elementFilter, sortKey])

  const filtered = useMemo(() => {
    return [...rows].sort((a, b) => sortBreedRows(a, b, sortKey, sortDir))
  }, [rows, sortKey, sortDir])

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
        <h1 className="heading-dofus text-3xl">Explorateur de sorts</h1>
        <p className="text-sm text-gold-200/70 mt-1">
          Meilleur sort offensif de chaque classe pour le stuff + niveau
          choisis. Filtre par AoE/mono ou par élément pour cibler un usage
          précis (le meilleur sort matchant le filtre est sélectionné par
          classe).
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
        </div>

        {/* AoE + élément */}
        <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-arcane-500/20">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
              Cible
            </span>
            {(['all', 'mono', 'aoe'] as AoeFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setAoeFilter(f)}
                className={chipCls(aoeFilter === f)}
              >
                {f === 'all' ? 'tous' : f === 'mono' ? 'monocible' : 'AoE'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
              Élément
            </span>
            <button
              type="button"
              onClick={() => setElementFilter(null)}
              className={chipCls(elementFilter === null)}
            >
              tous
            </button>
            {ELEMENTS_ORDER.map((el) => {
              const key = spellElementToKey(el)
              return (
                <button
                  key={el}
                  type="button"
                  onClick={() =>
                    setElementFilter(elementFilter === el ? null : el)
                  }
                  className={chipCls(elementFilter === el)}
                  title={`Sorts dont l'élément dominant est ${labels[key]}`}
                >
                  <img
                    src={getElementIcon(key)}
                    alt=""
                    className="h-4 w-4 object-contain"
                  />
                  <span>{labels[key]}</span>
                </button>
              )
            })}
          </div>
          <div className="ml-auto text-xs text-white/60 font-mono tabular-nums">
            {filtered.filter((r) => r.best).length} / {filtered.length} classes
          </div>
        </div>
      </div>

      {/* ---- État vide ---- */}
      {!selectedStuff ? (
        <div className="panel-parchment p-10 text-center text-white/60 text-sm">
          Choisis un stuff pour voir le meilleur sort de chaque classe.
        </div>
      ) : (
        <div className="panel-parchment overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ink-900/60 border-b border-arcane-500/30">
                <tr className="text-[10px] uppercase tracking-wider text-gold-400/80">
                  <th className="text-left p-2 pl-3">Classe</th>
                  <th className="text-left p-2">Meilleur sort</th>
                  <th className="p-2 text-center">Élt</th>
                  <ThSort
                    label="PA"
                    active={sortKey === 'apCost'}
                    dir={sortDir}
                    onClick={() => toggleSort('apCost')}
                  />
                  <ThSort
                    label="PO"
                    active={sortKey === 'range'}
                    dir={sortDir}
                    onClick={() => toggleSort('range')}
                  />
                  <th className="p-2 text-center">×/tour</th>
                  <th className="p-2 text-center">CC%</th>
                  <th className="p-2 text-center">AoE</th>
                  <ThSort
                    label="Dmg / cast"
                    active={sortKey === 'expected'}
                    dir={sortDir}
                    onClick={() => toggleSort('expected')}
                    align="right"
                  />
                  <ThSort
                    label="Dmg / PA"
                    active={sortKey === 'perAp'}
                    dir={sortDir}
                    onClick={() => toggleSort('perAp')}
                    align="right"
                  />
                  <ThSort
                    label="Dmg / tour"
                    active={sortKey === 'perTurn'}
                    dir={sortDir}
                    onClick={() => toggleSort('perTurn')}
                    align="right"
                  />
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <Row key={row.breed.id} row={row} labels={labels} />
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
      setSortDir(k === 'apCost' || k === 'range' ? 'asc' : 'desc')
    }
  }
}

// ---- Helpers ----

function metricOf(s: SpellDamageScore, k: SortKey): number {
  switch (k) {
    case 'perTurn':  return s.perTurn
    case 'expected': return s.expected
    case 'perAp':    return s.perAp
    case 'apCost':   return -s.apCost   // "best" PA = le plus faible
    case 'range':    return s.range
  }
}

function sortBreedRows(
  a: BreedRow,
  b: BreedRow,
  key: SortKey,
  dir: SortDir,
): number {
  // Classes sans sort matchant en bas, indépendamment de la direction.
  if (!a.best && !b.best) return (a.breed.name ?? '').localeCompare(b.breed.name ?? '')
  if (!a.best) return 1
  if (!b.best) return -1
  const sign = dir === 'asc' ? 1 : -1
  const get = (r: BreedRow): number => {
    const s = r.best!.score
    switch (key) {
      case 'perTurn':  return s.perTurn
      case 'expected': return s.expected
      case 'perAp':    return s.perAp
      case 'apCost':   return s.apCost
      case 'range':    return s.range
    }
  }
  return sign * (get(a) - get(b))
}

// ---- Composants internes ----

function Row({
  row,
  labels,
}: {
  row: BreedRow
  labels: Record<ElementKey, string>
}) {
  const { breed, best } = row

  if (!best) {
    return (
      <tr className="border-b border-arcane-500/10 opacity-50">
        <td className="p-2 pl-3">
          <BreedCell breed={breed} />
        </td>
        <td className="p-2 text-white/40 italic text-xs" colSpan={9}>
          Aucun sort matchant
        </td>
      </tr>
    )
  }

  const { spell, score } = best
  const el = score.dominantElement ?? 'neutral'
  const elKey = spellElementToKey(el)

  return (
    <tr className="border-b border-arcane-500/10 hover:bg-ink-900/40 transition-colors">
      <td className="p-2 pl-3">
        <BreedCell breed={breed} />
      </td>
      <td className="p-2">
        <Link
          to={`/spells/${spell.id}`}
          className="flex items-center gap-2 min-w-0 group/spell"
        >
          <span className="h-9 w-9 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-arcane-500/30 flex items-center justify-center">
            {spell.img ? (
              <img src={spell.img} alt="" className="w-full h-full object-contain" />
            ) : (
              <span className="text-sm opacity-30">✨</span>
            )}
          </span>
          <span className="font-display text-sm text-gold-100 group-hover/spell:text-gold-50 truncate">
            {spell.name}
          </span>
        </Link>
      </td>
      <td className="p-2 text-center">
        <img
          src={getElementIcon(elKey)}
          alt={labels[elKey]}
          title={labels[elKey]}
          className="h-4 w-4 object-contain inline-block"
        />
      </td>
      <td className="p-2 text-center tabular-nums">{score.apCost}</td>
      <td className="p-2 text-center tabular-nums text-white/80">
        {score.minRange === score.range
          ? score.range
          : `${score.minRange}-${score.range}`}
      </td>
      <td className="p-2 text-center tabular-nums text-white/80">
        {score.castsPerTurn}
      </td>
      <td className="p-2 text-center tabular-nums text-white/60">
        {Math.round(score.critProb)}%
      </td>
      <td className="p-2 text-center">
        {score.isAoe ? (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm border border-arcane-500/50 text-[10px] text-arcane-300">
            AoE
          </span>
        ) : (
          <span className="text-white/30 text-[10px]">—</span>
        )}
      </td>
      <td className="p-2 text-right tabular-nums text-white/85">
        {fmt(score.expected)}
      </td>
      <td className="p-2 text-right tabular-nums text-white/85">
        {fmt(score.perAp)}
      </td>
      <td className="p-2 text-right">
        <span className="font-display text-base text-gold-200 tabular-nums">
          {fmt(score.perTurn)}
        </span>
      </td>
    </tr>
  )
}

function BreedCell({ breed }: { breed: Breed }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="h-7 w-7 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-arcane-500/30 flex items-center justify-center">
        {breed.img ? (
          <img src={breed.img} alt="" className="w-full h-full object-contain" />
        ) : (
          <span className="text-[10px] opacity-30">?</span>
        )}
      </span>
      <Link
        to={`/classes/${breed.id}`}
        className="font-display text-sm text-gold-100 hover:text-gold-50 truncate"
      >
        {breed.name}
      </Link>
    </div>
  )
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 100) return n.toFixed(0)
  if (n >= 10) return n.toFixed(1)
  return n.toFixed(2)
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
  onClick: () => void
  align?: 'left' | 'center' | 'right'
}) {
  const alignCls = align === 'right' ? 'text-right' : align === 'left' ? 'text-left' : 'text-center'
  return (
    <th className={`p-2 ${alignCls}`}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 hover:text-gold-200 transition-colors ${active ? 'text-gold-300' : ''}`}
      >
        <span>{label}</span>
        {active && <span>{dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    </th>
  )
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  width = 'w-24',
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  width?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] uppercase tracking-[0.25em] text-gold-400/90">
        {label}
      </label>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`bg-ink-800 border border-gold-800/60 rounded-sm px-2 py-1.5 text-sm tabular-nums focus:outline-none focus:border-gold-500 ${width}`}
      />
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
