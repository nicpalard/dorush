import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { isTypeAllowedAtSlot, type StuffSlotDef } from '@/features/stuffs/slots'
import { useSlotLabels } from '@/features/stuffs/slotLabels'
import { ItemHoverCard } from '@/components/items/ItemTooltip'
import { useItemsFilter } from '@/features/items/useItemsFilter'
import type {
  FilteredItem,
  ItemFilterSpec,
  SortSpec,
} from '@/features/items/filterSpec'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { useCharacteristicLabels } from '@/features/characteristics/labels'
import { evaluateCriterion } from '@/features/criterions/evaluate'

/** Contexte criterion pour l'évaluation "équipable" — miroir du type du filterSpec. */
interface PickerCriterionContext {
  level: number
  paTotal: number
  pmTotal: number
  strength: number
  chance: number
  intelligence: number
  agility: number
  wisdom: number
  vitality: number
  setCountsBySetId?: Record<number, number>
  occupiedPositions?: Set<number>
}

interface Props {
  slot: StuffSlotDef | null
  currentItemId?: number
  targetLevel?: number
  criterionContext?: PickerCriterionContext
  /**
   * IDs d'items à masquer de la liste, indépendamment des autres filtres.
   * Cas d'usage : on ne peut pas équiper deux fois le même Dofus/Trophée
   * dans les 6 slots Dofus — le caller passe ici les items déjà équipés
   * dans les AUTRES slots Dofus. L'item actuellement équipé dans le slot
   * courant n'est PAS à exclure (il doit rester affiché comme tel).
   */
  excludedItemIds?: ReadonlySet<number>
  onSelect: (itemId: number | null) => void
  onClose: () => void
}

// Nombre max d'items affichés dans la liste pour rester performant.
const MAX_RESULTS = 400

/**
 * Stats proposées dans le picker de tri et de contrainte — sous-ensemble
 * utile (rares et décisives). Les libellés viennent de `characteristics.name`
 * (DofusDB) via `useCharacteristicLabels()`, on stocke juste les charIds.
 */
const SORTABLE_CHAR_IDS: readonly number[] = [
  1, 23, 19, 26, 11, 10, 13, 14, 15, 12, 18, 86, 44, 48, 16, 25,
]

/**
 * Presets cliquables organisés en 3 rangées :
 *   1. stats rares (PA / PM / PO / Invo)
 *   2. caracs élémentaires + vita + sagesse
 *   3. extras (crit et variantes)
 * 1 clic = ajoute `requires ≥ 1` + trie par cette stat desc.
 * Re-clic = retire la contrainte et réinitialise le tri.
 */
const PRESET_ROWS: readonly (readonly number[])[] = [
  [1, 23, 19, 26],
  [11, 10, 13, 14, 15, 12],
  [18, 86, 44, 48, 16, 25],
]

type SortOption = 'level-desc' | 'level-asc' | 'name' | 'requires-sum' | `stat-${number}`

