// Carte d'aperçu complète d'un stuff. Rendu réutilisé entre :
//   - la page /stuffs (liste)    → avec boutons Dupliquer/Supprimer + lien détail
//   - la modale StuffPickerModal → sélectionnable, pas de boutons d'action
//
// Deux modes de "click" :
//   - défaut : rendu en <Link> vers /stuffs/:id
//   - `onClick` fourni : rendu en <button>, pas de navigation
//
// Le prop `selected` ajoute un ring doré pour le mode picker.

import { Link, useNavigate } from 'react-router-dom'
import { db, type Stuff } from '@/db/schema'
import cardBackground from '@/assets/background.webp'
import { isDofusSlot, SLOT_POSITION, type StuffSlotId } from '@/features/stuffs/slots'
import { getSlotPlaceholderIcon } from '@/assets/icons/inventorySlots'
import { useStuffBonuses } from '@/features/stuffs/aggregate'
import { useEffectiveStuffLevel } from '@/features/stuffs/level'
import {
  BASE_INVOCATIONS,
  basePaAtLevel,
  BASE_PM,
  BASE_PO,
  PA_MAX,
  PM_MAX,
  effectiveElementDmg,
  itemBonusFor,
  statTotal,
  totalHp,
} from '@/features/stuffs/stats'
import { HeroHp, HeroMedallion } from '@/components/stuffs/StatMedallion'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { deleteStuff, duplicateStuff, updateStuff } from '@/features/stuffs/stuffActions'
import { evaluateCriterion, type CriterionContext } from '@/features/criterions/evaluate'
import { useStuffRenderUrl } from '@/features/stuffs/lookRenderer'
import { BreedPickerModal } from '@/components/routes/BreedPickerModal'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'

const C = {
  pa: 1, pm: 23, portee: 19, invocations: 26,
  force: 10, chance: 13, agilite: 14, intel: 15, sagesse: 12, vita: 11,
  dmgTerre: 88, dmgFeu: 89, dmgEau: 90, dmgAir: 91, dmgNeutre: 92,
} as const

// Découpe façon page détail : gauche = chapeau/cape/arme/bouclier/familier,
// droite = amulette/anneaux/ceinture/bottes. L'avatar tient le centre.
const CARD_LEFT_SLOTS: StuffSlotId[] = ['hat', 'cape', 'weapon', 'shield', 'pet']
const CARD_RIGHT_SLOTS: StuffSlotId[] = ['amulet', 'ring1', 'ring2', 'belt', 'boots']
const CARD_DOFUS_SLOTS: StuffSlotId[] = [
  'dofus1', 'dofus2', 'dofus3',
  'dofus4', 'dofus5', 'dofus6',
]

interface Props {
  stuff: Stuff
  /**
   * Si défini, la carte est rendue en `<button>` qui appelle `onClick` au lieu
   * de naviguer vers /stuffs/:id. Utilisé par les pickers/modales.
   */
  onClick?: () => void
  /** Affichage du bouton "sélectionné" (ring doré + glow). */
  selected?: boolean
  /** Affiche les boutons ⧉ Copier / ✕ Supprimer en overlay. */
  withActions?: boolean
  /** Double-clic handler, utile pour la sélection rapide dans un picker. */
  onDoubleClick?: () => void
  /**
   * Désactive les coins arrondis du `panel-parchment`. Utilisé quand la carte
   * est embedée dans un layout plus strict (ex: timeline route).
   */
  noRounded?: boolean
  /**
   * BreedId par défaut pour le rendu de l'avatar si le stuff n'a pas de
   * `renderBreedId` explicite. Ex: 1 sur /stuffs.
   */
  fallbackBreedId?: number
  /**
   * BreedId qui **force** le rendu de l'avatar, ignorant `renderBreedId`
   * du stuff. Utilisé dans la timeline route pour refléter la dernière
   * classe sélectionnée à ce point de la route.
   */
  overrideBreedId?: number
  /**
   * Mode d'affichage de la section caractéristiques :
   *   - 'full'    : grille 5×2 (caracs + dommages) — défaut
   *   - 'compact' : 2 cellules (meilleur élémentaire + sagesse)
   *   - 'hidden'  : section cachée
   */
  caracsMode?: 'full' | 'compact' | 'hidden'
}

