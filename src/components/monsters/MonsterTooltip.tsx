// Tooltip riche pour un monstre — calque le bloc "boss" de la carte donjon :
// colonne stats à gauche (HP/PA/PM avec borne min→max), sprite centré, colonne
// résistances à droite, header nom + zone(s).
//
// `MonsterHoverCard` enveloppe n'importe quel enfant et affiche le tooltip via
// portal au survol, positionné près du curseur — même pattern que ItemHoverCard.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Monster, MonsterGrade } from '@/db/schema'
import { useMonsterImageUrl } from '@/features/monsters/image'
import { useMonsterRace, useSubAreas } from '@/features/resolvers/hooks'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { analyzeMonsterElements } from '@/features/dungeons/bestElement'
import { MonsterElementHint } from '@/components/monsters/MonsterElementHint'

export interface MonsterTooltipProps {
  monster: Monster
  /** Affiche un chip avec le nom de la race (fetch live). */
  showRace?: boolean
  /** Affiche les badges Boss / Mini-boss / Quête. */
  showBadges?: boolean
}

/**
 * Layout commun (header + bloc stats/sprite/résistances) — pas de panel
 * extérieur, à imbriquer dans un container `relative` (Link, div…). Permet
 * de réutiliser ce visuel aussi bien dans le tooltip portal que dans une
 * carte de grille (bestiaire).
 */
