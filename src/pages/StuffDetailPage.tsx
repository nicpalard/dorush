import { useMemo, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Stuff } from '@/db/schema'
import { SLOTS, SLOT_POSITION, type StuffSlotDef, type StuffSlotId } from '@/features/stuffs/slots'
import { duplicateStuff, equipItem, equipWholeSet, parchoAll, parchoReset, renameStuff, resetStuff, setAlteration, setBaseStat, setParchoStat, updateStuff } from '@/features/stuffs/stuffActions'
import { ItemPickerModal } from '@/components/stuffs/ItemPickerModal'
import { ItemHoverCard } from '@/components/items/ItemTooltip'
import { HeroHp, HeroMedallion } from '@/components/stuffs/StatMedallion'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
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
import { evaluateCriterion } from '@/features/criterions/evaluate'
import { useStuffRenderUrl } from '@/features/stuffs/lookRenderer'
import { BreedPickerModal } from '@/components/routes/BreedPickerModal'
import { AutoGenerateModal } from '@/components/stuffs/AutoGenerateModal'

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
  const [autoGenOpen, setAutoGenOpen] = useState(false)
  const bonuses = useStuffBonuses(stuff ?? undefined)
  const isPercent = useCharIsPercent()
  const pctSuffix = (charId: number) => (isPercent[charId] ? '%' : '')
  const characteristics = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const charNamesById = useMemo(
    () => new Map((characteristics ?? []).map((c) => [c.id, c.name ?? `#${c.id}`])),
    [characteristics],
  )

  if (stuff === undefined) return <p className="text-white/80">Chargement…</p>
  if (!stuff) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Stuff introuvable.</p>
        <Link to="/stuffs" className="btn-ghost mt-4 inline-flex">Retour aux stuffs</Link>
      </div>
    )
  }

  const equippedCount = Object.keys(stuff.slots).length
  const itemsBonus: StuffItemsBonus = bonuses.byCharId

  const pickerSlot = pickerSlotId ? SLOTS.find((s) => s.id === pickerSlotId) ?? null : null

  // Totaux affichés sur les badges centraux.
  // HP = baseline (50 + 5 × lvl) + vitalité investie + parcho + items.
  // PA = 6 baseline + bonus items (charId 1).
  // PM = 3 baseline + bonus items (charId 23).
  // Portée = bonus items (charId 19).
  const effectiveLevel = stuff.targetLevel ?? 200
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

  // Contexte pour l'évaluation des critères d'équipement des items.
  // On y injecte : niveau, PA/PM effectifs, 6 stats totales, set counts
  // (pour Pk) et positions de slot occupées (pour Pn).
  const occupiedPositions = new Set<number>()
  for (const slotId of Object.keys(stuff.slots) as StuffSlotId[]) {
    if (stuff.slots[slotId] != null) {
      occupiedPositions.add(SLOT_POSITION[slotId])
    }
  }
  const criterionContext = {
    level: effectiveLevel,
    paTotal,
    pmTotal,
    strength:     statTotal(stuff.base, stuff.parcho, itemsBonus, 'strength'),
    chance:       statTotal(stuff.base, stuff.parcho, itemsBonus, 'chance'),
    intelligence: statTotal(stuff.base, stuff.parcho, itemsBonus, 'intelligence'),
    agility:      statTotal(stuff.base, stuff.parcho, itemsBonus, 'agility'),
    wisdom:       statTotal(stuff.base, stuff.parcho, itemsBonus, 'wisdom'),
    vitality:     vitalityTotal,
    setCountsBySetId: bonuses.setCountsBySetId,
    occupiedPositions,
  }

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
        <label className="flex items-center gap-3 text-sm text-gold-300">
          <span className="uppercase tracking-wider text-[11px] text-white/60">Niv.</span>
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
            className="w-20 bg-ink-900/60 border border-gold-800/60 rounded-sm px-3 py-1.5 text-center tabular-nums text-gold-50 placeholder:text-white/20 focus:outline-none focus:border-gold-500"
          />
        </label>
        <button
          className="btn-ghost text-sm hover:!border-arcane-400 hover:!text-arcane-100"
          onClick={() => setAutoGenOpen(true)}
          title="Auto-générer le meilleur stuff selon des critères"
        >
          ✨ Auto-générer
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
        </aside>

        {/* ==================== COLONNE CENTRE : perso + slots ==================== */}
        <section className="panel-parchment p-6">
          <div className="grid grid-cols-[auto_1fr_auto] gap-6 items-stretch">
            {/* pile gauche : chapeau, cape (haut) — arme, bouclier, familier (bas) */}
            <div className="flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-3">
                {LEFT_COLUMN_TOP.map((id) => (
                  <SlotSquare key={id} stuff={stuff} slotId={id} onPick={() => setPickerSlotId(id)} criterionContext={criterionContext} />
                ))}
              </div>
              <div className="flex flex-col gap-3">
                {LEFT_COLUMN_BOTTOM.map((id) => (
                  <SlotSquare key={id} stuff={stuff} slotId={id} onPick={() => setPickerSlotId(id)} criterionContext={criterionContext} />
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
                <SlotSquare key={id} stuff={stuff} slotId={id} onPick={() => setPickerSlotId(id)} criterionContext={criterionContext} />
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
                />
              ))}
            </div>
          </div>

          <p className="mt-5 text-[11px] font-mono text-gold-300/40 text-center uppercase tracking-widest">
            {equippedCount}/{SLOTS.length} slots équipés
          </p>
        </section>

        {/* ==================== COLONNE DROITE : résistances + panoplies ==================== */}
        <aside className="space-y-5">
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

            {/* Dommages & résistances par type d'attaque (crit / mêlée / dist / sort / push / piège) */}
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
        </aside>
      </div>

      {autoGenOpen && (
        <AutoGenerateModal stuff={stuff} onClose={() => setAutoGenOpen(false)} />
      )}

      <ItemPickerModal
        slot={pickerSlot}
        currentItemId={pickerSlotId ? stuff.slots[pickerSlotId] : undefined}
        targetLevel={stuff.targetLevel}
        criterionContext={criterionContext}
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
      <Tooltip label={tooltip}>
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
    <Tooltip label={tooltip}>
      <span className={`block text-center tabular-nums ${cls}`}>
        {value > 0 ? `+${value}` : value}
        {suffix}
        {overCap && ' ⚠'}
      </span>
    </Tooltip>
  )
}

