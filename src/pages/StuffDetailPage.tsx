import { useMemo, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Stuff } from '@/db/schema'
import {
  DOFUS_SLOT_IDS,
  isDofusSlot,
  isRingSlot,
  otherRingSlot,
  SLOTS,
  SLOT_POSITION,
  type StuffSlotId,
} from '@/features/stuffs/slots'
import { useSlotLabels } from '@/features/stuffs/slotLabels'
import { duplicateStuff, equipItem, equipWholeSet, parchoAll, parchoReset, renameStuff, resetStuff, setAlteration, setBaseStat, setParchoStat, updateStuff } from '@/features/stuffs/stuffActions'
import { ItemPickerModal } from '@/components/stuffs/ItemPickerModal'
import { ItemHoverCard } from '@/components/items/ItemTooltip'
import { Tooltip } from '@/components/ui/Tooltip'
import { HeroHp, HeroMedallion } from '@/components/stuffs/StatMedallion'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { getSlotPlaceholderIcon } from '@/assets/icons/inventorySlots'
import {
  BASE_INVOCATIONS,
  basePaAtLevel,
  BASE_PM,
  BASE_PO,
  CHAR_ID_OF,
  PA_MAX,
  PM_MAX,
  PO_MAX,
  RES_PERCENT_MAX,
  effectiveElementDmg,
  PARCHO_MAX,
  costForStat,
  itemBonusFor,
  pointsAvailableAtLevel,
  agilitySecondaryBonus,
  chanceProspectionBonus,
  elementalInitiativeBonus,
  statTotal,
  strengthPodsBonus,
  totalHp,
  totalPointsSpent,
  wisdomSecondaryBonus,
  type CharaKey,
  type StuffItemsBonus,
} from '@/features/stuffs/stats'
import { useCharIsPercent, useStuffBonuses, type ActiveSetBonus } from '@/features/stuffs/aggregate'
import { useEffectiveStuffLevel } from '@/features/stuffs/level'
import { evaluateCriterion } from '@/features/criterions/evaluate'
import { buildStuffCriterionContext } from '@/features/stuffs/criterionContext'
import { useCharacterSettings } from '@/features/character/settings'
import { useStuffRenderUrl } from '@/features/stuffs/lookRenderer'
import { BreedPickerModal } from '@/components/routes/BreedPickerModal'
import { AutoGenPanel } from '@/components/stuffs/AutoGenPanel'
import { SlotAlternativesPopover } from '@/components/stuffs/SlotAlternativesPopover'
import type { SlotAlternative, SlotScores, SolutionSlots } from '@/features/stuffs/optimize'

// IDs DofusDB des caractéristiques utilisées dans le panneau stuff.
// Source : src/assets/icons/characteristics.ts (CHARACTERISTIC_ICONS).
const CHAR = {
  pv: 0,
  pa: 1,
  force: 10,      // terre
  vita: 11,
  sagesse: 12,
  chance: 13,     // eau
  agilite: 14,    // air
  intel: 15,      // feu
  dommages: 16,
  critique: 18,
  portee: 19,
  pm: 23,
  puissance: 25,
  invocations: 26,
  esquivePA: 27,
  esquivePM: 28,
  resTerre: 33,
  resFeu: 34,
  resEau: 35,
  resAir: 36,
  resNeutre: 37,
  pods: 40,
  initiative: 44,
  prospection: 48,
  soin: 49,
  piegePercent: 69,
  piegeFlat: 70,
  tacle: 79,
  fuite: 78,
  retraitPA: 82,
  retraitPM: 83,
  dmgTerre: 88,
  dmgFeu: 89,
  dmgEau: 90,
  dmgAir: 91,
  dmgNeutre: 92,
  // Dommages / résistances par type d'attaque (second tableau)
  dmgCrit: 86,
  dmgMelee: 125,
  dmgDistance: 120,
  dmgSort: 123,
  dmgPush: 84,
  dmgArme: 122,
  resCrit: 87,
  resMelee: 124,
  resDistance: 121,
  resSort: 141,
  resPush: 85,
  resArme: 142,
} as const

// Disposition des slots autour du personnage, façon Dofus in-game.
// - Gauche (haut→bas) : chapeau, cape, (gap), arme, bouclier, familier
// - Droite (haut→bas) : amulette, anneau×2, ceinture, bottes
// - Bas : 6 dofus
// Les slots "consommable" et "compagnon" du jeu ne sont pas modélisés
// — ils ne servent pas pour le theorycraft de stuff.
const LEFT_COLUMN_TOP: StuffSlotId[]    = ['hat', 'cape']
const LEFT_COLUMN_BOTTOM: StuffSlotId[] = ['weapon', 'shield', 'pet']
const RIGHT_COLUMN: StuffSlotId[]       = ['amulet', 'ring1', 'ring2', 'belt', 'boots']
const DOFUS_ROW: StuffSlotId[]          = ['dofus1', 'dofus2', 'dofus3', 'dofus4', 'dofus5', 'dofus6']

