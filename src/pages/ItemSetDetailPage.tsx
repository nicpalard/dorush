import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { useItemSet, useItems } from '@/features/resolvers/hooks'
import { formatItemEffects, type RawItemEffect } from '@/features/items/effects'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { MENU_ICONS } from '@/assets/icons/menu'
import { RawButton } from '@/components/debug/RawButton'

export function ItemSetDetailPage() {
  const { id } = useParams()
  const setId = id ? Number(id) : NaN
  const itemSet = useItemSet(Number.isFinite(setId) ? setId : undefined)
  const items = useItems(itemSet?.itemIds)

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

  if (!Number.isFinite(setId)) return <p className="text-white/80">ID invalide.</p>
  if (itemSet === undefined) return <p className="text-white/80">Chargement…</p>
  if (!itemSet) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Panoplie introuvable.</p>
        <Link to="/sync" className="btn-ghost mt-4 inline-flex">Sync</Link>
      </div>
    )
  }

  const raw = itemSet.raw as Record<string, unknown>
  // DofusDB stocke `effects` en tableau 0-indexé où l'index i correspond au
  // bonus quand (i + 1) pièces du set sont équipées. L'index 0 (= 1 pièce)
  // est presque toujours vide car Dofus ne donne pas de bonus à 1 item.
  const rawEffects = (raw.effects as RawItemEffect[][] | undefined) ?? []
  const tiers = rawEffects
    .map((effs, index) => ({
      itemCount: index + 1,
      effects: formatItemEffects(effs, effectsById, charsById),
    }))
    .filter((t) => t.effects.length > 0)

  return (
    <div className="space-y-6">
      <Link to="/items" className="text-sm text-gold-300 hover:text-white">
        ← Retour aux items
      </Link>

      <header className="panel-parchment p-6 flex gap-6 items-center flex-wrap">
        <div className="w-24 h-24 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/40 flex items-center justify-center">
          {itemSet.img ? (
            <img src={itemSet.img} alt={itemSet.name} className="w-full h-full object-contain" />
          ) : (
            <img src={MENU_ICONS.itemsets} alt="" className="w-20 h-20 opacity-70" />
          )}
        </div>
        <div className="flex-1 min-w-[200px]">
          <div className="flex items-start gap-3">
            <h1 className="heading-dofus text-3xl flex-1">
              {itemSet.name ?? `Panoplie #${itemSet.id}`}
            </h1>
            <RawButton
              title={itemSet.name ?? `Panoplie #${itemSet.id}`}
              subtitle={`item-set #${itemSet.id}`}
              data={itemSet}
              size="md"
            />
          </div>
          <div className="mt-2 flex gap-2 flex-wrap">
            {itemSet.level != null && itemSet.level > 0 && (
              <span className="chip">Lv {itemSet.level}</span>
            )}
            <span className="chip">{(itemSet.itemIds ?? []).length} pièces</span>
            <span className="chip border-gold-500/50 text-gold-300">
              {tiers.length} palier{tiers.length > 1 ? 's' : ''} de bonus
            </span>
          </div>
        </div>
      </header>

      {items && items.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-white mb-4">
            Composition <span className="text-white/60 text-sm">({items.length})</span>
          </h2>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => (
              <Link
                key={item.id}
                to={`/items/${item.id}`}
                className="panel-parchment p-3 hover:shadow-glow transition-shadow"
              >
                <div className="aspect-square rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/30 flex items-center justify-center">
                  {item.img ? (
                    <img src={item.img} alt={item.name} className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-3xl opacity-30">🗡</span>
                  )}
                </div>
                <div className="mt-2">
                  <div className="font-display text-sm text-white truncate">{item.name}</div>
                  {item.level != null && item.level > 0 && (
                    <div className="text-[10px] font-mono text-white/60 mt-0.5">Lv {item.level}</div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {tiers.length > 0 && (
        <section className="panel-parchment p-6">
          <h2 className="font-display uppercase tracking-wider text-white mb-4">
            Bonus de panoplie
          </h2>
          <div className="space-y-4">
            {tiers.map((tier) => (
              <div
                key={tier.itemCount}
                className="rounded-sm border border-arcane-500/30 bg-ink-800/40 p-4"
              >
                <div className="font-display uppercase tracking-wider text-gold-300 text-sm mb-3">
                  {tier.itemCount} pièce{tier.itemCount > 1 ? 's' : ''} équipée{tier.itemCount > 1 ? 's' : ''}
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {tier.effects.map((e, i) => {
                    const icon = getCharacteristicIcon(e.characteristicId)
                    return (
                      <div
                        key={i}
                        className={`flex items-center gap-3 rounded-sm border px-3 py-2 ${
                          e.isPositive
                            ? 'border-moss-500/40 bg-ink-900/40'
                            : 'border-blood-500/60 bg-blood-900/25'
                        }`}
                      >
                        {icon ? (
                          <img src={icon} alt="" className="h-5 w-5 object-contain shrink-0" />
                        ) : (
                          <div className="h-5 w-5 rounded-sm bg-ink-900/60 border border-arcane-500/30 shrink-0" />
                        )}
                        <span
                          className={`flex-1 text-sm ${
                            e.isPositive ? 'text-moss-300' : 'text-blood-400 font-bold'
                          }`}
                        >
                          {e.rendered}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
