import { useMemo, useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item } from '@/db/schema'
import {
  ELEMENT_ID_TO_KEY,
  extractLinkedItemIds,
  extractPassiveSpellIds,
  resolveItemEffects,
  type ItemEffect,
  type RawItemEffect,
} from '@/features/items/effects'
import { parseWeaponZone, zoneLabel } from '@/features/items/weaponZone'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { getElementIcon } from '@/assets/icons/elements'
import { useReadableCriterion } from '@/features/criterions/useReadableCriterion'
import { ReadableCriterion } from '@/components/debug/ReadableCriterion'

/**
 * Bloc d'info visuel façon tooltip DofusDB : titre + niveau, liste d'effets
 * avec icônes + ranges (ex "301 à 400 Vitalité"), nom de panoplie, catégorie,
 * poids, prix, description.
 */
export function ItemTooltip({ item }: { item: Item }) {
  const raw = item.raw as Record<string, unknown>
  // On préfère `possibleEffects` à `effects` : DofusDB filtre les passifs et les
  // refs méta de `effects[]` côté serveur, alors qu'ils sont dans `possibleEffects[]`.
  const rawEffects =
    (raw.possibleEffects as RawItemEffect[] | undefined) ??
    (raw.effects as RawItemEffect[] | undefined) ??
    []
  const criterions = (raw.criterions as string | undefined) ?? ''
  const criterionsTarget = (raw.criterionsTarget as string | undefined) ?? ''

  const effectsRef = useLiveQuery(() => db.effects.toArray(), [], [])
  const charsRef = useLiveQuery(() => db.characteristics.toArray(), [], [])
  const itemSet = useLiveQuery(
    () => (item.itemSetId != null ? db.itemSets.get(item.itemSetId) : undefined),
    [item.itemSetId],
  )

  // Résolution des références pour les méta-effets (passifs-sorts, linked-items).
  // On charge uniquement les IDs effectivement référencés par cet item.
  const passiveSpellIds = useMemo(() => extractPassiveSpellIds(rawEffects), [rawEffects])
  const linkedItemIds = useMemo(() => extractLinkedItemIds(rawEffects), [rawEffects])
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

  const effectsById = useMemo(
    () => new Map((effectsRef ?? []).map((e) => [e.id, e])),
    [effectsRef],
  )
  const charsById = useMemo(
    () => new Map((charsRef ?? []).map((c) => [c.id, c])),
    [charsRef],
  )
  const spellsById = useMemo(
    () => new Map((passiveSpells ?? []).map((s) => [s.id, s])),
    [passiveSpells],
  )
  const linkedItemsById = useMemo(
    () => new Map((linkedItems ?? []).map((i) => [i.id, i])),
    [linkedItems],
  )
  const resolved: ItemEffect[] = useMemo(
    () =>
      resolveItemEffects(rawEffects, {
        effectsById,
        characteristicsById: charsById,
        spellsById,
        itemsById: linkedItemsById,
      }).filter((e) => {
        // Masque les stats à ±0 (placeholders). Laisse passer les passifs/refs.
        if (e.kind === 'stat') return e.numericValue !== 0
        return true
      }),
    [rawEffects, effectsById, charsById, spellsById, linkedItemsById],
  )

  // Séparation par kind pour le rendu.
  const statEffects = resolved.filter((e) => e.kind === 'stat') as Array<
    Extract<ItemEffect, { kind: 'stat' }>
  >
  const weaponDamageEffects = resolved.filter(
    (e): e is Extract<ItemEffect, { kind: 'weapon-damage' }> => e.kind === 'weapon-damage',
  )
  const weaponHitEffects = resolved.filter(
    (e): e is Extract<ItemEffect, { kind: 'weapon-hit-effect' }> => e.kind === 'weapon-hit-effect',
  )
  const specialEffects = resolved.filter(
    (e) => e.kind !== 'stat' && e.kind !== 'weapon-damage' && e.kind !== 'weapon-hit-effect',
  )

  // Pour une arme : bloc "Attaque" en tête (PA + portée + zone + dégâts).
  const apCost = raw.apCost as number | undefined
  const minRange = raw.minRange as number | undefined
  const maxRange = raw.range as number | undefined
  const isWeapon = apCost != null && apCost > 0
  const rawType = raw.type as Record<string, unknown> | undefined
  const parsedZone = parseWeaponZone(rawType?.rawZone as string | undefined)
  const zoneText = zoneLabel(parsedZone)
  const rangeText =
    minRange != null && maxRange != null
      ? minRange === maxRange
        ? String(minRange)
        : `${minRange}-${maxRange}`
      : undefined

  return (
    <div className="w-[320px] rounded-sm border border-arcane-500/40 bg-ink-900/95 backdrop-blur-sm shadow-xl p-4 text-sm">
      {/* Titre + icône */}
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-display font-bold text-white text-base leading-tight">
            {item.name ?? `Item #${item.id}`}
          </div>
          <div className="text-white/60 text-xs mt-0.5">
            Niveau {item.level ?? '?'}
          </div>
        </div>
        {item.img && (
          <div className="h-14 w-14 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/30 flex items-center justify-center">
            <img src={item.img} alt="" className="w-full h-full object-contain" />
          </div>
        )}
      </div>

      {/* Bloc "Attaque" pour les armes : ligne de stats techniques (PA /
          portée / zone) + dégâts élémentaires. Placé en premier parce que
          c'est l'identité d'une arme — les bonus viennent après. */}
      {isWeapon && (
        <div className="mt-3 rounded-sm border border-blood-500/30 bg-blood-900/15 px-3 py-2 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono uppercase tracking-wider text-blood-200">
            {apCost != null && <span>{apCost} PA</span>}
            {rangeText && <span>Portée {rangeText}</span>}
            <span>{zoneText}</span>
          </div>
          {weaponDamageEffects.length > 0 && (
            <ul className="space-y-0.5">
              {weaponDamageEffects.map((e, i) => {
                const elKey =
                  e.elementId >= 0 ? ELEMENT_ID_TO_KEY[e.elementId] : undefined
                const icon = elKey ? getElementIcon(elKey) : undefined
                return (
                  <li
                    key={`d-${i}`}
                    className="flex items-center gap-2 text-[13px] font-semibold text-blood-100"
                  >
                    {icon ? (
                      <img src={icon} alt="" className="h-4 w-4 shrink-0 object-contain" />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-sm bg-blood-900/40 border border-blood-500/30" />
                    )}
                    <span>{e.rendered}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {weaponHitEffects.length > 0 && (
            <ul className="space-y-0.5">
              {weaponHitEffects.map((e, i) => (
                <li
                  key={`h-${i}`}
                  className={`flex items-center gap-2 text-[12px] ${
                    e.isPositive ? 'text-moss-300' : 'text-blood-400 font-semibold'
                  }`}
                >
                  {getCharacteristicIcon(e.characteristicId) ? (
                    <img
                      src={getCharacteristicIcon(e.characteristicId)}
                      alt=""
                      className="h-4 w-4 shrink-0 object-contain"
                    />
                  ) : (
                    <span className="h-4 w-4 shrink-0 rounded-sm bg-ink-800 border border-arcane-500/30" />
                  )}
                  <span>{e.rendered}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Effets — PA/PM/Invocations/Portée mis en avant, ce sont les stats
          rares qui font le stuff et qu'on ne veut pas rater d'un coup d'œil. */}
      {statEffects.length > 0 && (
        <div className="mt-3">
          <div className="text-white font-semibold text-[13px] mb-1.5">Effets</div>
          <ul className="space-y-1">
            {statEffects.map((e, i) => {
              const icon = getCharacteristicIcon(e.characteristicId)
              const isKeyStat =
                e.characteristicId === 1  || // PA
                e.characteristicId === 23 || // PM
                e.characteristicId === 26 || // Invocations
                e.characteristicId === 19    // Portée
              return (
                <li
                  key={i}
                  className={`flex items-center gap-2 text-[13px] ${
                    isKeyStat
                      ? 'font-bold text-gold-200'
                      : e.isPositive
                        ? 'text-white/90'
                        : 'text-blood-400 font-semibold'
                  }`}
                >
                  {icon ? (
                    <img src={icon} alt="" className="h-4 w-4 shrink-0 object-contain" />
                  ) : (
                    <span className="h-4 w-4 shrink-0 rounded-sm bg-ink-800 border border-arcane-500/30" />
                  )}
                  <span>{e.rendered}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {/* Passifs / effets spéciaux — sorts conférés, items liés, refs méta.
          Rendu séparé parce qu'ils ne sont pas comparables aux stats et qu'on
          veut les mettre en valeur (souvent l'effet signature de l'item). */}
      {specialEffects.length > 0 && (
        <div className="mt-3 pt-3 border-t border-arcane-500/20">
          <div className="text-arcane-300 font-semibold text-[13px] mb-1.5 flex items-center gap-1.5">
            <span>✨</span>Effets spéciaux
          </div>
          <ul className="space-y-1.5">
            {specialEffects.map((e, i) => (
              <SpecialEffectRow key={i} effect={e} />
            ))}
          </ul>
        </div>
      )}

      {/* Panoplie */}
      {itemSet && (
        <div className="mt-3 text-gold-300 font-display text-[13px]">
          {itemSet.name}
        </div>
      )}

      {/* Conditions d'équipement */}
      {(criterions.trim() || criterionsTarget.trim()) && (
        <div className="mt-3 pt-3 border-t border-arcane-500/20">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-gold-400 mb-2">
            Conditions
          </div>
          <ul className="space-y-1.5">
            {criterions.trim() && (
              <CriterionItem
                kind="usage"
                criterion={criterions}
              />
            )}
            {criterionsTarget.trim() && (
              <CriterionItem
                kind="target"
                criterion={criterionsTarget}
              />
            )}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * Une ligne de condition dans le tooltip. Rendu compact avec :
 *   - une barre verticale colorée à gauche (orange = usage, bleu = cible)
 *   - un mini label "usage" / "cible"
 *   - les tokens lisibles à droite
 * Pas de cadre complet, ça allège le tooltip.
 */
function CriterionItem({
  kind,
  criterion,
}: {
  kind: 'usage' | 'target'
  criterion: string
}) {
  const tokens = useReadableCriterion(criterion.trim() || null)
  const accent =
    kind === 'usage'
      ? 'border-blood-500/70'
      : 'border-arcane-500/70'

  return (
    <li className={`border-l-2 pl-2.5 py-0.5 ${accent}`}>
      <span className="text-[12px] leading-snug text-white/85">
        {tokens != null ? (
          <ReadableCriterion tokens={tokens} />
        ) : (
          <span className="italic opacity-60 font-mono">{criterion}</span>
        )}
      </span>
    </li>
  )
}

/**
 * Rendu d'une ligne "effet spécial" (passif, item lié, méta-texte).
 * Discrimine sur `effect.kind` — chaque kind a sa propre mise en forme :
 *   - passive-spell : icône du sort + nom en titre, description en body
 *   - linked-item   : icône de l'item + nom (ex: clé de donjon)
 *   - meta-text     : juste le texte rendu via template
 *
 * Si la réf n'est pas résolue (spell/item pas encore sync ou absent), on
 * affiche un fallback textuel avec l'ID plutôt que rien — on préfère rater
 * l'icône que perdre l'info.
 */
function SpecialEffectRow({ effect }: { effect: ItemEffect }) {
  if (effect.kind === 'passive-spell') {
    return (
      <li className="flex items-start gap-2 text-[12px] leading-snug">
        {effect.spellImg ? (
          <img
            src={effect.spellImg}
            alt=""
            className="h-6 w-6 shrink-0 object-contain rounded-sm border border-arcane-500/30 bg-ink-800/50"
          />
        ) : (
          <span className="h-6 w-6 shrink-0 rounded-sm bg-ink-800 border border-arcane-500/30 flex items-center justify-center text-[10px] text-arcane-300">
            ✨
          </span>
        )}
        <div className="min-w-0">
          <div className="font-semibold text-arcane-200">
            {effect.spellName ?? `Sort #${effect.spellId}`}
          </div>
          {effect.spellDescription && (
            <div className="text-white/75">{effect.spellDescription}</div>
          )}
        </div>
      </li>
    )
  }

  if (effect.kind === 'linked-item') {
    return (
      <li className="flex items-center gap-2 text-[12px]">
        {effect.linkedItemImg ? (
          <img
            src={effect.linkedItemImg}
            alt=""
            className="h-5 w-5 shrink-0 object-contain"
          />
        ) : (
          <span className="h-5 w-5 shrink-0 rounded-sm bg-ink-800 border border-arcane-500/30" />
        )}
        <span className="text-white/85">
          {effect.linkedItemName ?? `Item #${effect.linkedItemId}`}
        </span>
      </li>
    )
  }

  // meta-text (ou fallback)
  return (
    <li className="text-[12px] text-white/70 italic">
      {effect.kind === 'meta-text' ? effect.rendered : ''}
    </li>
  )
}

/**
 * Wrapper hover : enveloppe n'importe quel enfant et affiche le tooltip
 * d'item en portal au-dessus. Le tooltip est positionné près du curseur,
 * recalé pour rester dans le viewport.
 */
export function ItemHoverCard({
  itemId,
  children,
  disabled,
}: {
  itemId: number | null | undefined
  children: React.ReactNode
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const triggerRef = useRef<HTMLSpanElement>(null)

  const item = useLiveQuery(
    () => (itemId != null ? db.items.get(itemId) : undefined),
    [itemId],
  )

  useEffect(() => {
    if (!open) return
    const onScroll = () => setOpen(false)
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [open])

  if (disabled || itemId == null) return <>{children}</>

  const updatePos = (clientX: number, clientY: number) => {
    // Décalage à droite du curseur, recalé si ça déborde.
    const tooltipW = 340
    const tooltipH = 400 // estim, recadré en CSS max-h
    let x = clientX + 16
    let y = clientY + 16
    if (x + tooltipW > window.innerWidth) x = clientX - tooltipW - 16
    if (y + tooltipH > window.innerHeight) y = Math.max(8, window.innerHeight - tooltipH - 8)
    setPos({ x, y })
  }

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={(e) => {
          updatePos(e.clientX, e.clientY)
          setOpen(true)
        }}
        onMouseMove={(e) => {
          if (open) updatePos(e.clientX, e.clientY)
        }}
        onMouseLeave={() => setOpen(false)}
        className="contents"
      >
        {children}
      </span>
      {open && item &&
        createPortal(
          <div
            className="fixed z-[100] pointer-events-none animate-fade-in-up"
            style={{ left: pos.x, top: pos.y }}
          >
            <ItemTooltip item={item} />
          </div>,
          document.body,
        )}
    </>
  )
}