export function StuffCard({
  stuff,
  onClick,
  selected = false,
  withActions = false,
  onDoubleClick,
  noRounded = false,
  fallbackBreedId,
  overrideBreedId,
  caracsMode = 'full',
}: Props) {
  const navigate = useNavigate()
  const bonuses = useStuffBonuses(stuff)
  const [breedPickerOpen, setBreedPickerOpen] = useState(false)
  const effectiveBreedId = overrideBreedId ?? stuff.renderBreedId ?? fallbackBreedId
  const renderUrl = useStuffRenderUrl(stuff, 600, { fallbackBreedId, overrideBreedId })
  const renderBreed = useLiveQuery(
    () => (effectiveBreedId != null ? db.breeds.get(effectiveBreedId) : undefined),
    [effectiveBreedId],
  )
  const itemsBonus = bonuses.byCharId
  // Niveau effectif = max(item.level) parmi les items équipés. 0 si rien.
  const derivedLevel = useEffectiveStuffLevel(stuff)
  const effectiveLevel = derivedLevel > 0 ? derivedLevel : 200
  const alterationOn = stuff.alterationEnabled !== false
  const altBonus = alterationOn ? 1 : 0

  const hpTotal = totalHp(
    effectiveLevel,
    statTotal(stuff.base, stuff.parcho, itemsBonus, 'vitality'),
  )
  const paTotal = basePaAtLevel(effectiveLevel) + itemBonusFor(itemsBonus, C.pa) + altBonus
  const pmTotal = BASE_PM + itemBonusFor(itemsBonus, C.pm) + altBonus
  const poTotal = BASE_PO + itemBonusFor(itemsBonus, C.portee) + altBonus
  const invocTotal = BASE_INVOCATIONS + itemBonusFor(itemsBonus, C.invocations)

  const occupiedPositions = new Set<number>()
  for (const slotId of Object.keys(stuff.slots) as Array<keyof typeof SLOT_POSITION>) {
    if (stuff.slots[slotId] != null) occupiedPositions.add(SLOT_POSITION[slotId])
  }
  const criterionContext: CriterionContext = {
    level: effectiveLevel,
    paTotal,
    pmTotal,
    strength:     statTotal(stuff.base, stuff.parcho, itemsBonus, 'strength'),
    chance:       statTotal(stuff.base, stuff.parcho, itemsBonus, 'chance'),
    intelligence: statTotal(stuff.base, stuff.parcho, itemsBonus, 'intelligence'),
    agility:      statTotal(stuff.base, stuff.parcho, itemsBonus, 'agility'),
    wisdom:       statTotal(stuff.base, stuff.parcho, itemsBonus, 'wisdom'),
    vitality:     statTotal(stuff.base, stuff.parcho, itemsBonus, 'vitality'),
    setCountsBySetId: bonuses.setCountsBySetId,
    occupiedPositions,
  }

  const intel   = statTotal(stuff.base, stuff.parcho, itemsBonus, 'intelligence')
  const force   = statTotal(stuff.base, stuff.parcho, itemsBonus, 'strength')
  const agi     = statTotal(stuff.base, stuff.parcho, itemsBonus, 'agility')
  const chance  = statTotal(stuff.base, stuff.parcho, itemsBonus, 'chance')
  const sagesse = statTotal(stuff.base, stuff.parcho, itemsBonus, 'wisdom')

  const handleDuplicate = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const id = await duplicateStuff(stuff.id)
    if (id) navigate(`/stuffs/${id}`)
  }

  const handleDelete = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (confirm(`Supprimer le stuff « ${stuff.name} » ?`)) deleteStuff(stuff.id)
  }

  const selectedCls = selected
    ? 'ring-2 ring-amber-400 shadow-glow-amber'
    : 'hover:shadow-glow'

  // Calcul du meilleur élémentaire — utilisé par le header compact.
  const bestElem = (() => {
    const cands = [
      { charId: C.intel,   value: intel,   color: 'text-[#e07a4a]' },
      { charId: C.force,   value: force,   color: 'text-[#c48a3c]' },
      { charId: C.chance,  value: chance,  color: 'text-[#4fa8d8]' },
      { charId: C.agilite, value: agi,     color: 'text-[#7ecf9c]' },
    ]
    return cands.reduce((a, b) => (b.value > a.value ? b : a))
  })()

  const inner = (
    <>
      {/* Fond d'ambiance faded (image asset + voile pour lisibilité) */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-20 bg-center bg-cover mix-blend-screen"
        style={{ backgroundImage: `url(${cardBackground})` }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink-950/30 via-transparent to-ink-950/50"
      />
      {/* Contenu au-dessus du fond */}
      <div className="relative">
      {/* Header : nom + niv à gauche, (stats compactes à droite si mode compact),
          boutons d'actions en overlay si withActions */}
      <div className="relative flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h2
            className={`heading-dofus text-lg text-gold-100 uppercase truncate ${
              caracsMode === 'compact' ? '' : 'text-center px-8'
            }`}
          >
            {stuff.name}
          </h2>
          {derivedLevel > 0 && (
            <div
              className={`mt-0.5 text-[11px] uppercase tracking-wider text-arcane-300 ${
                caracsMode === 'compact' ? '' : 'text-center'
              }`}
            >
              Niv. {derivedLevel}
            </div>
          )}
        </div>

        {caracsMode === 'compact' && (
          <div className="flex items-center gap-4 shrink-0">
            <CaracCell charId={bestElem.charId} value={bestElem.value} colorClass={bestElem.color} />
            <CaracCell charId={C.sagesse}       value={sagesse}        colorClass="text-[#b88ce8]" />
          </div>
        )}

        {withActions && (
          <div className="absolute top-0 right-0 flex gap-1">
            <button
              onClick={handleDuplicate}
              className="text-gold-300/40 hover:text-gold-200 text-sm p-1"
              title="Dupliquer"
              aria-label="Dupliquer"
            >
              ⧉
            </button>
            <button
              onClick={handleDelete}
              className="text-gold-300/40 hover:text-blood-400 text-sm p-1"
              title="Supprimer"
              aria-label="Supprimer"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Layout principal : stats à gauche, slots gauche + avatar + slots droite
          au centre, dofus à droite. Avatar = centre visuel de la carte. */}
      <div className="mt-4 grid grid-cols-[auto_auto_auto_auto_auto] gap-2 items-center justify-center">
        {/* Colonne 1 : médaillons de stats */}
        <div className="flex flex-col gap-3">
          <HeroHp value={hpTotal} size="sm" />
          <HeroMedallion value={paTotal} cap={PA_MAX} charId={C.pa}          label="PA"   size="sm" />
          <HeroMedallion value={pmTotal} cap={PM_MAX} charId={C.pm}          label="PM"   size="sm" />
          <HeroMedallion value={poTotal}             charId={C.portee}      label="PO"   size="sm" />
          <HeroMedallion value={invocTotal}          charId={C.invocations} label="Invo" size="sm" />
        </div>

        {/* Colonne 2 : slots de gauche (chapeau, cape, arme, bouclier, familier) */}
        <div className="flex flex-col gap-1.5 ml-3">
          {CARD_LEFT_SLOTS.map((slotId) => (
            <CardItemSlot key={slotId} slotId={slotId} itemId={stuff.slots[slotId]} criterionContext={criterionContext} />
          ))}
        </div>

        {/* Colonne 3 : AVATAR (centre visuel).
         *  Le conteneur réserve une largeur réduite ; l'image rend à pleine
         *  taille et déborde des deux côtés sur la marge vide du sprite →
         *  les slots se rapprochent visuellement du perso. */}
        <div className="relative flex items-center justify-center h-64 w-40">
          {renderUrl ? (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <img
                src={renderUrl}
                alt={renderBreed?.name ?? 'Avatar'}
                className="h-64 w-64 max-w-none object-contain -translate-x-3 scale-90"
                loading="lazy"
              />
            </div>
          ) : null}
          {renderUrl && withActions && (
            <div className="absolute bottom-0 right-0 flex gap-1 pointer-events-auto z-10">
              <button
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  const next: 'm' | 'f' = (stuff.renderSexe ?? 'f') === 'f' ? 'm' : 'f'
                  updateStuff(stuff.id, { renderSexe: next })
                }}
                className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm bg-ink-900/80 border border-arcane-500/40 text-white/70 hover:text-white hover:border-gold-500"
                title="Basculer sexe"
              >
                {(stuff.renderSexe ?? 'f') === 'f' ? '♀' : '♂'}
              </button>
              <button
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setBreedPickerOpen(true)
                }}
                className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm bg-ink-900/80 border border-arcane-500/40 text-white/70 hover:text-white hover:border-gold-500"
                title="Changer de classe"
              >
                ⟳
              </button>
            </div>
          )}
          {!renderUrl && withActions ? (
            <button
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setBreedPickerOpen(true)
              }}
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 h-64 w-64 flex flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed border-arcane-500/30 text-white/40 hover:text-white hover:border-gold-500/60 transition-colors pointer-events-auto"
            >
              <span className="text-4xl opacity-50">👤</span>
              <span className="text-[10px] font-mono uppercase tracking-wider">
                Choisir classe
              </span>
            </button>
          ) : null}
        </div>

        {/* Colonne 4 : slots de droite (amulette, anneaux, ceinture, bottes) */}
        <div className="flex flex-col gap-1.5">
          {CARD_RIGHT_SLOTS.map((slotId) => (
            <CardItemSlot key={slotId} slotId={slotId} itemId={stuff.slots[slotId]} criterionContext={criterionContext} />
          ))}
        </div>

        {/* Colonne 5 : dofus verticaux */}
        <div className="flex flex-col gap-1.5 ml-3">
          {CARD_DOFUS_SLOTS.map((slotId) => (
            <CardItemSlot key={slotId} slotId={slotId} itemId={stuff.slots[slotId]} criterionContext={criterionContext} />
          ))}
        </div>
      </div>

      {/* Caractéristiques — 3 modes : full / compact / hidden */}
      {caracsMode === 'full' && (
        <div className="mt-4 pt-3 border-t border-arcane-500/20">
          <div className="text-[10px] font-mono uppercase tracking-[0.3em] text-white/40 text-center mb-2">
            Caractéristiques
          </div>
          <div className="grid grid-cols-5 gap-x-2 gap-y-2 place-items-center">
            <CaracCell charId={C.intel}   value={intel}   colorClass="text-[#e07a4a]" />
            <CaracCell charId={C.force}   value={force}   colorClass="text-[#c48a3c]" />
            <CaracCell charId={C.agilite} value={agi}     colorClass="text-[#7ecf9c]" />
            <CaracCell charId={C.chance}  value={chance}  colorClass="text-[#4fa8d8]" />
            <CaracCell charId={C.sagesse} value={sagesse} colorClass="text-[#b88ce8]" />

            <DmgCell charId={C.dmgFeu}    value={effectiveElementDmg(itemsBonus, C.dmgFeu)}    colorClass="text-[#e07a4a]" />
            <DmgCell charId={C.dmgTerre}  value={effectiveElementDmg(itemsBonus, C.dmgTerre)}  colorClass="text-[#c48a3c]" />
            <DmgCell charId={C.dmgAir}    value={effectiveElementDmg(itemsBonus, C.dmgAir)}    colorClass="text-[#7ecf9c]" />
            <DmgCell charId={C.dmgEau}    value={effectiveElementDmg(itemsBonus, C.dmgEau)}    colorClass="text-[#4fa8d8]" />
            <DmgCell charId={C.dmgNeutre} value={effectiveElementDmg(itemsBonus, C.dmgNeutre)} colorClass="text-white/70" />
          </div>
        </div>
      )}
      </div>
    </>
  )

  const commonCls = `panel-parchment p-5 group relative block w-full text-left transition-all overflow-hidden ${
    noRounded ? '!rounded-sm' : ''
  } ${selectedCls}`

  const breedPicker = breedPickerOpen ? (
    <BreedPickerModal
      initial={stuff.renderBreedId != null ? { breedId: stuff.renderBreedId } : undefined}
      onCancel={() => setBreedPickerOpen(false)}
      onConfirm={({ breedId }) => {
        updateStuff(stuff.id, { renderBreedId: breedId })
        setBreedPickerOpen(false)
      }}
    />
  ) : null

  if (onClick) {
    return (
      <>
        <button
          type="button"
          onClick={onClick}
          onDoubleClick={onDoubleClick}
          className={commonCls}
        >
          {inner}
        </button>
        {breedPicker}
      </>
    )
  }

  return (
    <>
      <Link to={`/stuffs/${stuff.id}`} className={commonCls} onDoubleClick={onDoubleClick}>
        {inner}
      </Link>
      {breedPicker}
    </>
  )
}