export function StuffDetailPage() {
  // ⚠ Tous les hooks doivent être appelés inconditionnellement, avant tout early
  // return. On "résout" le stuff après, et on fallback sur des valeurs neutres.
  const { id } = useParams()
  const navigate = useNavigate()
  const stuff = useLiveQuery(
    () => (id ? db.stuffs.get(id) : undefined),
    [id],
  )
  const [pickerSlotId, setPickerSlotId] = useState<StuffSlotId | null>(null)
  // Mode auto-gen : layout réagencé (panel à droite à la place des stats),
  // grille de slots devient "vivante" (proposition + lock).
  const [autoGenMode, setAutoGenMode] = useState(false)
  const [proposedSlots, setProposedSlots] = useState<SolutionSlots | null>(null)
  const [proposedScores, setProposedScores] = useState<SlotScores | null>(null)
  const [lockedSlots, setLockedSlots] = useState<Set<StuffSlotId>>(new Set())
  // Popover des alternatives : slot ouvert + rect du déclencheur (cellule).
  const [altsPopover, setAltsPopover] = useState<{
    slotId: StuffSlotId
    rect: DOMRect
  } | null>(null)
  // Quand l'utilisateur swap manuellement vers une alternative, on patch
  // proposedSlots et proposedScores en place (la nouvelle entrée garde le
  // même `alternatives[]` pour pouvoir re-swap).
  const swapToAlternative = (slotId: StuffSlotId, alt: SlotAlternative) => {
    setProposedSlots((prev) => {
      if (!prev) return prev
      return { ...prev, [slotId]: alt.itemId }
    })
    setProposedScores((prev) => {
      if (!prev) return prev
      const cur = prev[slotId]
      const alternatives = cur?.alternatives ?? [alt]
      return {
        ...prev,
        [slotId]: { itemId: alt.itemId, score: alt.score, alternatives },
      }
    })
  }
  const toggleSlotLock = (slotId: StuffSlotId) => {
    setLockedSlots((s) => {
      const next = new Set(s)
      if (next.has(slotId)) next.delete(slotId)
      else next.add(slotId)
      return next
    })
  }
  // Si le picker concerne un anneau, on a besoin de connaître l'ITEM de
  // l'autre slot d'anneau pour savoir s'il est en panoplie (la règle
  // d'unicité des anneaux ne s'applique qu'aux anneaux de set).
  const otherRingItemId = useMemo(() => {
    if (!pickerSlotId || !isRingSlot(pickerSlotId) || !stuff) return undefined
    const other = otherRingSlot(pickerSlotId)
    return other ? stuff.slots[other] : undefined
  }, [pickerSlotId, stuff])
  const otherRingItem = useLiveQuery(
    () => (otherRingItemId != null ? db.items.get(otherRingItemId) : undefined),
    [otherRingItemId],
  )

  // IDs à masquer dans le picker (règles d'unicité par type de slot).
  //   - Slots Dofus : on masque tout Dofus/Trophée déjà équipé ailleurs.
  //   - Slots Anneaux : on masque l'anneau de l'autre slot SEULEMENT s'il
  //     appartient à une panoplie (itemSetId > 0). Un anneau hors set peut
  //     être équipé deux fois.
  //   - Autres slots : `undefined` → pas d'exclusion supplémentaire.
  const excludedPickerItemIds = useMemo(() => {
    if (!pickerSlotId || !stuff) return undefined
    if (isDofusSlot(pickerSlotId)) {
      const ids = new Set<number>()
      for (const other of DOFUS_SLOT_IDS) {
        if (other === pickerSlotId) continue
        const id = stuff.slots[other]
        if (typeof id === 'number') ids.add(id)
      }
      return ids
    }
    if (isRingSlot(pickerSlotId)) {
      const setId = otherRingItem?.itemSetId
      if (otherRingItem && typeof setId === 'number' && setId > 0) {
        return new Set<number>([otherRingItem.id])
      }
      return undefined
    }
    return undefined
  }, [pickerSlotId, stuff, otherRingItem])
  // Mode auto-gen : on calcule les bonus sur un stuff "preview" qui reflète
  // les `proposedSlots` du solveur (et garde les slots verrouillés à leur
  // valeur originale). Ainsi le panneau de stats à droite (rés/dmg/forge/
  // panoplies) montre bien le résultat du build proposé, pas du build sauvé.
  const previewStuff = useMemo<Stuff | undefined>(() => {
    if (!stuff) return undefined
    if (!autoGenMode || !proposedSlots) return stuff
    const nextSlots = { ...stuff.slots }
    for (const slotId of Object.keys(stuff.slots) as StuffSlotId[]) {
      if (lockedSlots.has(slotId)) continue
      const proposed = proposedSlots[slotId]
      if (proposed !== undefined) nextSlots[slotId] = proposed
    }
    // Aussi : prendre les slots qui sont undefined sur le stuff actuel mais
    // que le solveur a proposés (sinon le bonus de la pièce neuve serait perdu).
    for (const [slotId, itemId] of Object.entries(proposedSlots) as [StuffSlotId, number | null | undefined][]) {
      if (lockedSlots.has(slotId)) continue
      if (itemId == null) continue
      if (nextSlots[slotId] === undefined) nextSlots[slotId] = itemId
    }
    return { ...stuff, slots: nextSlots }
  }, [stuff, autoGenMode, proposedSlots, lockedSlots])
  const bonuses = useStuffBonuses(previewStuff ?? undefined)
  const isPercent = useCharIsPercent()
  const pctSuffix = (charId: number) => (isPercent[charId] ? '%' : '')
  const characteristics = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const charNamesById = useMemo(
    () => new Map((characteristics ?? []).map((c) => [c.id, c.name ?? `#${c.id}`])),
    [characteristics],
  )
  // ⚠ Hook AVANT les early returns pour respecter les rules-of-hooks React.
  // `useEffectiveStuffLevel` accepte un stuff undefined (renvoie 0).
  const derivedLevel = useEffectiveStuffLevel(stuff ?? undefined)
  // Profil joueur — appelé inconditionnellement (hook), consommé plus bas.
  const characterSettings = useCharacterSettings()

  if (stuff === undefined) return <p className="text-white/80">Chargement…</p>
  if (!stuff) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Stuff introuvable.</p>
        <Link to="/stuffs" className="btn-ghost mt-4 inline-flex">Retour aux stuffs</Link>
      </div>
    )
  }

  const itemsBonus: StuffItemsBonus = bonuses.byCharId

  const pickerSlot = pickerSlotId ? SLOTS.find((s) => s.id === pickerSlotId) ?? null : null

  // Totaux affichés sur les badges centraux.
  // HP = baseline (50 + 5 × lvl) + vitalité investie + parcho + items.
  // PA = 6 baseline + bonus items (charId 1).
  // PM = 3 baseline + bonus items (charId 23).
  // Portée = bonus items (charId 19).
  // Distinction :
  //   - `derivedLevel` (= niveau du stuff) = max(item.level) — affichage/identité
  //   - `effectiveLevel` (= niveau du perso) = `stuff.targetLevel` manuel,
  //      utilisé pour HP / PA / budget de stats / criterions PL
  // Ils peuvent diverger : un perso lvl 200 peut tester un stuff lvl 100.
  const effectiveLevel = stuff.targetLevel && stuff.targetLevel > 0 ? stuff.targetLevel : 200
  const vitalityTotal = statTotal(stuff.base, stuff.parcho, itemsBonus, 'vitality')
  const hpTotal = totalHp(effectiveLevel, vitalityTotal)
  // Altération de forgemagie : +1 PA / +1 PM / +1 PO quand activée.
  // Active par défaut (undefined → true) — comportement "stuff forgé au max".
  const alterationOn = stuff.alterationEnabled !== false
  const altBonus = alterationOn ? 1 : 0

  const paTotal = basePaAtLevel(effectiveLevel) + itemBonusFor(itemsBonus, CHAR.pa) + altBonus
  const pmTotal = BASE_PM + itemBonusFor(itemsBonus, CHAR.pm) + altBonus
  const rangeTotal = BASE_PO + itemBonusFor(itemsBonus, CHAR.portee) + altBonus
  const invocTotal = BASE_INVOCATIONS + itemBonusFor(itemsBonus, CHAR.invocations)

  // Contexte pour l'évaluation des critères d'équipement des items — même
  // builder partagé avec `StuffCard` (page /stuffs) pour garantir des
  // résultats cohérents entre la liste et le détail. En mode auto-gen on
  // override les slots avec `previewStuff.slots` (= proposedSlots) pour que
  // les badges "criterion failed" reflètent le build en cours d'aperçu.
  const criterionContext = buildStuffCriterionContext(
    stuff,
    bonuses,
    previewStuff?.slots,
    characterSettings,
  )

  // Stats élémentaires totales (base + parcho + items) — utilisées pour
  // les stats secondaires dérivées (init, pods, tacle, fuite, prospec).
  const strengthTotal = statTotal(stuff.base, stuff.parcho, itemsBonus, 'strength')
  const chanceTotal   = statTotal(stuff.base, stuff.parcho, itemsBonus, 'chance')
  const agilityTotal  = statTotal(stuff.base, stuff.parcho, itemsBonus, 'agility')
  const intelTotal    = statTotal(stuff.base, stuff.parcho, itemsBonus, 'intelligence')
  const wisdomTotal   = statTotal(stuff.base, stuff.parcho, itemsBonus, 'wisdom')

  // Bonus dérivés (formules Dofus).
  const wisBonus     = wisdomSecondaryBonus(wisdomTotal)         // +1 esq/retrait PA/PM / 10 sagesse
  const agiBonus     = agilitySecondaryBonus(agilityTotal)       // +1 tacle/fuite / 10 agi
  const podsBonus    = strengthPodsBonus(strengthTotal)          // +1 pod / force
  const prospecBonus = chanceProspectionBonus(chanceTotal)       // +1 prospec / 10 chance
  const initBonus    = elementalInitiativeBonus(
    strengthTotal, chanceTotal, agilityTotal, intelTotal,
  )                                                              // +1 init / stat élémentaire

  // Panneaux stats de la colonne droite (résistances + forgemagie + panoplies).
  // Extraits dans une variable car ils peuvent vivre à 2 endroits :
  //   - Mode normal : dans la colonne droite
  //   - Mode auto-gen : appendés à la colonne gauche (la droite est prise par
  //     `<AutoGenPanel>`)
  const rightStatsPanels = (
    <>
      <StatPanel title="Résistances et dommages">
        <div className="grid grid-cols-[auto_repeat(5,1fr)] gap-y-2 gap-x-1 text-xs font-mono items-center">
          <div />
          <ThIcon charId={CHAR.resNeutre} />
          <ThIcon charId={CHAR.resTerre} />
          <ThIcon charId={CHAR.resFeu} />
          <ThIcon charId={CHAR.resEau} />
          <ThIcon charId={CHAR.resAir} />
          <RowLabel>Do.</RowLabel>
          <BonusCell value={effectiveElementDmg(itemsBonus, CHAR.dmgNeutre)} label="Dommages Neutre (flat)" />
          <BonusCell value={effectiveElementDmg(itemsBonus, CHAR.dmgTerre)}  label="Dommages Terre (flat)" />
          <BonusCell value={effectiveElementDmg(itemsBonus, CHAR.dmgFeu)}    label="Dommages Feu (flat)" />
          <BonusCell value={effectiveElementDmg(itemsBonus, CHAR.dmgEau)}    label="Dommages Eau (flat)" />
          <BonusCell value={effectiveElementDmg(itemsBonus, CHAR.dmgAir)}    label="Dommages Air (flat)" />
          <RowLabel>Rés.</RowLabel>
          <BonusCell value={itemBonusFor(itemsBonus, 58)} label="Résistance Neutre (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, 54)} label="Résistance Terre (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, 55)} label="Résistance Feu (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, 56)} label="Résistance Eau (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, 57)} label="Résistance Air (flat)" />
          <RowLabel>Rés. %</RowLabel>
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resNeutre)} suffix={pctSuffix(CHAR.resNeutre)} cap={RES_PERCENT_MAX} label="Résistance Neutre %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resTerre)}  suffix={pctSuffix(CHAR.resTerre)}  cap={RES_PERCENT_MAX} label="Résistance Terre %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resFeu)}    suffix={pctSuffix(CHAR.resFeu)}    cap={RES_PERCENT_MAX} label="Résistance Feu %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resEau)}    suffix={pctSuffix(CHAR.resEau)}    cap={RES_PERCENT_MAX} label="Résistance Eau %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resAir)}    suffix={pctSuffix(CHAR.resAir)}    cap={RES_PERCENT_MAX} label="Résistance Air %" />
        </div>
        <div className="mt-4 pt-4 border-t border-arcane-500/20 grid grid-cols-[auto_repeat(6,1fr)] gap-y-2 gap-x-1 text-xs font-mono items-center">
          <div />
          <ThIcon charId={CHAR.dmgCrit} />
          <ThIcon charId={CHAR.dmgMelee} />
          <ThIcon charId={CHAR.dmgDistance} />
          <ThIcon charId={CHAR.dmgSort} />
          <ThIcon charId={CHAR.dmgPush} />
          <ThIcon charId={CHAR.dmgArme} />
          <RowLabel>Do.</RowLabel>
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.dmgCrit)}     suffix={pctSuffix(CHAR.dmgCrit)}     label="Dommages Critiques (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.dmgMelee)}    suffix={pctSuffix(CHAR.dmgMelee)}    label="Dommages Mêlée %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.dmgDistance)} suffix={pctSuffix(CHAR.dmgDistance)} label="Dommages Distance %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.dmgSort)}     suffix={pctSuffix(CHAR.dmgSort)}     label="Dommages Sorts %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.dmgPush)}     suffix={pctSuffix(CHAR.dmgPush)}     label="Dommages Poussée (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.dmgArme)}     suffix={pctSuffix(CHAR.dmgArme)}     label="Dommages Armes %" />
          <RowLabel>Rés.</RowLabel>
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resCrit)}     suffix={pctSuffix(CHAR.resCrit)}     label="Réduction dégâts Critiques reçus (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resMelee)}    suffix={pctSuffix(CHAR.resMelee)}    label="Réduction dégâts Mêlée reçus %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resDistance)} suffix={pctSuffix(CHAR.resDistance)} label="Réduction dégâts Distance reçus %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resSort)}     suffix={pctSuffix(CHAR.resSort)}     label="Réduction dégâts Sorts reçus %" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resPush)}     suffix={pctSuffix(CHAR.resPush)}     label="Réduction dégâts Poussée reçus (flat)" />
          <BonusCell value={itemBonusFor(itemsBonus, CHAR.resArme)}     suffix={pctSuffix(CHAR.resArme)}     label="Réduction dégâts Armes reçus %" />
        </div>
      </StatPanel>

      <StatPanel title="Forgemagie">
        <label className="flex items-start gap-3 cursor-pointer select-none group">
          <input
            type="checkbox"
            checked={alterationOn}
            onChange={(e) => setAlteration(stuff.id, e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-gold-500 cursor-pointer"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-sm text-white font-semibold group-hover:text-gold-200 transition-colors">
                Altération
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-moss-300">
                <CharIcon id={CHAR.pa} className="h-3.5 w-3.5" />
                <span>+1 PA</span>
                <span className="text-white/30 mx-0.5">·</span>
                <CharIcon id={CHAR.pm} className="h-3.5 w-3.5" />
                <span>+1 PM</span>
                <span className="text-white/30 mx-0.5">·</span>
                <CharIcon id={CHAR.portee} className="h-3.5 w-3.5" />
                <span>+1 PO</span>
              </span>
            </div>
            <p className="mt-1 text-[11px] text-white/50 leading-snug">
              Bonus de forgemagie exotique appliqué sur le stuff complet.
              Décoche si tu testes sans.
            </p>
          </div>
        </label>
        <p className="mt-3 pt-3 border-t border-arcane-500/20 text-[10px] font-mono text-white/30 uppercase tracking-wider">
          Runes individuelles à venir
        </p>
      </StatPanel>

      <StatPanel title="Bonus de panoplie">
        {bonuses.activeSets.length === 0 ? (
          <p className="text-xs text-gold-300/50 font-mono">
            Aucune panoplie active (minimum 2 items d'un même set).
          </p>
        ) : (
          <div className="space-y-3">
            {bonuses.activeSets.map((set) => (
              <SetBonusBlock
                key={set.setId}
                set={set}
                charNamesById={charNamesById}
                isPercentByCharId={isPercent}
                stuffId={stuff.id}
              />
            ))}
          </div>
        )}
      </StatPanel>
    </>
  )

  return (
    <div className="space-y-4">
      <Link to="/stuffs" className="text-sm text-gold-300 hover:text-white">
        ← Retour aux stuffs
      </Link>

      {/* Header : nom + niveau + bouton copier */}
      <header className="panel-parchment p-5 flex items-center gap-5 flex-wrap">
        <input
          value={stuff.name}
          onChange={(e) => renameStuff(stuff.id, e.target.value)}
          className="flex-1 min-w-[280px] bg-transparent heading-dofus text-3xl text-gold-100 outline-none border-b border-transparent hover:border-gold-800/60 focus:border-gold-500 transition-colors"
        />
        <div
          className="flex items-center gap-1 text-sm text-gold-300"
          title="Max(item.level) parmi les items équipés"
        >
          <span className="uppercase tracking-wider text-[10px] text-white/50">Niv. stuff</span>
          <span className="tabular-nums text-lg font-display text-gold-200">
            {derivedLevel > 0 ? derivedLevel : '—'}
          </span>
        </div>
        <label className="flex items-center gap-2 text-sm text-gold-300" title="Niveau du perso pour qui le stuff est conçu — sert au budget de stats, HP, PA, criterions">
          <span className="uppercase tracking-wider text-[10px] text-white/50">Niv. perso</span>
          <input
            type="text"
            inputMode="numeric"
            value={stuff.targetLevel ?? ''}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^\d]/g, '')
              if (raw === '') {
                updateStuff(stuff.id, { targetLevel: undefined })
                return
              }
              const n = Math.min(200, Math.max(1, Number(raw)))
              updateStuff(stuff.id, { targetLevel: n })
            }}
            placeholder="200"
            className="w-16 bg-ink-900/60 border border-gold-800/60 rounded-sm px-2 py-1 text-center tabular-nums text-gold-50 placeholder:text-white/20 focus:outline-none focus:border-gold-500"
          />
        </label>
        <button
          className={`btn-ghost text-sm transition-colors ${
            autoGenMode
              ? '!border-arcane-400 !text-arcane-100 bg-arcane-500/15'
              : 'hover:!border-arcane-400 hover:!text-arcane-100'
          }`}
          onClick={() => {
            if (autoGenMode) {
              // Sortie du mode : on nettoie tout l'état éphémère.
              setAutoGenMode(false)
              setProposedSlots(null)
              setProposedScores(null)
              setLockedSlots(new Set())
              setAltsPopover(null)
            } else {
              setAutoGenMode(true)
            }
          }}
          title={autoGenMode ? 'Sortir du mode auto-gen' : 'Activer le mode auto-gen'}
        >
          ✨ Mode auto-gen{autoGenMode ? ' (actif)' : ''}
        </button>
        <button
          className="btn-ghost text-sm"
          onClick={async () => {
            const newId = await duplicateStuff(stuff.id)
            if (newId) navigate(`/stuffs/${newId}`)
          }}
        >
          ⧉ Copier
        </button>
        <button
          className="btn-ghost text-sm hover:!border-blood-400 hover:!text-blood-300"
          onClick={() => {
            if (
              confirm(
                `Remettre à zéro « ${stuff.name} » ?\n\nCeci vide tous les slots, les points de base et les parchos. Le nom, le niveau cible et l'altération sont conservés.`,
              )
            ) {
              resetStuff(stuff.id)
            }
          }}
        >
          ✕ Nettoyer
        </button>
      </header>

      {/* Layout 3 colonnes façon DofusDB. Colonnes latérales élargies pour
          laisser respirer labels + valeurs ; le centre reste flexible et les
          6 dofus passent en overflow scroll si l'écran est trop étroit. */}
      <div className="grid gap-6 xl:grid-cols-[minmax(360px,420px)_1fr_minmax(360px,420px)]">
        {/* ==================== COLONNE GAUCHE : stats ==================== */}
        <aside className="space-y-5">
          <StatPanel title="Caractéristiques primaires">
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
              <StatLine charId={CHAR.pa}          label="PA"          value={paTotal} />
              <StatLine charId={CHAR.pm}          label="PM"          value={pmTotal} />
              <StatLine charId={CHAR.initiative}  label="Initiative"  value={itemBonusFor(itemsBonus, CHAR.initiative) + initBonus} />
              <StatLine charId={CHAR.prospection} label="Prospection" value={itemBonusFor(itemsBonus, CHAR.prospection) + prospecBonus} />
              <StatLine charId={CHAR.critique}    label="CC"          value={itemBonusFor(itemsBonus, CHAR.critique)} suffix={pctSuffix(CHAR.critique)} />
              <StatLine charId={CHAR.puissance}   label="Puissance"   value={itemBonusFor(itemsBonus, CHAR.puissance)} />
              <StatLine charId={CHAR.invocations} label="Invocations" value={invocTotal} />
            </div>
          </StatPanel>

          <StatPanel title="Caractéristiques de base + parchotage">
            {/* Actions rapides sur la colonne Parcho */}
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-white/40 mr-auto">
                Parcho
              </span>
              <button
                type="button"
                onClick={() => parchoAll(stuff.id)}
                className="text-[10px] font-mono uppercase tracking-wider text-arcane-300 hover:text-white px-2 py-1 rounded-sm border border-arcane-500/50 hover:border-arcane-300 transition-colors"
                title="Met 100 parcho sur toutes les stats"
              >
                ✦ Parcho all
              </button>
              <button
                type="button"
                onClick={() => parchoReset(stuff.id)}
                className="text-[10px] font-mono uppercase tracking-wider text-white/40 hover:text-blood-300 px-2 py-1 rounded-sm border border-arcane-500/30 hover:border-blood-500/60 transition-colors"
                title="Remet tous les parchos à zéro"
              >
                Reset
              </button>
            </div>
            <div className="grid grid-cols-[auto_1fr_1fr_1fr_auto] gap-y-2 gap-x-2 text-xs font-mono items-center">
              <div />
              <div className="text-center text-[10px] uppercase tracking-wider text-white/50">Base</div>
              <div className="text-center text-[10px] uppercase tracking-wider text-white/50">Parch.</div>
              <div className="text-center text-[10px] uppercase tracking-wider text-white/50">Stuff</div>
              <div className="text-right text-[10px] uppercase tracking-wider text-white/50 pr-1">Total</div>
              <StatRow stuffId={stuff.id} stuff={stuff} itemsBonus={itemsBonus} key_="vitality"     charId={CHAR.vita}     label="Vita" />
              <StatRow stuffId={stuff.id} stuff={stuff} itemsBonus={itemsBonus} key_="strength"     charId={CHAR.force}    label="Force" />
              <StatRow stuffId={stuff.id} stuff={stuff} itemsBonus={itemsBonus} key_="chance"       charId={CHAR.chance}   label="Chance" />
              <StatRow stuffId={stuff.id} stuff={stuff} itemsBonus={itemsBonus} key_="agility"      charId={CHAR.agilite}  label="Agilité" />
              <StatRow stuffId={stuff.id} stuff={stuff} itemsBonus={itemsBonus} key_="intelligence" charId={CHAR.intel}    label="Intel." />
              <StatRow stuffId={stuff.id} stuff={stuff} itemsBonus={itemsBonus} key_="wisdom"       charId={CHAR.sagesse}  label="Sagesse" />
            </div>
            <BudgetFooter base={stuff.base} targetLevel={stuff.targetLevel} />
          </StatPanel>

          <StatPanel title="Caractéristiques secondaires">
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
              <StatLine charId={CHAR.esquivePA}  label="Esquive PA" value={itemBonusFor(itemsBonus, CHAR.esquivePA) + wisBonus} />
              <StatLine charId={CHAR.esquivePM}  label="Esquive PM" value={itemBonusFor(itemsBonus, CHAR.esquivePM) + wisBonus} />
              <StatLine charId={CHAR.retraitPA}  label="Retrait PA" value={itemBonusFor(itemsBonus, CHAR.retraitPA) + wisBonus} />
              <StatLine charId={CHAR.retraitPM}  label="Retrait PM" value={itemBonusFor(itemsBonus, CHAR.retraitPM) + wisBonus} />
              <StatLine charId={CHAR.tacle}      label="Tacle"      value={itemBonusFor(itemsBonus, CHAR.tacle) + agiBonus} />
              <StatLine charId={CHAR.fuite}      label="Fuite"      value={itemBonusFor(itemsBonus, CHAR.fuite) + agiBonus} />
              <StatLine charId={CHAR.pods}         label="Pods"       value={itemBonusFor(itemsBonus, CHAR.pods) + podsBonus} />
              <StatLine charId={CHAR.soin}         label="Soins"      value={itemBonusFor(itemsBonus, CHAR.soin)} />
              <StatLine charId={CHAR.piegeFlat}    label="Do. Pièges" value={itemBonusFor(itemsBonus, CHAR.piegeFlat)} />
              <StatLine charId={CHAR.piegePercent} label="Pui. Pièges" value={itemBonusFor(itemsBonus, CHAR.piegePercent)} suffix={pctSuffix(CHAR.piegePercent)} />
            </div>
          </StatPanel>

          {/* En mode auto-gen, la colonne droite est prise par AutoGenPanel
           *  → on déplace résistances/forgemagie/panoplies à la fin de la
           *  colonne gauche pour ne pas perdre la lecture des stats. */}
          {autoGenMode && rightStatsPanels}
        </aside>

        {/* ==================== COLONNE CENTRE : perso + slots ====================
            `self-start` empêche la grille d'étirer la section sur toute la
            hauteur de la ligne (sinon en mode auto-gen, le bloc dofus se
            retrouve loin en bas). On veut que ça s'arrête après les dofus. */}
        <section className="panel-parchment p-6 self-start">
          <div className="grid grid-cols-[auto_1fr_auto] gap-6 items-stretch">
            {/* pile gauche : chapeau, cape (haut) — arme, bouclier, familier (bas) */}
            <div className="flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-3">
                {LEFT_COLUMN_TOP.map((id) => (
                  <SlotSquare
                    key={id}
                    stuff={stuff}
                    slotId={id}
                    onPick={() => setPickerSlotId(id)}
                    criterionContext={criterionContext}
                    autoGenMode={autoGenMode}
                    proposedItemId={proposedSlots ? (proposedSlots[id] ?? null) : undefined}
                    proposedScore={proposedScores?.[id]?.score}
                    hasAlternatives={(proposedScores?.[id]?.alternatives?.length ?? 0) > 0}
                    onShowAlternatives={(rect) => setAltsPopover({ slotId: id, rect })}
                    locked={lockedSlots.has(id)}
                    onToggleLock={() => toggleSlotLock(id)}
                  />
                ))}
              </div>
              <div className="flex flex-col gap-3">
                {LEFT_COLUMN_BOTTOM.map((id) => (
                  <SlotSquare
                    key={id}
                    stuff={stuff}
                    slotId={id}
                    onPick={() => setPickerSlotId(id)}
                    criterionContext={criterionContext}
                    autoGenMode={autoGenMode}
                    proposedItemId={proposedSlots ? (proposedSlots[id] ?? null) : undefined}
                    proposedScore={proposedScores?.[id]?.score}
                    hasAlternatives={(proposedScores?.[id]?.alternatives?.length ?? 0) > 0}
                    onShowAlternatives={(rect) => setAltsPopover({ slotId: id, rect })}
                    locked={lockedSlots.has(id)}
                    onToggleLock={() => toggleSlotLock(id)}
                  />
                ))}
              </div>
            </div>

            {/* centre : HP + médaillons en haut, avatar grand en dessous */}
            <div className="flex flex-col items-center gap-5 px-2 pt-2">
              <HeroHp value={hpTotal} />
              <div className="flex gap-4 items-center">
                <HeroMedallion value={paTotal}    cap={PA_MAX} charId={CHAR.pa}          label="PA" />
                <HeroMedallion value={pmTotal}    cap={PM_MAX} charId={CHAR.pm}          label="PM" />
                <HeroMedallion value={invocTotal}              charId={CHAR.invocations} label="Invo" />
                <HeroMedallion value={rangeTotal}              charId={CHAR.portee}      label="PO" />
              </div>
              <AvatarBlock stuff={stuff} />
            </div>

            {/* pile droite : amulette, anneaux, ceinture, bottes */}
            <div className="flex flex-col gap-3">
              {RIGHT_COLUMN.map((id) => (
                <SlotSquare
                  key={id}
                  stuff={stuff}
                  slotId={id}
                  onPick={() => setPickerSlotId(id)}
                  criterionContext={criterionContext}
                  autoGenMode={autoGenMode}
                  proposedItemId={proposedSlots ? (proposedSlots[id] ?? null) : undefined}
                  proposedScore={proposedScores?.[id]?.score}
                  hasAlternatives={(proposedScores?.[id]?.alternatives?.length ?? 0) > 0}
                  onShowAlternatives={(rect) => setAltsPopover({ slotId: id, rect })}
                  locked={lockedSlots.has(id)}
                  onToggleLock={() => toggleSlotLock(id)}
                />
              ))}
            </div>
          </div>

          {/* rangée dofus : les 6 slots sur une seule ligne, taille plus compacte
              que les slots d'équipement pour rester sur une ligne même avec les
              panneaux latéraux élargis */}
          <div className="mt-6 pt-5 border-t border-arcane-500/20">
            <div className="flex gap-3 justify-center flex-nowrap">
              {DOFUS_ROW.map((id) => (
                <SlotSquare
                  key={id}
                  stuff={stuff}
                  slotId={id}
                  onPick={() => setPickerSlotId(id)}
                  size="md"
                  criterionContext={criterionContext}
                  autoGenMode={autoGenMode}
                  proposedItemId={proposedSlots ? (proposedSlots[id] ?? null) : undefined}
                  proposedScore={proposedScores?.[id]?.score}
                  hasAlternatives={(proposedScores?.[id]?.alternatives?.length ?? 0) > 0}
                  onShowAlternatives={(rect) => setAltsPopover({ slotId: id, rect })}
                  locked={lockedSlots.has(id)}
                  onToggleLock={() => toggleSlotLock(id)}
                />
              ))}
            </div>
          </div>

        </section>

        {/* ==================== COLONNE DROITE ====================
            Mode normal : résistances + forgemagie + panoplies
            Mode auto-gen : panneau de configuration / contrôle de l'algo */}
        {autoGenMode ? (
          <AutoGenPanel
            stuff={stuff}
            lockedSlots={[...lockedSlots]}
            onProposedSlots={setProposedSlots}
            onProposedScores={setProposedScores}
            onApply={async () => {
              // On applique le `proposedSlots` du PARENT — il inclut les
              // éventuels swaps manuels via le popover des alternatives
              // (le panel n'a que la version brute du solveur).
              const slots = proposedSlots
              if (!slots) return
              for (const s of SLOTS) {
                const want = slots[s.id]
                const have = stuff.slots[s.id]
                if (want === have) continue
                await equipItem(stuff.id, s.id, want ?? null)
              }
              setAutoGenMode(false)
              setProposedSlots(null)
              setProposedScores(null)
              setLockedSlots(new Set())
              setAltsPopover(null)
            }}
            onExit={() => {
              setAutoGenMode(false)
              setProposedSlots(null)
              setProposedScores(null)
              setLockedSlots(new Set())
              setAltsPopover(null)
            }}
          />
        ) : (
          <aside className="space-y-5">{rightStatsPanels}</aside>
        )}
      </div>

      {/* Popover des alternatives — affiché par-dessus la grille en mode auto-gen
       *  quand l'utilisateur clique sur un slot ayant des alternatives. */}
      {altsPopover && proposedScores?.[altsPopover.slotId]?.alternatives && (
        <SlotAlternativesPopover
          slotId={altsPopover.slotId}
          alternatives={proposedScores[altsPopover.slotId]!.alternatives ?? []}
          currentItemId={proposedSlots?.[altsPopover.slotId] ?? null}
          anchorRect={altsPopover.rect}
          onSelect={(itemId) => {
            const alt = proposedScores[altsPopover.slotId]!.alternatives!.find(
              (a) => a.itemId === itemId,
            )
            if (alt) swapToAlternative(altsPopover.slotId, alt)
          }}
          onClose={() => setAltsPopover(null)}
        />
      )}

      <ItemPickerModal
        slot={pickerSlot}
        currentItemId={pickerSlotId ? stuff.slots[pickerSlotId] : undefined}
        targetLevel={stuff.targetLevel}
        criterionContext={criterionContext}
        // Règles d'unicité selon le type de slot :
        //   Dofus  → pas de duplication possible
        //   Anneau → pas de duplication SI l'anneau de l'autre slot est
        //            membre d'une panoplie (itemSetId > 0)
        //   Autres → aucune exclusion spécifique
        excludedItemIds={excludedPickerItemIds}
        onSelect={(itemId) => {
          if (pickerSlotId) equipItem(stuff.id, pickerSlotId, itemId)
        }}
        onClose={() => setPickerSlotId(null)}
      />
    </div>
  )
}

