import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type SpellLevel } from '@/db/schema'
import { useSpell, useSpellLevels } from '@/features/resolvers/hooks'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { RawButton } from '@/components/debug/RawButton'
import { parseSpellLevel, type ParsedEffect } from '@/features/spells/parseEffects'
import { renderEffectTemplate } from '@/features/items/effects'
import { shapeFromLetter, shapeLabel } from '@/features/zones/zones'
import { ZoneIcon } from '@/components/ui/ZoneIcon'
import { Tooltip } from '@/components/ui/Tooltip'
import { getElementIcon, PUSH_DAMAGE_ICON, type ElementKey } from '@/assets/icons/elements'
import { useReadableCriterion } from '@/features/criterions/useReadableCriterion'
import { ReadableCriterion } from '@/components/debug/ReadableCriterion'

export function SpellDetailPage() {
  const { id } = useParams()
  const spellId = id ? Number(id) : NaN
  const spell = useSpell(Number.isFinite(spellId) ? spellId : undefined)
  const levels = useSpellLevels(Number.isFinite(spellId) ? spellId : undefined)
  // Vue détail au niveau max (200) — pas de gating perso, on montre tout.
  const playerLevel = 200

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
      {/* Entête : grade + niveau requis + critères d'état (chips à gauche). */}
      <div className="flex items-center gap-3 flex-wrap mb-3">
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
          <StatesCriterionChip criterion={level.statesCriterion} />
        )}
      </div>

      {/* Stats principales : icône + label + valeur, cohérent avec ItemTooltip. */}
      <div className="rounded-sm border border-arcane-500/25 bg-ink-800/40 p-2.5 mb-3">
        <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
          <SpellStatChip
            label="Coût"
            icon={getCharacteristicIcon(1)}
            iconLabel="PA"
            value={level.apCost}
          />
          <SpellStatChip
            label="Portée"
            icon={getCharacteristicIcon(19)}
            iconLabel="PO"
            value={
              level.minRange != null && level.range != null
                ? level.minRange === level.range
                  ? String(level.minRange)
                  : `${level.minRange}-${level.range}`
                : undefined
            }
          />
          {level.criticalHitProbability != null && level.criticalHitProbability > 0 && (
            <SpellStatChip
              label="Crit."
              icon={getCharacteristicIcon(18)}
              iconLabel="Critique"
              value={`${level.criticalHitProbability}%`}
            />
          )}
          {level.maxCastPerTurn != null && level.maxCastPerTurn > 0 && (
            <SpellStatChip
              label="Utilisation"
              iconLabel="Utilisations par tour"
              value={`${level.maxCastPerTurn}× / tour`}
            />
          )}
          {level.maxCastPerTarget != null && level.maxCastPerTarget > 0 && (
            <SpellStatChip
              label="Par cible"
              iconLabel="Utilisations par cible"
              value={`${level.maxCastPerTarget}×`}
            />
          )}
          {level.globalCooldown != null && level.globalCooldown > 0 && (
            <SpellStatChip
              label="CD"
              iconLabel="Cooldown global (tours)"
              value={level.globalCooldown}
            />
          )}
        </div>
        {/* Flags de ciblage/lancer — ligne subtile en dessous. */}
        {(level.castInLine ||
          level.castInDiagonal ||
          level.castTestLos ||
          level.needFreeCell) && (
          <div className="mt-2 pt-2 border-t border-arcane-500/15 flex items-center gap-1.5 flex-wrap">
            {level.castInLine && <BehaviorTag>ligne</BehaviorTag>}
            {level.castInDiagonal && <BehaviorTag>diagonale</BehaviorTag>}
            {level.castTestLos && <BehaviorTag>ligne de vue</BehaviorTag>}
            {level.needFreeCell && <BehaviorTag>case libre</BehaviorTag>}
          </div>
        )}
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

const TARGET_LABEL: Record<string, string> = {
  enemy: 'ennemis',
  ally: 'alliés',
  caster: 'soi-même',
  allyOrEnemy: 'tous',
  other: '',
}

/**
 * Mapping des clés "Element" (internes au parser, en anglais) vers les clés
 * `ElementKey` (en français) attendues par `ELEMENT_ICONS`. Deux vocabulaires
 * historiques — pas la peine d'uniformiser pour l'instant, un adapter suffit.
 */
const ELEMENT_TO_KEY: Record<string, ElementKey> = {
  fire: 'feu',
  water: 'eau',
  earth: 'terre',
  air: 'air',
  neutral: 'neutre',
}

/**
 * Rendu inline de la zone d'effet d'un sort : icône colorée + taille + tooltip
 * avec le label long. Retourne `null` pour les points uniques (pas de zone
 * à afficher). Les effets d'un même sort peuvent avoir des zones différentes
 * (ex. dmg sur AoE + buff sur soi), donc on rend par ligne plutôt qu'au
 * niveau du sort.
 */
