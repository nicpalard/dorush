import { useState, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { useItem, useItemType, useMonsters } from '@/features/resolvers/hooks'
import {
  ELEMENT_ID_TO_KEY,
  extractLinkedItemIds,
  extractPassiveSpellIds,
  resolveItemEffects,
  type ItemEffect,
  type RawItemEffect,
} from '@/features/items/effects'
import { parseWeaponZone } from '@/features/items/weaponZone'
import { shapeIconKey, shapeLabel } from '@/features/zones/zones'
import { getZoneIcon } from '@/assets/icons/zones'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { ELEMENT_ICONS, getElementIcon, PUSH_DAMAGE_ICON } from '@/assets/icons/elements'
import { CriterionLine } from '@/components/debug/CriterionLine'
import { Tooltip } from '@/components/ui/Tooltip'

export function ItemDetailPage() {
  const { id } = useParams()
  const itemId = id ? Number(id) : NaN
  const item = useItem(Number.isFinite(itemId) ? itemId : undefined)
  const type = useItemType(item?.typeId)
  const superType = useLiveQuery(
    () => (type?.superTypeId != null ? db.itemSuperTypes.get(type.superTypeId) : undefined),
    [type?.superTypeId],
  )
  const itemSet = useLiveQuery(
    () => (item?.itemSetId != null ? db.itemSets.get(item.itemSetId) : undefined),
    [item?.itemSetId],
  )
  const dropMonsters = useMonsters(item?.dropMonsterIds)

  // Référentiels effects + characteristics (petits, on charge tout)
  const effects = useLiveQuery(() => db.effects.toArray(), [], [])
  const characteristics = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const effectsById = useMemo(
    () => new Map((effects ?? []).map((e) => [e.id, e])),
    [effects],
  )
  const characteristicsById = useMemo(
    () => new Map((characteristics ?? []).map((c) => [c.id, c])),
    [characteristics],
  )

  // Source d'effets préférée : possibleEffects (inclut passifs/refs), fallback effects
  const rawEffectsForItem = useMemo<RawItemEffect[]>(() => {
    if (!item) return []
    const r = item.raw as Record<string, unknown>
    return (
      (r.possibleEffects as RawItemEffect[] | undefined) ??
      (r.effects as RawItemEffect[] | undefined) ??
      []
    )
  }, [item])

  // Précharge des refs (sorts passifs + items liés) nécessaires au rendu.
  const passiveSpellIds = useMemo(
    () => extractPassiveSpellIds(rawEffectsForItem),
    [rawEffectsForItem],
  )
  const linkedItemIds = useMemo(
    () => extractLinkedItemIds(rawEffectsForItem),
    [rawEffectsForItem],
  )
  const passiveSpells = useLiveQuery(
    () => (passiveSpellIds.length ? db.spells.where('id').anyOf(passiveSpellIds).toArray() : []),
    [passiveSpellIds.join(',')],
    [],
  )
  const linkedItems = useLiveQuery(
    () => (linkedItemIds.length ? db.items.where('id').anyOf(linkedItemIds).toArray() : []),
    [linkedItemIds.join(',')],
    [],
  )
  const spellsById = useMemo(
    () => new Map((passiveSpells ?? []).map((s) => [s.id, s])),
    [passiveSpells],
  )
  const linkedItemsById = useMemo(
    () => new Map((linkedItems ?? []).map((i) => [i.id, i])),
    [linkedItems],
  )

  const [showRaw, setShowRaw] = useState(false)

  if (!Number.isFinite(itemId)) return <p className="text-gold-200">ID invalide.</p>
  if (item === undefined) return <p className="text-gold-200">Chargement…</p>
  if (!item) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-gold-100">Item introuvable en base.</p>
        <Link to="/sync" className="btn-ghost mt-4 inline-flex">Sync</Link>
      </div>
    )
  }

  const raw = item.raw as Record<string, unknown>
  const rawEffects = rawEffectsForItem

  const coreCriterionFields: Array<{
    label: string
    key: string
    icon?: string
    variant?: 'default' | 'warning' | 'info'
  }> = [
    { label: 'Conditions d\u2019usage', key: 'criterions', icon: '🔒', variant: 'warning' },
    { label: 'Conditions sur la cible', key: 'criterionsTarget', icon: '🎯' },
    { label: 'Visible si', key: 'visibilityCriterion', icon: '👁' },
  ]
  const craftCriterionFields: Array<{
    label: string
    key: string
    icon?: string
    variant?: 'default' | 'warning' | 'info'
  }> = [
    { label: 'Craft visible si', key: 'craftVisibleCriterion', icon: '🔨', variant: 'info' },
    { label: 'Craft conditionnel', key: 'craftConditionalCriterion', icon: '⚖', variant: 'info' },
    { label: 'Craft faisable si', key: 'craftFeasibleCriterion', icon: '✅', variant: 'info' },
  ]
  const hasCore = coreCriterionFields.some(
    (f) => ((raw[f.key] as string | undefined) ?? '').trim() !== '',
  )
  const hasCraft = craftCriterionFields.some(
    (f) => ((raw[f.key] as string | undefined) ?? '').trim() !== '',
  )
  const hasAnyCriterion = hasCore || hasCraft
  const resolved: ItemEffect[] = resolveItemEffects(rawEffects, {
    effectsById,
    characteristicsById,
    spellsById,
    itemsById: linkedItemsById,
  })
  const statEffects = resolved.filter(
    (e): e is Extract<ItemEffect, { kind: 'stat' }> => e.kind === 'stat',
  )
  const weaponDamageEffects = resolved.filter(
    (e): e is Extract<ItemEffect, { kind: 'weapon-damage' }> => e.kind === 'weapon-damage',
  )
  const weaponHitEffects = resolved.filter(
    (e): e is Extract<ItemEffect, { kind: 'weapon-hit-effect' }> => e.kind === 'weapon-hit-effect',
  )
  // "Effets spéciaux" = tout ce qui n'est ni stat ni attaque d'arme
  const specialEffects = resolved.filter(
    (e) =>
      e.kind !== 'stat' && e.kind !== 'weapon-damage' && e.kind !== 'weapon-hit-effect',
  )
  const positives = statEffects
    .filter((e) => e.isPositive)
    .sort((a, b) => b.numericValue - a.numericValue)
  const negatives = statEffects
    .filter((e) => !e.isPositive)
    .sort((a, b) => a.numericValue - b.numericValue)
  const formatted = statEffects

  const referentialsReady = effects && effects.length > 0 && characteristics && characteristics.length > 0

  // Champs d'arme : un item "arme" au sens DofusDB = className === 'WeaponData'
  // ou a un apCost non-nul. On prend le superset (apCost > 0) parce que les
  // outils (pelle, pioche, faux) ont aussi apCost et doivent être traités
  // comme armes pour le rendu zone + lignes d'attaque.
  const weaponStats = {
    apCost: raw.apCost as number | undefined,
    minRange: raw.minRange as number | undefined,
    range: raw.range as number | undefined,
    criticalHitProbability: raw.criticalHitProbability as number | undefined,
    criticalHitBonus: raw.criticalHitBonus as number | undefined,
    maxCastPerTurn: raw.maxCastPerTurn as number | undefined,
    castInLine: raw.castInLine as boolean | undefined,
    castInDiagonal: raw.castInDiagonal as boolean | undefined,
    castTestLos: raw.castTestLos as boolean | undefined,
  }
  const isWeapon = weaponStats.apCost != null && weaponStats.apCost > 0
  // Zone d'effet : vient de `raw.type.rawZone` (populé par DofusDB dans la
  // jointure serveur). Format DSL ex. "X1,0,10,1" pour marteau, "P" pour épée.
  const rawType = raw.type as Record<string, unknown> | undefined
  const parsedZone = parseWeaponZone(rawType?.rawZone as string | undefined)
  const zoneShape = parsedZone?.shape ?? 'point'
  const zoneSize = parsedZone?.size ?? 0
  const zoneTextFallback = shapeLabel(zoneShape, zoneSize)
  const zoneIcon = getZoneIcon(shapeIconKey(zoneShape))

  return (
    <div className="space-y-6">
      <Link to="/items" className="text-sm text-gold-300 hover:text-gold-100">
        ← Retour aux items
      </Link>

      <header className="panel-parchment p-6 flex gap-6 items-start flex-wrap">
        <div className="w-32 h-32 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-gold-800/40 flex items-center justify-center">
          {item.img ? (
            <img src={item.img} alt={item.name} className="w-full h-full object-contain" />
          ) : (
            <span className="text-5xl opacity-30">🗡</span>
          )}
        </div>
        <div className="flex-1 min-w-[240px]">
          <h1 className="heading-dofus text-3xl">{item.name ?? `Item #${item.id}`}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {item.level != null && item.level > 0 && <span className="chip">Lv {item.level}</span>}
            {type?.name && (
              <span className="chip border-arcane-500/60 text-arcane-400">{type.name}</span>
            )}
            {superType?.name && (
              <span className="chip border-arcane-500/40 text-arcane-400/80">{superType.name}</span>
            )}
            {itemSet?.name && (
              <Link
                to={`/itemsets/${itemSet.id}`}
                className="chip border-gold-500/60 text-gold-200 hover:border-gold-400 hover:text-gold-100"
              >
                🛡 Panoplie : {itemSet.name}
              </Link>
            )}
            {raw.isLegendary === true && (
              <span className="chip border-blood-500/60 text-blood-400">LÉGENDAIRE</span>
            )}
            {raw.twoHanded === true && <span className="chip">2 mains</span>}
          </div>
          {item.description && (
            <p className="mt-3 text-sm italic text-gold-200/70">{item.description}</p>
          )}
        </div>
      </header>

      {isWeapon && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-gold-100 mb-4">Arme</h2>

          {/* Ligne 1 : triptyque principal. Format "label: valeur [icône]"
              inline — les icônes de PA/PO remplacent les abréviations texte,
              l'icône de zone remplace le mot "Croix" et la taille reste en
              ( ) pour ne pas être confondue avec une valeur chiffrée d'autre
              stat. */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <InlineWeaponStat
              label="Coût"
              value={weaponStats.apCost}
              icon={getCharacteristicIcon(1)}
              iconAlt="PA"
            />
            <InlineWeaponStat
              label="Portée"
              value={
                weaponStats.minRange != null && weaponStats.range != null
                  ? weaponStats.minRange === weaponStats.range
                    ? String(weaponStats.minRange)
                    : `${weaponStats.minRange}-${weaponStats.range}`
                  : undefined
              }
              icon={getCharacteristicIcon(19)}
              iconAlt="PO"
            />
            {/* Zone : icône seule + éventuelle taille entre parens.
                Fallback texte si on n'a pas d'icône pour la shape. */}
            <div className="flex items-center gap-2">
              <span className="text-white/70 font-mono text-[11px] uppercase tracking-wider">
                Zone:
              </span>
              {zoneIcon ? (
                <Tooltip label={zoneTextFallback}>
                  <ZoneIcon shape={zoneShape} label={zoneTextFallback} />
                </Tooltip>
              ) : (
                <span className="text-white/90 font-display">{zoneTextFallback}</span>
              )}
              {zoneSize > 0 && (
                <span className="text-white/60 text-xs">({zoneSize})</span>
              )}
            </div>
          </div>

          {/* Ligne 2 : CC en pourcentage + bonus de dégâts critiques +
              utilisation par tour. Séparés par un tiret fin pour que
              les blocs soient clairement distincts. */}
          {(weaponStats.criticalHitProbability != null ||
            weaponStats.maxCastPerTurn != null) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              {weaponStats.criticalHitProbability != null && (
                <div className="flex items-center gap-2">
                  <span className="font-display text-gold-100">
                    {critPercent(weaponStats.criticalHitProbability)}%
                  </span>
                  {weaponStats.criticalHitBonus != null &&
                    weaponStats.criticalHitBonus !== 0 && (
                      <span className="flex items-center gap-1 text-white/80">
                        (+{weaponStats.criticalHitBonus}
                        {getCharacteristicIcon(16) && (
                          <img
                            src={getCharacteristicIcon(16)}
                            alt="Dommages"
                            title="Dommages"
                            className="h-4 w-4 object-contain"
                          />
                        )}
                        )
                      </span>
                    )}
                </div>
              )}
              {weaponStats.criticalHitProbability != null &&
                weaponStats.maxCastPerTurn != null && (
                  <span className="text-white/30">—</span>
                )}
              {weaponStats.maxCastPerTurn != null && (
                <span className="text-white/85">
                  {weaponStats.maxCastPerTurn}× par tour
                </span>
              )}
            </div>
          )}

          {/* Flags de cast exotiques — affichés seulement si non-null. */}
          {(weaponStats.castInLine || weaponStats.castInDiagonal) && (
            <div className="mt-3 flex gap-2 flex-wrap">
              {weaponStats.castInLine && (
                <span className="chip border-arcane-500/40 text-arcane-300">
                  Ligne uniquement
                </span>
              )}
              {weaponStats.castInDiagonal && (
                <span className="chip border-arcane-500/40 text-arcane-300">
                  Diagonale uniquement
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {/* Section Dommages — séparée de la fiche d'arme. Regroupe les lignes
          de dégâts élémentaires ET les effets sur hit (vol de PA, de vie, etc.)
          parce qu'ils sont tous les deux des "conséquences d'un coup". */}
      {isWeapon && (weaponDamageEffects.length > 0 || weaponHitEffects.length > 0) && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-blood-300 mb-4">
            Dommages
          </h2>
          <ul className="space-y-2">
            {weaponDamageEffects.map((e, i) => {
              // Icône fonction de la "nature" du dégât :
              //   elemental     → icône de l'élément (Neutre/Terre/Feu/Eau/Air)
              //   multi-element → multiElement (meilleur élément du lanceur)
              //   utility       → dmgPoussee (Attire, Repousse…)
              const icon =
                e.damageNature === 'elemental'
                  ? getElementIcon(ELEMENT_ID_TO_KEY[e.elementId])
                  : e.damageNature === 'multi-element'
                    ? ELEMENT_ICONS.multiElement
                    : PUSH_DAMAGE_ICON
              return (
                <li
                  key={`dmg-${i}`}
                  className="flex items-center gap-3 rounded-sm border border-blood-500/40 bg-blood-900/20 px-3 py-2"
                >
                  {icon ? (
                    <img
                      src={icon}
                      alt={e.elementLabel}
                      className="h-6 w-6 object-contain shrink-0"
                    />
                  ) : (
                    <div className="h-6 w-6 rounded-sm bg-blood-900/40 border border-blood-500/40 shrink-0" />
                  )}
                  <span className="flex-1 text-sm font-semibold text-blood-100">
                    {e.rendered}
                  </span>
                </li>
              )
            })}
            {weaponHitEffects.map((e, i) => (
              <li
                key={`hit-${i}`}
                className="flex items-center gap-3 rounded-sm border border-arcane-500/30 bg-ink-800/40 px-3 py-2"
              >
                {getCharacteristicIcon(e.characteristicId) ? (
                  <img
                    src={getCharacteristicIcon(e.characteristicId)}
                    alt=""
                    className="h-5 w-5 object-contain shrink-0"
                  />
                ) : (
                  <div className="h-5 w-5 rounded-sm bg-ink-900/40 border border-arcane-500/30 shrink-0" />
                )}
                <span
                  className={`flex-1 text-sm ${
                    e.isPositive ? 'text-moss-300' : 'text-blood-400 font-bold'
                  }`}
                >
                  {e.rendered}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!referentialsReady && rawEffects.length > 0 ? (
        <div className="panel-parchment p-4 text-sm text-gold-200/70">
          Sync <span className="font-mono">effects</span> et <span className="font-mono">characteristics</span>{' '}
          pour voir les stats lisibles.{' '}
          <Link to="/sync" className="underline">Aller à la Sync</Link>.
        </div>
      ) : formatted.length > 0 ? (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-gold-100 mb-4">
            Effets <span className="text-gold-300/60 text-sm">({formatted.length})</span>
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {[...positives, ...negatives].map((e, i) => {
              const icon = getCharacteristicIcon(e.characteristicId)
              return (
                <div
                  key={i}
                  className={`flex items-center gap-3 rounded-sm border px-3 py-2 ${
                    e.isPositive
                      ? 'border-moss-500/40 bg-ink-800/40'
                      : 'border-blood-500/60 bg-blood-900/25'
                  }`}
                >
                  {icon ? (
                    <img src={icon} alt="" className="h-6 w-6 object-contain shrink-0" />
                  ) : (
                    <div className="h-6 w-6 rounded-sm bg-ink-900/60 border border-arcane-500/30 shrink-0" />
                  )}
                  <span
                    className={`flex-1 text-sm ${
                      e.isPositive
                        ? 'text-moss-300'
                        : 'text-blood-400 font-bold'
                    }`}
                  >
                    {e.rendered}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      ) : null}

      {/* Effets spéciaux — passifs (sorts conférés par l'item), refs d'items,
          textes méta. Section distincte parce qu'ils méritent plus d'espace
          (description complète du sort) et qu'ils ne sont pas comparables aux
          stats numériques. */}
      {specialEffects.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-arcane-300 mb-4 flex items-center gap-2">
            <span>✨</span>Effets spéciaux
            <span className="text-arcane-300/60 text-sm">({specialEffects.length})</span>
          </h2>
          <ul className="space-y-3">
            {specialEffects.map((e, i) => (
              <SpecialEffectCard key={i} effect={e} />
            ))}
          </ul>
        </section>
      )}

      {hasAnyCriterion && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-white mb-4">
            Conditions
          </h2>
          {hasCore && (
            <div className="grid gap-2 md:grid-cols-2">
              {coreCriterionFields.map((f) => (
                <CriterionLine
                  key={f.key}
                  label={f.label}
                  icon={f.icon}
                  variant={f.variant}
                  criterion={raw[f.key] as string | undefined}
                />
              ))}
            </div>
          )}
          {hasCraft && (
            <details className="mt-3 group">
              <summary className="cursor-pointer list-none inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-arcane-300 hover:text-arcane-200 select-none">
                <span className="transition-transform group-open:rotate-90">▶</span>
                Conditions de craft
              </summary>
              <div className="grid gap-2 md:grid-cols-2 mt-3">
                {craftCriterionFields.map((f) => (
                  <CriterionLine
                    key={f.key}
                    label={f.label}
                    icon={f.icon}
                    variant={f.variant}
                    criterion={raw[f.key] as string | undefined}
                  />
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      {dropMonsters && dropMonsters.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-gold-100 mb-4">
            Droppé par <span className="text-gold-300/60 text-sm">({dropMonsters.length})</span>
          </h2>
          <div className="grid gap-2 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {dropMonsters.map((m) => (
              <Link
                key={m.id}
                to={`/bestiary/${m.id}`}
                className="flex items-center gap-3 p-2 rounded-sm border border-gold-800/40 bg-ink-800/40 hover:border-gold-600/60 transition-colors"
              >
                <div className="h-10 w-10 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-gold-800/40 flex items-center justify-center">
                  {m.img ? (
                    <img src={m.img} alt="" className="w-full h-full object-contain" />
                  ) : (
                    <span className="opacity-30">🐾</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm text-gold-100 truncate">{m.name}</div>
                  {m.levelMin != null && m.levelMax != null && (
                    <div className="text-[10px] font-mono text-gold-300/60">
                      Lv {m.levelMin === m.levelMax ? m.levelMin : `${m.levelMin}-${m.levelMax}`}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="panel-parchment p-4">
        <button
          className="btn-ghost text-xs w-full justify-between"
          onClick={() => setShowRaw((v) => !v)}
        >
          <span>{showRaw ? '▼' : '▶'} Données brutes</span>
          <span className="font-mono opacity-50">{showRaw ? 'replier' : 'déplier'}</span>
        </button>
        {showRaw && (
          <pre className="mt-3 text-[11px] font-mono leading-snug text-gold-200/80 whitespace-pre-wrap break-all max-h-96 overflow-auto">
{JSON.stringify(raw, null, 2)}
          </pre>
        )}
      </section>
    </div>
  )
}

/**
 * Ligne inline "Label: valeur [icône]" utilisée dans la fiche d'arme.
 * Le label est en petit caps mono (discret), la valeur en display (punch),
 * et l'icône remplace l'abréviation (PA, PO) qui serait redondante.
 */
function InlineWeaponStat({
  label,
  value,
  icon,
  iconAlt,
}: {
  label: string
  value: number | string | undefined | null
  icon?: string
  iconAlt?: string
}) {
  if (value == null || value === '') return null
  return (
    <div className="flex items-center gap-2">
      <span className="text-white/70 font-mono text-[11px] uppercase tracking-wider">
        {label}:
      </span>
      <span className="font-display text-white/95">{value}</span>
      {icon && (
        <img
          src={icon}
          alt={iconAlt ?? ''}
          title={iconAlt}
          className="h-5 w-5 object-contain"
        />
      )}
    </div>
  )
}

/**
 * Formate la probabilité de CC Dofus.
 *
 * Depuis Dofus 3, `criticalHitProbability` stocke DIRECTEMENT le pourcentage
 * de CC de base (ex: Baguette Range = 5 → 5% base). Pas d'inversion `1/N` à
 * faire, contrairement à l'ancien système 2.x. On normalise juste le
 * formatage (pas de `.0` résiduel).
 *
 * Cas confirmés sur items lvl 200 de Dofus 3.x : Baguette Range (5) = 5%.
 */
function critPercent(probability: number): string {
  if (!probability || probability <= 0) return '0'
  // Toujours entier pour des valeurs entières, sinon 1 décimale sans `.0`.
  return Number.isInteger(probability)
    ? String(probability)
    : probability.toFixed(1).replace(/\.0$/, '')
}

/**
 * Carte d'effet spécial pour la page détail. Plus riche que la version tooltip :
 *   - icône + nom du sort (link vers `/spells/<id>` pour les passifs)
 *   - description complète
 *   - link vers l'item lié pour les refs (clés de donjon, compat)
 *
 * Fallback discret si la réf n'est pas résolue (sort absent de la base).
 */
function SpecialEffectCard({ effect }: { effect: ItemEffect }) {
  if (effect.kind === 'passive-spell') {
    return (
      <li className="flex items-start gap-3 rounded-sm border border-arcane-500/40 bg-ink-800/40 p-3">
        {effect.spellImg ? (
          <img
            src={effect.spellImg}
            alt=""
            className="h-10 w-10 shrink-0 object-contain rounded-sm border border-arcane-500/40 bg-ink-900/60"
          />
        ) : (
          <div className="h-10 w-10 shrink-0 rounded-sm border border-arcane-500/30 bg-ink-900/60 flex items-center justify-center text-arcane-300">
            ✨
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              to={`/spells/${effect.spellId}`}
              className="font-display text-arcane-200 hover:text-arcane-100"
            >
              {effect.spellName ?? `Sort #${effect.spellId}`}
            </Link>
            <span className="chip border-arcane-500/40 text-arcane-400 text-[10px]">Passif</span>
          </div>
          {effect.spellDescription ? (
            <p className="mt-1 text-sm text-white/80 leading-snug">{effect.spellDescription}</p>
          ) : (
            <p className="mt-1 text-xs italic text-white/40">
              Description du sort non trouvée. Synchronise l'endpoint{' '}
              <span className="font-mono">spells</span> pour résoudre.
            </p>
          )}
        </div>
      </li>
    )
  }

  if (effect.kind === 'linked-item') {
    return (
      <li className="flex items-center gap-3 rounded-sm border border-gold-800/40 bg-ink-800/40 p-3">
        {effect.linkedItemImg ? (
          <img src={effect.linkedItemImg} alt="" className="h-8 w-8 shrink-0 object-contain" />
        ) : (
          <div className="h-8 w-8 shrink-0 rounded-sm bg-ink-900/60 border border-gold-800/40" />
        )}
        <Link
          to={`/items/${effect.linkedItemId}`}
          className="text-sm text-gold-200 hover:text-gold-100"
        >
          {effect.linkedItemName ?? `Item #${effect.linkedItemId}`}
        </Link>
      </li>
    )
  }

  // meta-text
  return (
    <li className="rounded-sm border border-arcane-500/20 bg-ink-800/30 px-3 py-2 text-sm text-white/75 italic">
      {effect.kind === 'meta-text' ? effect.rendered : ''}
    </li>
  )
}