/* ---------- sous-composants ---------- */

/**
 * Avatar rendu via le renderer DofusDB. Default breedId = 1 (Feca) si le
 * stuff n'en a pas défini. Sous l'avatar : nom de classe + toggle sexe + picker.
 */
function AvatarBlock({ stuff }: { stuff: Stuff }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const effectiveBreedId = stuff.renderBreedId ?? 1
  const renderUrl = useStuffRenderUrl(stuff, 600, { fallbackBreedId: 1 })
  const breed = useLiveQuery(
    () => db.breeds.get(effectiveBreedId),
    [effectiveBreedId],
  )
  const sexe: 'm' | 'f' = stuff.renderSexe ?? 'f'

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="h-96 w-96 flex items-center justify-center">
        {renderUrl ? (
          <img
            src={renderUrl}
            alt={breed?.name ?? 'Avatar'}
            className="max-h-full max-w-full object-contain"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed border-arcane-500/30 text-white/40">
            <span className="text-4xl opacity-50">👤</span>
            <span className="text-[10px] font-mono uppercase tracking-wider">
              Avatar indisponible
            </span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 text-[11px] font-mono text-white/60">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="px-2 py-1 rounded-sm border border-arcane-500/40 hover:border-gold-500 hover:text-white transition-colors"
          title="Changer de classe"
        >
          {breed?.name ?? `Classe #${effectiveBreedId}`}
        </button>
        <button
          type="button"
          onClick={() =>
            updateStuff(stuff.id, { renderSexe: sexe === 'f' ? 'm' : 'f' })
          }
          className="px-2 py-1 rounded-sm border border-arcane-500/40 hover:border-gold-500 hover:text-white transition-colors"
          title="Basculer sexe"
        >
          {sexe === 'f' ? '♀' : '♂'}
        </button>
      </div>
      {pickerOpen && (
        <BreedPickerModal
          initial={{ breedId: effectiveBreedId }}
          onCancel={() => setPickerOpen(false)}
          onConfirm={({ breedId }) => {
            updateStuff(stuff.id, { renderBreedId: breedId })
            setPickerOpen(false)
          }}
        />
      )}
    </div>
  )
}

function StatPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="panel-parchment p-5">
      <h3 className="font-display uppercase tracking-wider text-sm text-gold-300 mb-4">
        {title}
      </h3>
      {children}
    </div>
  )
}