function ZoneChip({ effect }: { effect: ParsedEffect }) {
  if (!('aoe' in effect)) return null
  const a = effect.aoe
  if (a.shape === 'P') return null // point = case unique, pas d'AoE à rendre
  const shape = shapeFromLetter(a.shape)
  // `fork` encode la taille visible comme `1 + param1` (cf. normalisation
  // DofusDB). Les autres shapes observées ont `param1 = taille directe`.
  const displaySize = shape === 'fork' ? a.radius + 1 : a.radius
  const label = shapeLabel(shape, displaySize) + (a.degressive ? ' (dégressif)' : '')
  return (
    <Tooltip label={label} className="inline-flex items-center gap-1">
      <ZoneIcon shape={shape} label={label} size="h-4 w-4" />
      {displaySize > 0 && shape !== 'self' && (
        <span className="font-mono text-[10px] text-white/60 tabular-nums">{displaySize}</span>
      )}
    </Tooltip>
  )
}

function TargetChip({ target }: { target: string }) {
  const label = TARGET_LABEL[target]
  if (!label) return null
  return <span className="text-[10px] font-mono text-white/40">· {label}</span>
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
  const target = 'target' in effect ? effect.target : ''

  // Tous les libellés viennent de `effects.description` DofusDB — aucun
  // texte hardcodé côté app. Le rendu a deux branches : entity refs (où un
  // placeholder `#N` est remplacé par un composant de résolution) et le
  // cas général (substitution numérique via renderEffectTemplate).
  const effectDef = effectsById.get(effect.effectId)
  const template = effectDef?.description ?? ''
  const { icon, colorClass } = getEffectStyle(effect, effectDef, charsById)

  let body: React.ReactNode
  if (effect.kind === 'entityRef') {
    const ref =
      effect.entityKind === 'monster' ? (
        <MonsterRef monsterId={effect.entityId} />
      ) : effect.entityKind === 'spell' ? (
        <SpellRef spellId={effect.entityId} />
      ) : (
        <StateRef stateId={effect.entityId} />
      )
    body = renderTemplateWithRef(template, ref)
  } else if (template) {
    body = <span>{renderEffectTemplate(template, effect.diceNum, effect.diceSide)}</span>
  } else {
    // Pas de template en DB — dernier recours, on montre le raw pour debug
    // plutôt que de risquer un libellé hardcodé incorrect.
    body = (
      <span className="opacity-60">
        Effet #{effect.effectId}
        {effect.diceNum !== 0 || effect.diceSide !== 0
          ? ` (${effect.diceNum}${effect.diceNum === effect.diceSide ? '' : `-${effect.diceSide}`})`
          : ''}
      </span>
    )
  }

  // Dispatch visibilité zone/duration/target — les lignes "give/steal PA/PM"
  // et "heal" ne référencent pas de zone via `aoe`, on regarde via 'aoe' in.
  const hasAoe = 'aoe' in effect
  return (
    <div className={`flex items-center gap-2 text-sm flex-wrap ${colorClass}`}>
      {icon && <img src={icon} alt="" className="h-4 w-4 object-contain" />}
      {body}
      {hasAoe && <ZoneChip effect={effect} />}
      {effect.duration > 0 && (
        <span className="text-[10px] font-mono text-arcane-300">· {effect.duration}T</span>
      )}
      <TargetChip target={target} />
    </div>
  )
}

/**
 * Retourne l'icône + la couleur à appliquer pour un effet parsé, sans
 * toucher au texte (qui vient toujours du template DofusDB). Centralise la
 * logique visuelle par kind — changer un ton = une seule ligne.
 */
function getEffectStyle(
  effect: ParsedEffect,
  effectDef: import('@/db/schema').Effect | undefined,
  charsById: Map<number, import('@/db/schema').Characteristic>,
): { icon: string | undefined; colorClass: string } {
  void charsById // réservé pour une évolution future (ex. colorer selon la carac)
  switch (effect.kind) {
    case 'damage':
    case 'lifesteal':
      return {
        icon: getElementIcon(ELEMENT_TO_KEY[effect.element] ?? 'neutre'),
        colorClass: ELEMENT_COLOR[effect.element] ?? 'text-white/80',
      }
    case 'heal':
      return { icon: undefined, colorClass: 'text-moss-300' }
    case 'pushback':
    case 'pull':
      return { icon: PUSH_DAMAGE_ICON, colorClass: 'text-arcane-300' }
    case 'stealPa':
    case 'stealPm':
      return {
        icon: getCharacteristicIcon(effect.kind === 'stealPa' ? 1 : 23),
        colorClass: 'text-blood-300',
      }
    case 'givePa':
    case 'givePm':
      return {
        icon: getCharacteristicIcon(effect.kind === 'givePa' ? 1 : 23),
        colorClass: 'text-gold-300',
      }
    case 'entityRef':
      return { icon: undefined, colorClass: 'text-arcane-300' }
    case 'custom': {
      // Fallback : icône dérivée de la caractéristique de l'effet si dispo.
      const charId = effectDef?.characteristic
      return {
        icon: charId != null ? getCharacteristicIcon(charId) : undefined,
        colorClass: 'text-white/80',
      }
    }
  }
}