/* ---------- Sub-composants ---------- */

function CardItemSlot({
  slotId,
  itemId,
  criterionContext,
}: {
  slotId: StuffSlotId
  itemId: number | undefined
  criterionContext: CriterionContext
}) {
  const item = useLiveQuery(
    () => (itemId != null ? db.items.get(itemId) : undefined),
    [itemId],
  )
  const equipped = itemId != null
  const criterion = (item?.raw as { criterions?: string } | undefined)?.criterions
  const failed = equipped && evaluateCriterion(criterion, criterionContext) === 'failed'

  const cls = failed
    ? 'border-2 border-blood-500 bg-blood-900/20 ring-1 ring-blood-500/40 shadow-[0_0_12px_rgba(200,30,60,0.35)]'
    : equipped
      ? 'border border-gold-700/50 bg-ink-800/70'
      : 'border border-dashed border-arcane-500/20 bg-ink-900/40'

  return (
    <div
      className={`h-[42px] w-[42px] rounded-sm flex items-center justify-center overflow-hidden p-0.5 ${cls}`}
      title={failed ? 'Critère d\u2019équipement non respecté' : undefined}
    >
      {item?.img ? (
        <img src={item.img} alt="" className="w-full h-full object-contain" />
      ) : (
        <span
          aria-hidden
          className={`${isDofusSlot(slotId) ? 'w-5/6 h-5/6' : 'w-3/4 h-3/4'} bg-ink-900/80`}
          style={{
            WebkitMaskImage: `url(${getSlotPlaceholderIcon(slotId)})`,
            maskImage: `url(${getSlotPlaceholderIcon(slotId)})`,
            WebkitMaskSize: 'contain',
            maskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            maskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskPosition: 'center',
          }}
        />
      )}
    </div>
  )
}

function CaracCell({
  charId,
  value,
  colorClass,
}: {
  charId: number
  value: number
  colorClass: string
}) {
  const icon = getCharacteristicIcon(charId)
  return (
    <div className="flex flex-col items-center gap-0.5">
      {icon && <img src={icon} alt="" className="h-7 w-7 object-contain" />}
      <span
        className={`font-display font-black tabular-nums text-sm ${value > 0 ? colorClass : 'text-white/30'}`}
      >
        {value || '—'}
      </span>
    </div>
  )
}

function DmgCell({
  charId,
  value,
  colorClass,
}: {
  charId: number
  value: number
  colorClass: string
}) {
  const icon = getCharacteristicIcon(charId)
  return (
    <div className="flex items-center gap-1.5 justify-center rounded-sm bg-ink-900/40 border border-arcane-500/15 px-1.5 py-1">
      {icon && <img src={icon} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />}
      <span className={`font-mono font-semibold tabular-nums text-[11px] ${value > 0 ? colorClass : 'text-white/30'}`}>
        {value > 0 ? `+${value}` : value < 0 ? value : '—'}
      </span>
    </div>
  )
}