export function ItemPickerModal({
  slot,
  currentItemId,
  targetLevel,
  criterionContext,
  excludedItemIds,
  onSelect,
  onClose,
}: Props) {
  // ---- État du formulaire de filtre ----
  const [query, setQuery] = useState('')
  const [minLevel, setMinLevel] = useState<string>('')
  const [maxLevel, setMaxLevel] = useState<string>(targetLevel ? String(targetLevel) : '')
  const [sortOption, setSortOption] = useState<SortOption>('level-desc')
  const [requires, setRequires] = useState<
    Array<{ characteristicId: number; minValue: number }>
  >([])

  // ESC pour fermer
  useEffect(() => {
    if (!slot) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slot, onClose])

  // Reset quand on change de slot
  useEffect(() => {
    setQuery('')
    setMinLevel('')
    setMaxLevel(targetLevel ? String(targetLevel) : '')
    setRequires([])
    setSortOption('level-desc')
  }, [slot?.id, targetLevel])

  // Preset toggle : 1 clic ajoute la contrainte ≥1 + ajuste le tri,
  // re-clic retire et recule sur le tri précédent.
  //
  // Règle de tri après toggle :
  //   - 0 require    → 'level-desc' (baseline)
  //   - 1 require    → `stat-<charId>` (trie sur l'unique stat filtrée)
  //   - 2+ requires  → 'requires-sum' (somme des stats filtrées, chacune
  //                    pondérée à 1 — plus pertinent que "dernière cliquée")
  const togglePreset = (charId: number) => {
    const isActive = requires.some((r) => r.characteristicId === charId)
    const nextRequires = isActive
      ? requires.filter((r) => r.characteristicId !== charId)
      : [...requires, { characteristicId: charId, minValue: 1 }]
    setRequires(nextRequires)
    if (nextRequires.length === 0) setSortOption('level-desc')
    else if (nextRequires.length === 1) setSortOption(`stat-${nextRequires[0].characteristicId}`)
    else setSortOption('requires-sum')
  }

  // ---- Construction du spec JSON-sérialisable ----
  const spec: ItemFilterSpec = useMemo(() => {
    if (!slot) return {}
    const s: ItemFilterSpec = {
      superTypeIds: [slot.acceptedSuperTypeId],
    }
    if (query.trim()) s.query = query.trim()
    const minN = Number(minLevel)
    const maxN = Number(maxLevel)
    if (Number.isFinite(minN) && minLevel !== '') s.minLevel = minN
    if (Number.isFinite(maxN) && maxLevel !== '') s.maxLevel = maxN
    if (requires.length > 0) s.requires = requires
    s.sort = buildSort(sortOption, requires)
    s.limit = MAX_RESULTS
    return s
  }, [slot, query, minLevel, maxLevel, requires, sortOption])

  const result = useItemsFilter(spec)

  // Post-filtrage des items dont le `typeId` est restreint à d'autres slots
  // (ex: Prysmaradite → slot Dofus 1 uniquement, cf. TYPE_POSITION_OVERRIDE),
  // ainsi que des items explicitement exclus par le caller (unicité des
  // Dofus/Trophée à travers les 6 slots Dofus). Cette logique vit ici
  // pour ne pas polluer la couche filtre pure.
  const visibleItems = useMemo(() => {
    if (!slot) return result.items
    return result.items.filter((it) => {
      if (!isTypeAllowedAtSlot(it.typeId, slot.id)) return false
      if (excludedItemIds?.has(it.id)) return false
      return true
    })
  }, [result.items, slot, excludedItemIds])

  const slotLabels = useSlotLabels()
  const charLabels = useCharacteristicLabels()
  if (!slot) return null

  const slotLabel = slotLabels[slot.id] ?? slot.id
  const charLabel = (charId: number) => charLabels.get(charId) ?? `#${charId}`
  const truncated = result.total > MAX_RESULTS
  const sortStatCharId = sortOption.startsWith('stat-')
    ? Number(sortOption.replace('stat-', ''))
    : undefined
  const isSortBySum = sortOption === 'requires-sum'

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 backdrop-blur-sm p-4 pt-16 animate-fade-in-up"
      onClick={onClose}
    >
      <div
        className="panel-parchment w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-arcane-500/30">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-gold-400/90">
              Équiper un item
            </div>
            <h2 className="heading-dofus text-xl mt-1 truncate">{slotLabel}</h2>
          </div>
          <div className="flex gap-2 shrink-0">
            {currentItemId != null && (
              <button
                className="btn-ghost text-xs text-blood-300"
                onClick={() => {
                  onSelect(null)
                  onClose()
                }}
              >
                ✕ Retirer
              </button>
            )}
            <button className="btn-ghost text-xs" onClick={onClose}>Fermer</button>
          </div>
        </header>

        {/* Barre de filtres */}
        <div className="px-6 py-3 border-b border-arcane-500/20 space-y-2.5">
          {/* Ligne 1 : recherche + niveau + équipable */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Recherche nom…"
              className="flex-1 min-w-[180px] bg-ink-900/60 border border-gold-800/40 rounded-sm px-3 py-1.5 text-sm text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
            />
            <LevelInput
              placeholder="min"
              value={minLevel}
              onChange={setMinLevel}
              aria-label="Niveau minimum"
            />
            <span className="text-white/40 text-xs">→</span>
            <LevelInput
              placeholder="max"
              value={maxLevel}
              onChange={setMaxLevel}
              aria-label="Niveau maximum"
            />
          </div>

          {/* Presets sur 3 rangées sous la barre de recherche */}
          <div className="space-y-1.5">
            {PRESET_ROWS.map((row, rowIdx) => (
              <div key={rowIdx} className="flex items-center gap-1.5 flex-wrap">
                {row.map((charId) => {
                  const active = requires.some((r) => r.characteristicId === charId)
                  const label = charLabel(charId)
                  return (
                    <button
                      key={charId}
                      type="button"
                      onClick={() => togglePreset(charId)}
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-sm border text-[11px] font-mono transition-colors ${
                        active
                          ? 'border-gold-500 bg-gold-500/20 text-gold-100 shadow-[0_0_6px_rgba(245,197,66,0.3)]'
                          : 'border-arcane-500/40 bg-ink-900/50 text-white/70 hover:border-gold-500/50 hover:text-white'
                      }`}
                      title={active ? 'Retirer le filtre' : `Filtrer ≥ 1 ${label} + tri desc`}
                    >
                      <PresetIcon charId={charId} />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          {/* Ligne suivante : tri + contraintes + compteur */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <label className="flex items-center gap-2 text-xs font-mono text-white/60">
              <span className="uppercase tracking-wider text-[10px]">Tri</span>
              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value as SortOption)}
                className="bg-ink-900/60 border border-gold-800/40 rounded-sm px-2 py-1 text-white/90 focus:outline-none focus:border-gold-500"
              >
                <option value="level-desc">Niveau ↓</option>
                <option value="level-asc">Niveau ↑</option>
                <option value="name">Nom A→Z</option>
                {requires.length >= 2 && (
                  <option value="requires-sum">Somme des stats filtrées</option>
                )}
                <optgroup label="Par stat (desc)">
                  {SORTABLE_CHAR_IDS.map((charId) => (
                    <option key={charId} value={`stat-${charId}`}>
                      {charLabel(charId)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>

            <AddRequireButton
              onAdd={(req) => setRequires((rs) => [...rs, req])}
              existingCharIds={new Set(requires.map((r) => r.characteristicId))}
              charLabel={charLabel}
            />

            <div className="flex-1" />

            <span className="text-xs font-mono text-white/50 tabular-nums">
              {result.total.toLocaleString('fr-FR')} résultat{result.total > 1 ? 's' : ''}
              {truncated && ` (${MAX_RESULTS} affichés)`}
            </span>
          </div>

          {/* Chips de contraintes */}
          {requires.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {requires.map((r, i) => (
                <RequireChip
                  key={`${r.characteristicId}-${i}`}
                  req={r}
                  label={charLabel(r.characteristicId)}
                  onRemove={() => setRequires((rs) => rs.filter((_, idx) => idx !== i))}
                  onChange={(next) =>
                    setRequires((rs) => rs.map((x, idx) => (idx === i ? next : x)))
                  }
                />
              ))}
              <button
                onClick={() => setRequires([])}
                className="text-[10px] font-mono uppercase tracking-wider text-white/40 hover:text-blood-300 px-1.5"
              >
                reset
              </button>
            </div>
          )}
        </div>

        {/* Liste */}
        <div className="overflow-auto flex-1">
          {visibleItems.length === 0 ? (
            <div className="p-10 text-center text-white/50 font-mono text-sm">
              Aucun item trouvé avec ces critères.
            </div>
          ) : (
            <ul className="divide-y divide-arcane-500/10">
              {visibleItems.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  isCurrent={item.id === currentItemId}
                  sortStatCharId={sortStatCharId}
                  isSortBySum={isSortBySum}
                  requireCharIds={requires.map((r) => r.characteristicId)}
                  criterionContext={criterionContext}
                  onPick={() => {
                    onSelect(item.id)
                    onClose()
                  }}
                />
              ))}
            </ul>
          )}
          {truncated && (
            <div className="px-6 py-3 text-center text-xs font-mono text-gold-300/60 border-t border-arcane-500/20">
              {result.total - MAX_RESULTS} autre(s) résultat(s) masqué(s) — affine les filtres.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- Sub-components ----------

function PresetIcon({ charId }: { charId: number }) {
  const src = getCharacteristicIcon(charId)
  if (!src) return <span className="inline-block w-3.5 h-3.5 rounded-sm bg-ink-800" />
  return <img src={src} alt="" className="h-3.5 w-3.5 object-contain shrink-0" />
}

function buildSort(
  option: SortOption,
  requires: Array<{ characteristicId: number; minValue: number }>,
): SortSpec {
  switch (option) {
    case 'level-desc': return { by: 'level', dir: 'desc' }
    case 'level-asc':  return { by: 'level', dir: 'asc' }
    case 'name':       return { by: 'name', dir: 'asc' }
    case 'requires-sum': {
      // Fallback si la liste est vide ou ne contient qu'un élément — on retombe
      // sur un tri cohérent plutôt que renvoyer un objective sans poids.
      if (requires.length === 0) return { by: 'level', dir: 'desc' }
      if (requires.length === 1) {
        return { by: 'stat', characteristicId: requires[0].characteristicId, dir: 'desc' }
      }
      return {
        by: 'objective',
        weights: requires.map((r) => ({ characteristicId: r.characteristicId, weight: 1 })),
        dir: 'desc',
      }
    }
    default: {
      const charId = Number(option.replace('stat-', ''))
      return { by: 'stat', characteristicId: charId, dir: 'desc' }
    }
  }
}

function LevelInput({
  value,
  onChange,
  placeholder,
  'aria-label': ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  'aria-label'?: string
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className="w-14 bg-ink-900/60 border border-gold-800/40 rounded-sm px-2 py-1.5 text-sm text-center tabular-nums text-white/90 placeholder:text-white/30 focus:outline-none focus:border-gold-500"
    />
  )
}

function AddRequireButton({
  onAdd,
  existingCharIds,
  charLabel,
}: {
  onAdd: (req: { characteristicId: number; minValue: number }) => void
  existingCharIds: Set<number>
  charLabel: (charId: number) => string
}) {
  const [open, setOpen] = useState(false)
  const available = SORTABLE_CHAR_IDS.filter((charId) => !existingCharIds.has(charId))

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[10px] font-mono uppercase tracking-wider text-arcane-300 hover:text-white px-2 py-1 rounded-sm border border-arcane-500/50 hover:border-arcane-300 transition-colors"
      >
        + Contrainte stat
      </button>
    )
  }
  return (
    <div className="flex items-center gap-1 rounded-sm border border-arcane-400 bg-arcane-900/30 px-1.5 py-0.5">
      <select
        autoFocus
        className="bg-transparent text-xs font-mono text-white/90 focus:outline-none"
        defaultValue=""
        onChange={(e) => {
          const v = e.target.value
          if (!v) return
          onAdd({ characteristicId: Number(v), minValue: 1 })
          setOpen(false)
        }}
      >
        <option value="" disabled>
          choisir…
        </option>
        {available.map((charId) => (
          <option key={charId} value={charId} className="bg-ink-900">
            {charLabel(charId)}
          </option>
        ))}
      </select>
      <button
        onClick={() => setOpen(false)}
        className="text-white/50 hover:text-white text-xs px-1"
      >
        ✕
      </button>
    </div>
  )
}

function RequireChip({
  req,
  label,
  onChange,
  onRemove,
}: {
  req: { characteristicId: number; minValue: number }
  label: string
  onChange: (next: { characteristicId: number; minValue: number }) => void
  onRemove: () => void
}) {
  const icon = getCharacteristicIcon(req.characteristicId)
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm border border-arcane-500/50 bg-arcane-900/30 px-2 py-0.5">
      {icon && <img src={icon} alt="" className="h-4 w-4 shrink-0 object-contain" />}
      <span className="text-[11px] font-mono text-white/80">{label} ≥</span>
      <input
        type="text"
        inputMode="numeric"
        value={req.minValue}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, '')
          onChange({ ...req, minValue: raw === '' ? 0 : Number(raw) })
        }}
        className="w-10 bg-ink-900/70 border border-gold-800/40 rounded-sm px-1 py-0.5 text-xs text-center tabular-nums text-white/90 focus:outline-none focus:border-gold-500"
      />
      <button
        onClick={onRemove}
        className="text-white/40 hover:text-blood-300 text-[11px] leading-none px-0.5"
        aria-label="Retirer la contrainte"
      >
        ✕
      </button>
    </span>
  )
}

function ItemRow({
  item,
  isCurrent,
  sortStatCharId,
  isSortBySum,
  requireCharIds,
  criterionContext,
  onPick,
}: {
  item: FilteredItem
  isCurrent: boolean
  sortStatCharId: number | undefined
  /** Tri par somme des requires : toutes les stats filtrées contribuent. */
  isSortBySum: boolean
  /** Ids des stats filtrées (panneau "Exiger") à afficher en chips. */
  requireCharIds: number[]
  criterionContext?: PickerCriterionContext
  onPick: () => void
}) {
  // Liste des stats à afficher : on fusionne la stat de tri + toutes les stats
  // exigées, en dédupliquant et en gardant la stat de tri en premier pour que
  // l'utilisateur retrouve facilement celle sur laquelle la liste est ordonnée.
  const displayedCharIds = (() => {
    const ids: number[] = []
    if (sortStatCharId != null) ids.push(sortStatCharId)
    for (const id of requireCharIds) {
      if (!ids.includes(id)) ids.push(id)
    }
    return ids
  })()

  // Résolution live de l'image — le FilteredItem n'en porte pas, on le garde léger.
  const dexieItem = useLiveQuery(() => db.items.get(item.id), [item.id])

  // Évaluation du critère contre le stuff courant : si "failed", on marque
  // l'item comme non-équipable (contour violet brillant) tout en le laissant
  // sélectionnable — l'utilisateur voit qu'il existe mais sait que le stuff
  // actuel ne peut pas le porter.
  const criterion = (dexieItem?.raw as { criterions?: string } | undefined)?.criterions
  const notEquippable =
    criterionContext != null &&
    evaluateCriterion(criterion, {
      ...criterionContext,
      occupiedPositions: criterionContext.occupiedPositions,
    }) === 'failed'

  const rowCls = isCurrent
    ? 'bg-gold-500/10 hover:bg-gold-500/20'
    : 'hover:bg-ink-800/60'

  return (
    <li>
      <ItemHoverCard itemId={item.id}>
        <button
          type="button"
          onClick={onPick}
          className={`w-full flex items-center gap-3 px-6 py-2.5 text-left transition-colors ${rowCls}`}
          title={notEquippable ? 'Non équipable avec le stuff courant' : undefined}
        >
          <div
            className={`h-12 w-12 shrink-0 rounded-sm overflow-hidden flex items-center justify-center ${
              notEquippable
                ? 'border-2 border-blood-500 bg-blood-900/20 ring-1 ring-blood-500/40 shadow-[0_0_12px_rgba(200,30,60,0.35)]'
                : 'border border-arcane-500/30 bg-ink-900/80'
            }`}
          >
            {dexieItem?.img ? (
              <img src={dexieItem.img} alt="" className="w-full h-full object-contain" />
            ) : (
              <span className="text-xl opacity-30">◇</span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm text-white truncate">{item.name}</div>
            <div className="text-[11px] font-mono text-white/50">
              Niv. {item.level}
              {isCurrent && <span className="ml-2 text-gold-300">· équipé</span>}
            </div>
          </div>
          {displayedCharIds.length > 0 && (
            <div className="flex items-center gap-2 shrink-0 text-sm font-mono">
              {displayedCharIds.map((charId) => {
                const value = item.statsByCharId[charId] ?? 0
                const statIcon = getCharacteristicIcon(charId)
                const isRequire = requireCharIds.includes(charId)
                const contributesToSort =
                  charId === sortStatCharId || (isSortBySum && isRequire)
                return (
                  <div
                    key={charId}
                    className={`flex items-center gap-1 tabular-nums ${
                      contributesToSort
                        ? 'font-semibold text-gold-200'
                        : value > 0
                          ? 'text-white/70'
                          : 'text-white/30'
                    }`}
                  >
                    {statIcon && <img src={statIcon} alt="" className="h-4 w-4 object-contain" />}
                    <span>{value > 0 ? `+${value}` : value || '—'}</span>
                  </div>
                )
              })}
              {isSortBySum && item.score != null && (
                <div className="flex items-center gap-1 pl-2 border-l border-arcane-500/30 font-bold text-gold-100 tabular-nums">
                  <span className="text-[10px] uppercase tracking-wider text-white/40">Σ</span>
                  <span>{item.score > 0 ? `+${item.score}` : item.score}</span>
                </div>
              )}
            </div>
          )}
        </button>
      </ItemHoverCard>
    </li>
  )
}