/**
 * Ligne "Label: [icône] valeur" pour les stats d'un grade de sort. Même
 * vocabulaire visuel que `WeaponChip` dans ItemTooltip — on partage le look
 * entre armes et sorts pour qu'un joueur reconnaisse d'un coup d'œil.
 *
 * Retourne `null` si la valeur est vide.
 */
function SpellStatChip({
  label,
  icon,
  iconLabel,
  value,
}: {
  label: string
  icon?: string
  iconLabel: string
  value: number | string | undefined | null
}) {
  if (value == null || value === '') return null
  return (
    <Tooltip label={iconLabel} className="inline-flex items-center gap-1.5">
      <span className="text-white/55 font-mono text-[10px] uppercase tracking-wider">
        {label}:
      </span>
      {icon && <img src={icon} alt={iconLabel} className="h-5 w-5 object-contain" />}
      <span className="font-display text-[14px] text-white/95 tabular-nums">{value}</span>
    </Tooltip>
  )
}

/**
 * Chip qui résout `statesCriterion` via l'endpoint DofusDB
 * (`/criterion/<expr>?lang=fr`) et rend le texte lisible. Pendant le fetch
 * (tokens `null`) on retombe sur la string brute pour ne pas flasher un vide.
 */
function StatesCriterionChip({ criterion }: { criterion: string }) {
  const tokens = useReadableCriterion(criterion)
  return (
    <span
      className="chip border-arcane-500/40 text-arcane-300"
      title={`États requis pour lancer ce grade · ${criterion}`}
    >
      {tokens != null ? (
        <ReadableCriterion tokens={tokens} />
      ) : (
        <span className="font-mono">{criterion}</span>
      )}
    </span>
  )
}

/**
 * Rend un template DofusDB (`effects.description`) en injectant une ref
 * React à la place du placeholder `#N`. Les templates vus jusqu'ici n'ont
 * qu'UN placeholder (ou aucun), on traite le cas général proprement :
 *   - Avec placeholder : `"Invoque : #1"` → `"Invoque : " <Ref/> ""`
 *   - Sans placeholder : `"Pose un glyphe"` → `"Pose un glyphe " <Ref/>` (ref appendée)
 *
 * Les blocs conditionnels `{{~...}}` (pluriels, genres) sont strippés — ils
 * ne s'appliquent pas aux refs d'entité.
 */
function renderTemplateWithRef(template: string, ref: React.ReactNode): React.ReactNode {
  const clean = template.replace(/\{\{[^}]*\}\}/g, '').trim()
  const match = clean.match(/#\d+/)
  if (match && match.index != null) {
    const before = clean.slice(0, match.index)
    const after = clean.slice(match.index + match[0].length)
    return (
      <>
        {before && <span>{before}</span>}
        {ref}
        {after && <span>{after}</span>}
      </>
    )
  }
  return (
    <>
      <span>{clean}</span>
      {ref}
    </>
  )
}

/**
 * Helpers de résolution d'entité : chaque composant fait un `useLiveQuery`
 * Dexie sur la table concernée et rend un `<Link>` vers la page de détail,
 * avec un fallback `#id` pendant que la query hydrate. Les `name` en DB
 * sont déjà nettoyés des placeholders DofusDB côté sync (cf.
 * `features/entities/placeholders.ts` appelé depuis `resources.ts`).
 */
const linkCls = 'text-gold-300 underline decoration-gold-500/40 hover:text-gold-100'

function MonsterRef({ monsterId }: { monsterId: number }) {
  const monster = useLiveQuery(
    () => (monsterId ? db.monsters.get(monsterId) : undefined),
    [monsterId],
  )
  return (
    <Link to={`/bestiary/${monsterId}`} className={linkCls} onClick={(e) => e.stopPropagation()}>
      {monster?.name ?? `#${monsterId}`}
    </Link>
  )
}

function SpellRef({ spellId }: { spellId: number }) {
  const spell = useLiveQuery(
    () => (spellId ? db.spells.get(spellId) : undefined),
    [spellId],
  )
  return (
    <Link to={`/spells/${spellId}`} className={linkCls} onClick={(e) => e.stopPropagation()}>
      {spell?.name ?? `#${spellId}`}
    </Link>
  )
}

/**
 * États de sort : pas de page de détail dédiée (pour l'instant), donc on
 * rend juste le nom en doré sans lien. Quand/si `/states/:id` existe, on
 * remplacera le `<span>` par un `<Link>`.
 */
function StateRef({ stateId }: { stateId: number }) {
  const state = useLiveQuery(
    () => (stateId ? db.spellStates.get(stateId) : undefined),
    [stateId],
  )
  return (
    <span className="text-gold-300">
      {state?.name ?? `#${stateId}`}
    </span>
  )
}

/** Petite étiquette pour les flags comportementaux (ligne, LdV, case libre…). */
function BehaviorTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[10px] font-mono uppercase tracking-wider text-white/55 border border-arcane-500/30 bg-ink-900/40 rounded-sm px-1.5 py-0.5">
      {children}
    </span>
  )
}