function CharIcon({ id, className = 'h-4 w-4' }: { id: number; className?: string }) {
  const src = getCharacteristicIcon(id)
  if (!src) return <span className="inline-block w-4 h-4 opacity-30">◇</span>
  return <img src={src} alt="" className={`${className} object-contain`} />
}

function StatLine({
  charId,
  label,
  value,
  bonus,
  suffix = '',
}: {
  charId: number
  label: string
  /** Valeur totale à afficher telle quelle (ex: PA/PM déjà calculés). */
  value?: string | number
  /** Bonus d'items cumulé — affiché "+N" si > 0, "—" si 0, "−N" si < 0. */
  bonus?: number
  /** Unité collée à la valeur (ex: "%"). Pas appliquée au dash "—". */
  suffix?: string
}) {
  let display: string | number = '—'
  let withSuffix = true
  if (value != null) {
    display = value
  } else if (bonus != null && bonus !== 0) {
    display = bonus > 0 ? `+${bonus}` : String(bonus)
  } else {
    withSuffix = false
  }

  const tone =
    bonus != null && bonus > 0
      ? 'text-moss-300'
      : bonus != null && bonus < 0
        ? 'text-blood-400'
        : 'text-gold-200'

  return (
    <div className="flex items-center gap-2 text-white/90">
      <CharIcon id={charId} className="h-5 w-5 shrink-0" />
      <span className="flex-1 text-white/60 text-[11px] uppercase tracking-wider">{label}</span>
      <span className={`font-mono tabular-nums ${tone}`}>
        {display}
        {withSuffix ? suffix : ''}
      </span>
    </div>
  )
}

