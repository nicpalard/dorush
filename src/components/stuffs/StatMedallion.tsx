/**
 * Bloc de stat façon Dofus profile : icône PNG DofusDB à gauche (chunky, avec
 * drop-shadow pour donner de la profondeur), nombre en gros à droite, label
 * petit en dessous. Pas d'overlay, pas de halo — les icônes officielles
 * portent déjà leur couleur et leur forme.
 */

import { getCharacteristicIcon } from '@/assets/icons/characteristics'

type Size = 'sm' | 'md'

export function HeroHp({ value, size = 'md' }: { value: number; size?: Size }) {
  return (
    <HeroStat
      value={value.toLocaleString('fr-FR')}
      charId={11}
      label="PV"
      size={size}
    />
  )
}

export function HeroMedallion({
  value,
  charId,
  cap,
  label,
  size = 'md',
}: {
  value: number
  charId: number
  cap?: number
  label: string
  size?: Size
}) {
  const overCap = cap != null && value > cap
  return (
    <HeroStat
      value={value}
      charId={charId}
      label={label}
      size={size}
      overCap={overCap}
      capValue={cap}
    />
  )
}

/** Base commune : icône + nombre + label, côte à côte. */
function HeroStat({
  value,
  charId,
  label,
  size,
  overCap,
  capValue,
}: {
  value: number | string
  charId: number
  label: string
  size: Size
  overCap?: boolean
  capValue?: number
}) {
  const icon = getCharacteristicIcon(charId)
  const iconDim = size === 'sm' ? 'h-8 w-8' : 'h-11 w-11'
  const numText = size === 'sm' ? 'text-base' : 'text-2xl'
  const labelText = size === 'sm' ? 'text-[8px]' : 'text-[9px]'

  return (
    <div
      className={`flex items-center ${size === 'sm' ? 'gap-2' : 'gap-2.5'}`}
      title={overCap ? `Cap Dofus : ${capValue}` : undefined}
    >
      <div className="relative shrink-0">
        {icon && (
          <img
            src={icon}
            alt=""
            className={`${iconDim} object-contain`}
            style={{ filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.6))' }}
          />
        )}
        {overCap && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 rounded-full bg-blood-500 text-white text-[9px] font-bold shadow-lg ring-2 ring-ink-900">
            ⚠
          </span>
        )}
      </div>
      <div className="leading-tight">
        <div
          className={`font-display font-black text-white tabular-nums ${numText} ${
            overCap ? 'text-blood-300' : ''
          }`}
          style={{ textShadow: '0 2px 3px rgba(0,0,0,0.75)' }}
        >
          {value}
        </div>
        <div className={`${labelText} font-mono uppercase tracking-[0.15em] text-white/50`}>
          {label}
        </div>
      </div>
    </div>
  )
}
