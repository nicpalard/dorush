import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type SpellLevel } from '@/db/schema'
import { useSpell, useSpellLevels } from '@/features/resolvers/hooks'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { RawButton } from '@/components/debug/RawButton'
import { useCharacterLevel } from '@/features/character/settings'
import { parseSpellLevel, type ParsedEffect } from '@/features/spells/parseEffects'
import { renderEffectTemplate } from '@/features/items/effects'

export function SpellDetailPage() {
  const { id } = useParams()
  const spellId = id ? Number(id) : NaN
  const spell = useSpell(Number.isFinite(spellId) ? spellId : undefined)
  const levels = useSpellLevels(Number.isFinite(spellId) ? spellId : undefined)
  const playerLevel = useCharacterLevel()

  const effectsRef = useLiveQuery(() => db.effects.toArray(), [], [])
  const charsRef = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const effectsById = useMemo(
    () => new Map((effectsRef ?? []).map((e) => [e.id, e])),
    [effectsRef],
  )
  const charsById = useMemo(
    () => new Map((charsRef ?? []).map((c) => [c.id, c])),
    [charsRef],
  )

  // Tous les grades triés par `grade` croissant.
  const sortedLevels = useMemo(
    () => [...(levels ?? [])].sort((a, b) => (a.grade ?? 0) - (b.grade ?? 0)),
    [levels],
  )

  // Grade sélectionné (défaut = le max). `null` tant que les levels ne sont pas chargés.
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null)
  useEffect(() => {
    if (sortedLevels.length === 0) return
    // À l'arrivée des levels, on sélectionne automatiquement le rang max si
    // rien n'a encore été choisi OU si la sélection précédente n'existe plus.
    const maxG = sortedLevels[sortedLevels.length - 1].grade ?? null
    setSelectedGrade((prev) => {
      if (prev == null) return maxG
      const stillThere = sortedLevels.some((l) => l.grade === prev)
      return stillThere ? prev : maxG
    })
  }, [sortedLevels])

  const selectedLevel = useMemo(() => {
    if (sortedLevels.length === 0) return null
    if (selectedGrade == null) return sortedLevels[sortedLevels.length - 1]
    return (
      sortedLevels.find((l) => l.grade === selectedGrade) ??
      sortedLevels[sortedLevels.length - 1]
    )
  }, [sortedLevels, selectedGrade])

  if (!Number.isFinite(spellId)) return <p className="text-white/80">ID invalide.</p>
  if (spell === undefined) return <p className="text-white/80">Chargement…</p>
  if (!spell) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Sort introuvable.</p>
        <Link to="/sync" className="btn-ghost mt-4 inline-flex">Sync</Link>
      </div>
    )
  }

  const hasAnyLevels = levels && levels.length > 0

  return (
    <div className="space-y-6">
      <Link to="#" onClick={(e) => { e.preventDefault(); history.back() }} className="text-sm text-gold-300 hover:text-white">
        ← Retour
      </Link>

      <header className="panel-parchment p-6 flex gap-6 items-start flex-wrap">
        <div className="w-24 h-24 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/40 flex items-center justify-center">
          {spell.img ? (
            <img src={spell.img} alt={spell.name} className="w-full h-full object-contain" />
          ) : (
            <span className="text-4xl opacity-40">✨</span>
          )}
        </div>
        <div className="flex-1 min-w-[220px]">
          <div className="flex items-start gap-3">
            <h1 className="heading-dofus text-3xl flex-1">{spell.name ?? `Sort #${spell.id}`}</h1>
            <RawButton
              title={spell.name ?? `Sort #${spell.id}`}
              subtitle={`spell #${spell.id}`}
              data={spell}
              size="md"
            />
          </div>
          <div className="mt-2 flex gap-2 flex-wrap">
            {hasAnyLevels && (
              <span className="chip">
                {levels!.length} grade{levels!.length > 1 ? 's' : ''}
              </span>
            )}
            {spell.typeId != null && <span className="chip">Type #{spell.typeId}</span>}
          </div>
          {spell.description && (
            <p className="mt-3 text-sm text-white/80 italic">{spell.description}</p>
          )}
        </div>
      </header>

      {!hasAnyLevels && (
        <div className="panel-parchment p-6 text-sm text-white/70">
          Pas de détails par grade. Lance la sync sur{' '}
          <Link to="/sync" className="underline font-mono">spell-levels</Link>.
        </div>
      )}

      {hasAnyLevels && selectedLevel && (
        <section className="panel-parchment p-6">
          <div className="flex items-end justify-between mb-4 flex-wrap gap-2">
            <h2 className="font-display uppercase tracking-wider text-white">
              Rang {selectedLevel.grade}
            </h2>
            <GradeSelector
              sortedLevels={sortedLevels}
              selectedGrade={selectedLevel.grade ?? null}
              onSelect={setSelectedGrade}
            />
          </div>
          <SpellLevelCard
            level={selectedLevel}
            effectsById={effectsById}
            charsById={charsById}
            highlighted
            playerLevel={playerLevel}
          />
        </section>
      )}
    </div>
  )
}