function StatRow({
  stuffId,
  stuff,
  itemsBonus,
  key_,
  charId,
  label,
}: {
  stuffId: string
  stuff: Stuff
  itemsBonus: StuffItemsBonus
  key_: CharaKey
  charId: number
  label: string
}) {
  const base = stuff.base?.[key_] ?? 0
  const parcho = stuff.parcho?.[key_] ?? 0
  const stuffBonus = itemsBonus[CHAR_ID_OF[key_]] ?? 0
  const total = statTotal(stuff.base, stuff.parcho, itemsBonus, key_)
  const cost = costForStat(key_, base)

  return (
    <>
      <div
        className="flex items-center gap-2"
        title={`Coût : ${cost} pts`}
      >
        <CharIcon id={charId} className="h-5 w-5 shrink-0" />
        <span className="text-[11px] font-mono uppercase tracking-wider text-white/60">
          {label}
        </span>
      </div>
      <StatNumberInput
        value={base}
        onChange={(v) => setBaseStat(stuffId, key_, v)}
      />
      <StatNumberInput
        value={parcho}
        max={PARCHO_MAX}
        onChange={(v) => setParchoStat(stuffId, key_, v)}
      />
      <div
        className={`text-center tabular-nums ${
          stuffBonus > 0 ? 'text-moss-300' : stuffBonus < 0 ? 'text-blood-400' : 'text-white/30'
        }`}
      >
        {stuffBonus > 0 ? `+${stuffBonus}` : stuffBonus < 0 ? stuffBonus : '—'}
      </div>
      <div className="text-right text-gold-200 tabular-nums pr-1 text-sm font-semibold">
        {total || '—'}
      </div>
    </>
  )
}