export function MonsterCardContent({
  monster,
  showRace = false,
  showBadges = false,
}: MonsterTooltipProps) {
  const imgUrl = useMonsterImageUrl(monster.id, monster.img)
  const subareas = useSubAreas(monster.subareaIds)
  const race = useMonsterRace(showRace ? monster.raceId : undefined)
  const grades = monster.grades ?? []
  const refGrade: MonsterGrade | undefined = grades[grades.length - 1]

  const gradeLevels = grades.map((g) => g.level).filter((l) => l > 0)
  const levelMin = gradeLevels.length > 0 ? Math.min(...gradeLevels) : monster.levelMin
  const levelMax = gradeLevels.length > 0 ? Math.max(...gradeLevels) : monster.levelMax
  const levelLabel =
    levelMin != null && levelMax != null && levelMin !== levelMax
      ? `${levelMin}-${levelMax}`
      : (levelMin ?? levelMax)

  const zoneLabel = (subareas ?? [])
    .map((s) => s.name)
    .filter(Boolean)
    .join(' · ')

  const badges = showBadges ? collectBadges(monster) : []
  const elementAnalysis = useMemo(() => analyzeMonsterElements(monster), [monster])

  return (
    <>
      {/* Badge niveau coin haut-gauche, comme sur la carte donjon. */}
      {levelLabel != null && (
        <div className="absolute top-2 left-2 z-20 text-[10px] uppercase tracking-wider text-white/60">
          Lv. {levelLabel}
        </div>
      )}
      {/* Hint élément favori coin haut-droit. */}
      <MonsterElementHint
        analysis={elementAnalysis}
        className="absolute top-2 right-2 z-20"
      />
      <div className="relative z-10 flex flex-col">
        <header className="px-5 pt-8 pb-2 text-center">
          <h2 className="font-display text-base font-bold text-amber-300 tracking-wide uppercase truncate">
            {monster.name ?? `Monstre #${monster.id}`}
          </h2>
          {(badges.length > 0 || race?.name) && (
            <div className="mt-1.5 flex items-center justify-center gap-1.5 flex-wrap">
              {badges.map((b) => (
                <span
                  key={b.label}
                  className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${b.cls}`}
                >
                  {b.label}
                </span>
              ))}
              {race?.name && (
                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border border-arcane-500/50 text-arcane-300/90 truncate max-w-[180px]">
                  {race.name}
                </span>
              )}
            </div>
          )}
          {zoneLabel && (
            <p className="mt-1.5 text-[11px] text-white/60 truncate">{zoneLabel}</p>
          )}
        </header>

        <div className="relative px-5 pt-4 pb-3 min-h-44 flex items-start justify-between gap-3">
          {imgUrl && (
            <img
              aria-hidden
              src={imgUrl}
              alt=""
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-44 w-auto object-contain opacity-90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] pointer-events-none"
            />
          )}
          <div className="space-y-2 shrink-0 relative">
            <GradeStatColumn charId={11} grades={grades} pick={(g) => g.lifePoints} />
            <GradeStatColumn charId={1} grades={grades} pick={(g) => g.actionPoints} />
            <GradeStatColumn charId={23} grades={grades} pick={(g) => g.movementPoints} />
          </div>
          {refGrade && (
            <dl className="space-y-0.5 text-xs shrink-0 relative">
              <ResRow charId={37} value={refGrade.neutralResistance} />
              <ResRow charId={33} value={refGrade.earthResistance} />
              <ResRow charId={34} value={refGrade.fireResistance} />
              <ResRow charId={35} value={refGrade.waterResistance} />
              <ResRow charId={36} value={refGrade.airResistance} />
            </dl>
          )}
        </div>
      </div>
    </>
  )
}

export function MonsterTooltip({
  monster,
  showRace = false,
  showBadges = false,
}: MonsterTooltipProps) {
  return (
    <div className="panel-parchment relative w-[320px] overflow-hidden">
      <MonsterCardContent monster={monster} showRace={showRace} showBadges={showBadges} />
    </div>
  )
}

function collectBadges(m: Monster): { label: string; cls: string }[] {
  const out: { label: string; cls: string }[] = []
  if (m.isBoss) out.push({ label: 'Boss', cls: 'border-blood-500/60 text-blood-300' })
  if (m.isMiniBoss) out.push({ label: 'Mini-boss', cls: 'border-amber-500/60 text-amber-300' })
  if (m.isQuestMonster) out.push({ label: 'Quête', cls: 'border-moss-500/60 text-moss-300' })
  return out
}

function GradeStatColumn({
  charId,
  grades,
  pick,
}: {
  charId: number
  grades: MonsterGrade[]
  pick: (g: MonsterGrade) => number | undefined
}) {
  const icon = getCharacteristicIcon(charId)
  if (grades.length === 0) return null
  const firstVal = pick(grades[0])
  const lastVal = pick(grades[grades.length - 1])
  if (firstVal == null && lastVal == null) return null
  const rows =
    grades.length === 1 || firstVal === lastVal ? [firstVal ?? lastVal] : [firstVal, lastVal]
  return (
    <div className="flex items-center gap-2">
      {icon && <img src={icon} alt="" className="h-5 w-5 object-contain shrink-0" />}
      <div className="flex items-baseline gap-1.5 text-[13px]">
        {rows.map((v, i) => (
          <span key={i} className="flex items-baseline gap-1.5">
            {i > 0 && <span className="text-[11px] text-white/40">à</span>}
            <span className="tabular-nums font-semibold text-white">{v}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function ResRow({ charId, value }: { charId: number; value: number | undefined }) {
  const icon = getCharacteristicIcon(charId)
  if (value == null) return null
  const cls = value < 0 ? 'text-red-500' : value >= 50 ? 'text-moss-300' : 'text-white'
  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className={`tabular-nums font-semibold ${cls}`}>{value}%</span>
      {icon && <img src={icon} alt="" className="h-[18px] w-[18px] object-contain shrink-0" />}
    </div>
  )
}

/**
 * Wrapper hover : enveloppe un enfant et affiche le tooltip monstre en portal
 * au survol, positionné près du curseur, recalé pour rester dans le viewport.
 */
export function MonsterHoverCard({
  monster,
  children,
  disabled,
  showRace,
  showBadges,
}: {
  monster: Monster | undefined
  children: React.ReactNode
  disabled?: boolean
  showRace?: boolean
  showBadges?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const triggerRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onScroll = () => setOpen(false)
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [open])

  if (disabled || !monster) return <>{children}</>

  const updatePos = (clientX: number, clientY: number) => {
    const tooltipW = 320
    const tooltipH = 280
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
      {open &&
        createPortal(
          <div
            className="fixed z-[100] pointer-events-none animate-fade-in-up"
            style={{ left: pos.x, top: pos.y }}
          >
            <MonsterTooltip monster={monster} showRace={showRace} showBadges={showBadges} />
          </div>,
          document.body,
        )}
    </>
  )
}