/**
 * Tooltip CSS : pill arrondie avec flèche, fade + slide in au hover, cursor
 * pointer automatique. Fonctionne en CSS pur (group-hover), pas de portal.
 */
function Tooltip({
  label,
  children,
}: {
  label?: string
  children: React.ReactNode
}) {
  if (!label) return <>{children}</>
  return (
    <span className="relative group inline-block w-full cursor-pointer">
      <span className="block rounded-sm px-1 py-0.5 -mx-1 -my-0.5 transition-colors group-hover:bg-gold-500/10 group-hover:ring-1 group-hover:ring-gold-500/30">
        {children}
      </span>
      <span
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-2 z-50
                   opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0
                   transition-all duration-150 ease-out
                   max-w-[240px] whitespace-normal text-center
                   rounded-md
                   bg-gradient-to-b from-ink-700 to-ink-900
                   border border-gold-500/50
                   px-3 py-1.5 text-[11px] font-mono font-medium text-white leading-snug
                   shadow-[0_6px_16px_-2px_rgba(0,0,0,0.6)]
                   ring-1 ring-white/5"
      >
        {label}
        <span
          className="absolute left-1/2 -translate-x-1/2 top-full -mt-[5px]
                     w-2 h-2 rotate-45
                     bg-gradient-to-br from-ink-900 to-ink-900
                     border-r border-b border-gold-500/50"
        />
      </span>
    </span>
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
}) {
  const itemId = stuff.slots[slotId]
  const item = useLiveQuery(
    () => (itemId != null ? db.items.get(itemId) : undefined),
    [itemId],
  )
  const def = SLOTS.find((s) => s.id === slotId) as StuffSlotDef
  const isEquipped = itemId != null
  const dim = size === 'md' ? 'h-20 w-20' : 'h-28 w-28'

  // Critère d'équipement : si explicitement cassé (niveau trop bas, PA/PM cap
  // dépassé, trop de panoplies actives, slot déjà occupé…), on encadre en rouge.
  const criterion = (item?.raw as { criterions?: string } | undefined)?.criterions
  const criterionStatus = evaluateCriterion(criterion, criterionContext)
  const criterionFailed = isEquipped && criterionStatus === 'failed'

  const borderCls = criterionFailed
    ? 'border-2 border-blood-500 bg-blood-900/20 ring-1 ring-blood-500/40 shadow-[0_0_12px_rgba(200,30,60,0.35)]'
    : isEquipped
      ? 'border border-gold-700/60 bg-ink-800/70 hover:border-gold-400 hover:shadow-glow'
      : 'border-2 border-dashed border-arcane-500/25 bg-ink-900/40 hover:border-gold-500/60 hover:bg-ink-800/60'

  return (
    <ItemHoverCard itemId={itemId ?? null}>
      <button
        type="button"
        onClick={onPick}
        onContextMenu={(e) => {
          // Clic droit : retire l'item équipé sans ouvrir le menu navigateur.
          if (!isEquipped) return
          e.preventDefault()
          equipItem(stuff.id, slotId, null)
        }}
        title={
          criterionFailed
            ? `Critère d'équipement non respecté — clic droit pour retirer`
            : isEquipped
              ? 'Clic droit pour retirer'
              : def.label
        }
        className={`${dim} shrink-0 rounded-sm overflow-hidden flex items-center justify-center transition-all p-1.5 ${borderCls}`}
      >
        {item?.img ? (
          <img src={item.img} alt={item.name ?? def.label} className="w-full h-full object-contain" />
        ) : (
          <span className="text-xs font-mono uppercase tracking-wider text-gold-300/40 text-center leading-tight">
            {def.label}
          </span>
        )}
      </button>
    </ItemHoverCard>
  )
}