/** Mini sélecteur "Niveau 55 · 122 · 189" à la DofusDB. */
function GradeSelector({
  sortedLevels,
  selectedGrade,
  onSelect,
}: {
  sortedLevels: SpellLevel[]
  selectedGrade: number | null
  onSelect: (grade: number) => void
}) {
  return (
    <div className="flex items-center gap-3 text-sm font-mono">
      <span className="text-white/60">Niveau</span>
      {sortedLevels.map((l) => {
        const lvl = l.minPlayerLevel ?? 0
        const g = l.grade ?? 0
        const active = g === selectedGrade
        return (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelect(g)}
            className={`px-1 transition-colors tabular-nums ${
              active
                ? 'text-gold-300 font-black'
                : 'text-white/40 hover:text-white'
            }`}
            title={`Rang ${g}`}
          >
            {lvl}
          </button>
        )
      })}
    </div>
  )
}

function SpellLevelCard({
  level,
  effectsById,
  charsById,
  highlighted,
  playerLevel,
}: {
  level: SpellLevel
  effectsById: Map<number, import('@/db/schema').Effect>
  charsById: Map<number, import('@/db/schema').Characteristic>
  highlighted?: boolean
  playerLevel: number
}) {
  const minPlayerLevel = level.minPlayerLevel ?? 0
  const locked = minPlayerLevel > playerLevel
  // Parser dédié aux sorts : filtre les markers système + extrait structure
  // (damage / pushback / heal / custom) avec zone et cible.
  const parsed = parseSpellLevel(level)

  return (
    <div
      className={`rounded-sm border p-4 transition-opacity ${
        highlighted
          ? 'border-gold-500/60 bg-ink-700/60 shadow-glow'
          : 'border-arcane-500/30 bg-ink-800/40'
      } ${locked ? 'opacity-50' : ''}`}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
        <div className="flex items-center gap-3">
          <div className="font-display uppercase tracking-wider text-gold-300">
            Grade {level.grade ?? '—'}
          </div>
          {minPlayerLevel > 0 && (
            <span
              className={`chip ${
                locked ? 'border-blood-500/60 text-blood-400' : 'border-arcane-500/40 text-white/60'
              }`}
              title={locked ? 'Non débloqué au niveau actuel' : 'Débloqué'}
            >
              Lv {minPlayerLevel}
            </span>
          )}
          {level.statesCriterion && (
            <span
              className="chip border-arcane-500/40 text-arcane-300 font-mono"
              title="États requis pour lancer ce grade"
            >
              {level.statesCriterion}
            </span>
          )}
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {level.apCost != null && (
            <Stat label="PA" value={level.apCost} tone="gold" />
          )}
          <Stat
            label="Portée"
            value={
              level.minRange != null && level.range != null
                ? level.minRange === level.range
                  ? String(level.minRange)
                  : `${level.minRange}-${level.range}`
                : '—'
            }
          />
          {level.criticalHitProbability != null && level.criticalHitProbability > 0 && (
            <Stat label="CC" value={`${level.criticalHitProbability}%`} tone="blood" />
          )}
          {level.maxCastPerTurn != null && level.maxCastPerTurn > 0 && (
            <Stat label="/ tour" value={level.maxCastPerTurn} />
          )}
          {level.maxCastPerTarget != null && level.maxCastPerTarget > 0 && (
            <Stat label="/ cible" value={level.maxCastPerTarget} />
          )}
          {level.globalCooldown != null && level.globalCooldown > 0 && (
            <Stat label="CD" value={level.globalCooldown} />
          )}
          {level.castInLine && <span className="chip">ligne</span>}
          {level.castInDiagonal && <span className="chip">diagonale</span>}
          {level.castTestLos && <span className="chip">LdV</span>}
          {level.needFreeCell && <span className="chip">case libre</span>}
        </div>
      </div>

      {parsed.normal.length > 0 && (
        <div className="space-y-1 mb-2">
          {parsed.normal.map((e, i) => (
            <SpellEffectLine key={i} effect={e} effectsById={effectsById} charsById={charsById} />
          ))}
        </div>
      )}

      {parsed.critical.length > 0 && (
        <div className="mt-2 pt-2 border-t border-arcane-500/20 space-y-1">
          <div className="text-[10px] font-mono uppercase tracking-wider text-blood-400 mb-1">
            Coup critique
          </div>
          {parsed.critical.map((e, i) => (
            <SpellEffectLine key={i} effect={e} effectsById={effectsById} charsById={charsById} />
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- Rendu d'un effet de sort ---------- */

const ELEMENT_COLOR: Record<string, string> = {
  fire:    'text-[#e07a4a]',
  earth:   'text-[#c48a3c]',
  water:   'text-[#4fa8d8]',
  air:     'text-[#7ecf9c]',
  neutral: 'text-white/70',
}

const ELEMENT_LABEL: Record<string, string> = {
  fire: 'Feu', earth: 'Terre', water: 'Eau', air: 'Air', neutral: 'Neutre',
}

const TARGET_LABEL: Record<string, string> = {
  enemy: 'ennemis',
  ally: 'alliés',
  caster: 'soi-même',
  allyOrEnemy: 'tous',
  other: '',
}

function formatAoe(e: ParsedEffect): string | null {
  if (!('aoe' in e)) return null
  const a = e.aoe
  if (a.shape === 'P') return null // point = case unique
  const base = a.shapeName
  const size = a.radius > 0 ? ` de ${a.radius} case${a.radius > 1 ? 's' : ''}` : ''
  const deg = a.degressive ? ' (dégressif)' : ''
  return `${base}${size}${deg}`
}

function SpellEffectLine({
  effect,
  effectsById,
  charsById,
}: {
  effect: ParsedEffect
  effectsById: Map<number, import('@/db/schema').Effect>
  charsById: Map<number, import('@/db/schema').Characteristic>
}) {
  const aoe = formatAoe(effect)
  const target = 'target' in effect ? TARGET_LABEL[effect.target] : ''

  // Damage / lifesteal : élément coloré + range
  if (effect.kind === 'damage' || effect.kind === 'lifesteal') {
    const cls = ELEMENT_COLOR[effect.element] ?? 'text-white/80'
    const label = effect.kind === 'lifesteal' ? 'vol' : 'dmg'
    const range = effect.min === effect.max ? `${effect.min}` : `${effect.min} à ${effect.max}`
    return (
      <div className={`flex items-center gap-2 text-sm ${cls}`}>
        <span className="font-bold tabular-nums">{range}</span>
        <span className="opacity-80">{label} {ELEMENT_LABEL[effect.element]}</span>
        {aoe && <span className="text-[10px] font-mono text-white/50">· {aoe}</span>}
        {target && <span className="text-[10px] font-mono text-white/40">· {target}</span>}
      </div>
    )
  }

  if (effect.kind === 'heal') {
    const range = effect.min === effect.max ? `${effect.min}` : `${effect.min} à ${effect.max}`
    return (
      <div className="flex items-center gap-2 text-sm text-moss-300">
        <span className="font-bold tabular-nums">{range}</span>
        <span className="opacity-80">soins</span>
        {target && <span className="text-[10px] font-mono text-white/40">· {target}</span>}
      </div>
    )
  }

  if (effect.kind === 'pushback' || effect.kind === 'pull') {
    const verb = effect.kind === 'pushback' ? 'Repousse de' : 'Attire de'
    return (
      <div className="flex items-center gap-2 text-sm text-arcane-300">
        <span>{verb} {effect.distance} case{effect.distance > 1 ? 's' : ''}</span>
        {aoe && <span className="text-[10px] font-mono text-white/50">· {aoe}</span>}
      </div>
    )
  }

  if (effect.kind === 'stealPa' || effect.kind === 'stealPm') {
    const label = effect.kind === 'stealPa' ? 'PA' : 'PM'
    return (
      <div className="flex items-center gap-2 text-sm text-blood-300">
        <span>Vole {effect.amount} {label}</span>
        {target && <span className="text-[10px] font-mono text-white/40">· {target}</span>}
      </div>
    )
  }

  if (effect.kind === 'givePa' || effect.kind === 'givePm') {
    const label = effect.kind === 'givePa' ? 'PA' : 'PM'
    return (
      <div className="flex items-center gap-2 text-sm text-gold-300">
        <span>+{effect.amount} {label}</span>
        {target && <span className="text-[10px] font-mono text-white/40">· {target}</span>}
      </div>
    )
  }

  // Fallback custom : on essaie de rendre via le template de la table effects.
  if (effect.kind !== 'custom') return null
  const effectDef = effectsById.get(effect.effectId)
  const template = effectDef?.description
  const charName =
    effectDef?.characteristic != null
      ? charsById.get(effectDef.characteristic)?.name
      : undefined
  const rendered = template
    ? renderEffectTemplate(template, effect.min, effect.max)
    : charName
      ? `${effect.min}${effect.min === effect.max ? '' : ` à ${effect.max}`} ${charName}`
      : `Effet #${effect.effectId} (${effect.min}${effect.min === effect.max ? '' : `-${effect.max}`})`
  const icon =
    effectDef?.characteristic != null
      ? getCharacteristicIcon(effectDef.characteristic)
      : null
  return (
    <div className="flex items-center gap-2 text-sm text-white/80">
      {icon && <img src={icon} alt="" className="h-4 w-4 object-contain" />}
      <span>{rendered}</span>
      {effect.duration > 0 && (
        <span className="text-[10px] font-mono text-arcane-300">
          · {effect.duration}T
        </span>
      )}
      {target && <span className="text-[10px] font-mono text-white/40">· {target}</span>}
    </div>
  )
}

function Stat({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: string | number
  tone?: 'default' | 'gold' | 'blood'
}) {
  const cls =
    tone === 'gold'
      ? 'border-gold-500/60 text-gold-300'
      : tone === 'blood'
        ? 'border-blood-500/60 text-blood-400'
        : 'border-arcane-500/40 text-arcane-300'
  return (
    <span className={`chip ${cls}`}>
      {label} {value}
    </span>
  )
}