/**
 * Input numérique stylé : pas de spinners, centré, aligné avec le thème Dofus.
 * La valeur affichée est vide quand 0, pour que le placeholder reste visible.
 */
function StatNumberInput({
  value,
  max,
  onChange,
}: {
  value: number
  max?: number
  onChange: (n: number) => void
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      value={value > 0 ? String(value) : ''}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, '')
        const n = raw === '' ? 0 : Number(raw)
        onChange(max != null ? Math.min(max, n) : n)
      }}
      placeholder="0"
      className="w-full bg-ink-900/60 border border-gold-800/40 rounded-sm px-2 py-1 text-center tabular-nums text-white/90 placeholder:text-white/20 focus:outline-none focus:border-gold-500 focus:bg-ink-800 transition-colors"
    />
  )
}

function BudgetFooter({
  base,
  targetLevel,
}: {
  base: Stuff['base']
  targetLevel: number | undefined
}) {
  const spent = totalPointsSpent(base)
  const available = pointsAvailableAtLevel(targetLevel ?? 200)
  const remaining = available - spent
  const over = remaining < 0

  return (
    <div className="mt-3 pt-3 border-t border-arcane-500/20 grid grid-cols-3 gap-2 text-xs font-mono">
      <div>
        <div className="text-white/50 uppercase tracking-wider text-[10px]">Dispo</div>
        <div className="text-gold-200 text-base tabular-nums">
          {available.toLocaleString('fr-FR')}
        </div>
      </div>
      <div>
        <div className="text-white/50 uppercase tracking-wider text-[10px]">Dépensés</div>
        <div className="text-gold-200 text-base tabular-nums">
          {spent.toLocaleString('fr-FR')}
        </div>
      </div>
      <div>
        <div className="text-white/50 uppercase tracking-wider text-[10px]">Reste</div>
        <div
          className={`text-base tabular-nums ${
            over ? 'text-blood-400' : remaining === 0 ? 'text-moss-300' : 'text-arcane-300'
          }`}
        >
          {over ? '−' : ''}
          {Math.abs(remaining).toLocaleString('fr-FR')}
        </div>
      </div>
    </div>
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-[10px] font-mono uppercase tracking-wider text-white/50">{children}</div>
}
function ThIcon({ charId }: { charId: number }) {
  return (
    <div className="flex justify-center">
      <CharIcon id={charId} className="h-4 w-4" />
    </div>
  )
}
function Cell({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-white/70">{children}</div>
}

function SetBonusBlock({
  set,
  charNamesById,
  isPercentByCharId,
  stuffId,
}: {
  set: ActiveSetBonus
  charNamesById: Map<number, string>
  isPercentByCharId: Record<number, boolean>
  stuffId: string
}) {
  // Totaux d'items dans la panoplie (lu depuis la base) pour savoir s'il en
  // reste à équiper.
  const totalItems = useLiveQuery(
    async () => {
      const setRow = await db.itemSets.get(set.setId)
      return setRow?.itemIds?.length ?? 0
    },
    [set.setId],
    0,
  ) ?? 0
  const canComplete = totalItems > set.count
  const entries = Object.entries(set.byCharId)
    .map(([id, v]) => [Number(id), v] as [number, number])
    .filter(([, v]) => v !== 0)
    .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))

  return (
    <div className="rounded-sm border border-arcane-500/20 bg-ink-900/40 p-3">
      <div className="flex items-baseline gap-2">
        <Link
          to={`/itemsets/${set.setId}`}
          className="font-display text-sm text-gold-200 hover:text-white truncate"
        >
          {set.name}
        </Link>
        <span className="text-[10px] font-mono text-white/50 shrink-0">
          {set.count}/{totalItems || '?'} items
        </span>
        {canComplete && (
          <button
            type="button"
            onClick={() => equipWholeSet(stuffId, set.setId)}
            className="ml-auto w-6 h-6 flex items-center justify-center rounded-sm border border-arcane-500/50 text-arcane-300 hover:text-white hover:border-arcane-300 hover:bg-arcane-500/10 transition-colors"
            title="Équiper les pièces manquantes"
            aria-label="Équiper les pièces manquantes"
          >
            <svg
              viewBox="0 0 16 16"
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 2v12M2 8h12" />
            </svg>
          </button>
        )}
      </div>
      {entries.length > 0 && (
        <ul className="mt-2 grid grid-cols-1 gap-y-1">
          {entries.map(([charId, val]) => {
            const name = charNamesById.get(charId) ?? `#${charId}`
            const suffix = isPercentByCharId[charId] ? '%' : ''
            return (
              <li key={charId} className="flex items-center gap-2 text-xs">
                <CharIcon id={charId} className="h-4 w-4 shrink-0" />
                <span
                  className={`font-mono tabular-nums shrink-0 w-14 ${
                    val > 0 ? 'text-moss-300' : 'text-blood-400'
                  }`}
                >
                  {val > 0 ? `+${val}` : val}
                  {suffix}
                </span>
                <span className="text-white/80 truncate">{name}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function BonusCell({
  value,
  suffix = '',
  cap,
  label,
}: {
  value: number
  suffix?: string
  /** Si défini et |value| > cap, passe en style "surcap" (orange). */
  cap?: number
  /** Libellé descriptif montré en tooltip CSS au hover. */
  label?: string
}) {
  const overCap = cap != null && value > cap
  const tooltip = label

  if (!value) {
    return (
      <Tooltip label={tooltip} className="block w-full cursor-pointer" highlight>
        <span className="block text-center text-white/30">—</span>
      </Tooltip>
    )
  }
  const cls = overCap
    ? 'text-amber-400 font-bold'
    : value > 0
      ? 'text-moss-300'
      : 'text-blood-400'
  return (
    <Tooltip label={tooltip} className="block w-full cursor-pointer" highlight>
      <span className={`block text-center tabular-nums ${cls}`}>
        {value > 0 ? `+${value}` : value}
        {suffix}
        {overCap && ' ⚠'}
      </span>
    </Tooltip>
  )
}

function RowLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[10px] font-mono uppercase tracking-wider text-white/50 pr-2">{children}</div>
}

function Badge({
  charId,
  value,
  tone,
  cap,
}: {
  charId: number
  value: string | number
  tone: 'red' | 'blue' | 'green' | 'pink'
  /** Si défini et `value` numérique > cap, bascule en style "surcap". */
  cap?: number
}) {
  const num = typeof value === 'number' ? value : Number.NaN
  const overCap = cap != null && Number.isFinite(num) && num > cap

  const baseCls =
    tone === 'red'
      ? 'bg-blood-900/50 border-blood-500/60 text-blood-200'
      : tone === 'blue'
        ? 'bg-arcane-900/50 border-arcane-500/60 text-arcane-200'
        : tone === 'green'
          ? 'bg-moss-900/50 border-moss-500/60 text-moss-200'
          : 'bg-ink-800 border-gold-500/60 text-gold-200'
  const cls = overCap
    ? 'bg-blood-900/60 border-blood-400 text-blood-200 ring-1 ring-blood-400/40'
    : baseCls

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] ${cls}`}
    >
      <CharIcon id={charId} className="h-3.5 w-3.5" />
      <span>{value}</span>
      {overCap && <span className="text-[10px]">⚠</span>}
    </span>
  )
}

function SlotSquare({
  stuff,
  slotId,
  onPick,
  size = 'lg',
  criterionContext,
  autoGenMode = false,
  proposedItemId,
  proposedScore,
  hasAlternatives = false,
  onShowAlternatives,
  locked = false,
  onToggleLock,
}: {
  stuff: Stuff
  slotId: StuffSlotId
  onPick: () => void
  size?: 'md' | 'lg'
  criterionContext: {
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
  /** Mode auto-gen actif → affiche la proposition à la place de l'équipé,
   *  click droit toggle le lock au lieu de retirer. */
  autoGenMode?: boolean
  /** Item proposé par le solveur pour ce slot (mode auto-gen). null = vide. */
  proposedItemId?: number | null
  /** Score marginal de l'item proposé (mode auto-gen) — affiché en badge
   *  bas-droite + propagé au tooltip. */
  proposedScore?: number
  /** Si défini : a des alternatives → click ouvre la popover. */
  hasAlternatives?: boolean
  /** Callback quand l'utilisateur clique sur la cellule en mode auto-gen
   *  ET qu'il y a des alternatives. Le parent ouvre la popover ancrée au rect. */
  onShowAlternatives?: (rect: DOMRect) => void
  /** Slot verrouillé : l'algo doit garder l'item actuel à cette position. */
  locked?: boolean
  onToggleLock?: () => void
}) {
  // En mode auto-gen, l'item affiché est PROPOSÉ (sauf pour les slots
  // verrouillés où on garde l'équipé). Hors mode, c'est l'équipé.
  const equippedId = stuff.slots[slotId]
  const displayedId = autoGenMode && !locked && proposedItemId !== undefined
    ? proposedItemId
    : equippedId
  const item = useLiveQuery(
    () => (displayedId != null ? db.items.get(displayedId) : undefined),
    [displayedId],
  )
  const slotLabels = useSlotLabels()
  const slotLabel = slotLabels[slotId] ?? slotId
  const isEquipped = displayedId != null
  const dim = size === 'md' ? 'h-20 w-20' : 'h-28 w-28'

  // Différence proposition vs équipé → highlight (item changé par l'algo).
  const isChanged =
    autoGenMode &&
    !locked &&
    proposedItemId !== undefined &&
    proposedItemId !== equippedId

  // Critère d'équipement : si explicitement cassé (niveau trop bas, PA/PM cap
  // dépassé, trop de panoplies actives, slot déjà occupé…), on encadre en rouge.
  const criterion = (item?.raw as { criterions?: string } | undefined)?.criterions
  const criterionStatus = evaluateCriterion(criterion, criterionContext)
  const criterionFailed = isEquipped && criterionStatus === 'failed'

  let borderCls: string
  if (criterionFailed) {
    borderCls = 'border-2 border-rouge-500 bg-rouge-900/20 ring-1 ring-rouge-500/40 shadow-[0_0_12px_rgba(239,68,68,0.45)]'
  } else if (locked) {
    borderCls = 'border-2 border-amber-500/80 bg-amber-900/15 shadow-[0_0_8px_rgba(252,211,77,0.35)]'
  } else if (isChanged) {
    borderCls = 'border-2 border-moss-500 bg-moss-900/15 shadow-[0_0_8px_rgba(132,204,153,0.35)]'
  } else if (isEquipped) {
    borderCls = 'border border-gold-700/60 bg-ink-800/70 hover:border-gold-400 hover:shadow-glow'
  } else {
    borderCls = 'border-2 border-dashed border-arcane-500/25 bg-ink-900/40 hover:border-gold-500/60 hover:bg-ink-800/60'
  }

  const titleText = locked
    ? `${slotLabel} — verrouillé (clic droit pour déverrouiller)`
    : criterionFailed
      ? `Critère d'équipement non respecté — clic droit pour retirer`
      : autoGenMode
        ? `${slotLabel} — clic droit pour verrouiller`
        : isEquipped
          ? 'Clic droit pour retirer'
          : slotLabel

  // Le tooltip affiche le score marginal seulement en mode auto-gen et si
  // l'item courant est bien l'item proposé (pas un slot verrouillé qui garde
  // l'équipé original sans score calculé par le solveur).
  const tooltipExtraScore =
    autoGenMode && !locked && proposedScore != null && displayedId === proposedItemId
      ? proposedScore
      : undefined

  return (
    <ItemHoverCard itemId={displayedId ?? null} showMaxOnly extraScore={tooltipExtraScore}>
      <button
        type="button"
        onClick={(e) => {
          // En mode auto-gen avec alternatives → popover. Sinon → picker classique.
          if (autoGenMode && hasAlternatives && onShowAlternatives) {
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
            onShowAlternatives(rect)
            return
          }
          onPick()
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (autoGenMode) {
            // En mode auto-gen, clic droit → toggle lock.
            onToggleLock?.()
            return
          }
          // Hors mode auto-gen, clic droit → retire l'item équipé.
          if (!isEquipped) return
          equipItem(stuff.id, slotId, null)
        }}
        title={titleText}
        className={`relative group ${dim} shrink-0 rounded-sm overflow-hidden flex items-center justify-center transition-all p-1.5 ${borderCls}`}
      >
        {/* Indicateur de lock — petit cadenas en haut à droite */}
        {locked && (
          <span className="absolute top-0.5 right-0.5 text-[10px] text-amber-300 leading-none pointer-events-none">
            🔒
          </span>
        )}
        {/* Badge score marginal en bas-droite, mode auto-gen seulement */}
        {tooltipExtraScore != null && (
          <span
            className="absolute bottom-0.5 right-0.5 text-[9px] font-mono leading-none px-1 py-0.5 rounded-sm bg-ink-950/85 border border-arcane-500/60 text-arcane-200 tabular-nums pointer-events-none"
            title={`Score build : ${Math.round(tooltipExtraScore).toLocaleString('fr-FR')}`}
          >
            {tooltipExtraScore >= 0 ? '+' : ''}
            {Math.round(tooltipExtraScore).toLocaleString('fr-FR')}
          </span>
        )}
        {item?.img ? (
          <img src={item.img} alt={item.name ?? slotLabel} className="w-full h-full object-contain" />
        ) : (
          // Recoloré via CSS mask : la silhouette devient un masque, teinte
          // sombre proche du fond pour lire le placeholder comme un creux, pas
          // comme un élément "vivant" qui se battrait avec les items équipés.
          <span
            role="img"
            aria-label={slotLabel}
            className={`${isDofusSlot(slotId) ? 'w-5/6 h-5/6' : 'w-3/4 h-3/4'} bg-ink-900/80 transition-colors group-hover:bg-ink-900`}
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
      </button>
    </ItemHoverCard>
  )
}
