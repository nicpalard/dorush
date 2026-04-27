// Mini-vignette d'un monstre — image carrée + bordure ambre + hover card avec
// stats du monstre. Lien direct vers la page bestiaire.
//
// Utilisé partout où on liste des monstres en preview (donjons, farm area, etc.)

import { Link } from 'react-router-dom'
import type { Monster } from '@/db/schema'
import { useMonsterImageUrl } from '@/features/monsters/image'
import { MonsterHoverCard } from './MonsterTooltip'

export function MonsterThumb({
  monster,
  size = 'sm',
  showRace = false,
  showBadges = false,
}: {
  monster: Monster
  /** sm = 28px, md = 40px, lg = 52px, xl = 64px. */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  showRace?: boolean
  showBadges?: boolean
}) {
  const url = useMonsterImageUrl(monster.id, monster.img)
  const sizeCls =
    size === 'xl' ? 'h-16 w-16'
      : size === 'lg' ? 'h-[52px] w-[52px]'
      : size === 'md' ? 'h-10 w-10'
      : 'h-7 w-7'
  return (
    <MonsterHoverCard monster={monster} showRace={showRace} showBadges={showBadges}>
      <Link
        to={`/bestiary/${monster.id}`}
        onClick={(e) => e.stopPropagation()}
        className={`block ${sizeCls} rounded-sm overflow-hidden border border-amber-500/30 hover:border-amber-300 bg-ink-900/60 transition-colors`}
      >
        {url ? (
          <img
            src={url}
            alt={monster.name ?? ''}
            className="h-full w-full object-contain"
            loading="lazy"
          />
        ) : null}
      </Link>
    </MonsterHoverCard>
  )
}
