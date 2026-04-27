// Affiche les récompenses d'un succès (items + kamas + xp + titres/emotes).
// Les montants de kamas/XP sont calculés côté client depuis les ratios stockés,
// via les formules officielles extraites du frontend DofusDB (rewardFormulas.ts).

import { Link } from 'react-router-dom'
import { useAchievementRewards, useItems } from '@/features/resolvers/hooks'
import type { AchievementReward } from '@/db/schema'
import {
  computeKamasReward,
  computeXpReward,
  formatAmount,
} from '@/features/achievements/rewardFormulas'
import { ACHIEVEMENT_REFERENCE_LEVEL } from '@/features/character/settings'

export function AchievementRewards({
  achievementId,
  achievementLevel,
}: {
  achievementId: number
  achievementLevel?: number
}) {
  const rewards = useAchievementRewards(achievementId)

  const allItemIds = Array.from(
    new Set((rewards ?? []).flatMap((r) => r.itemsReward ?? [])),
  )
  const items = useItems(allItemIds)
  const itemsById = new Map((items ?? []).map((it) => [it.id, it]))

  if (!rewards || rewards.length === 0) return null

  return (
    <div className="space-y-2">
      {rewards.map((r, i) => (
        <RewardRow
          key={i}
          reward={r}
          itemsById={itemsById}
          achievementLevel={achievementLevel}
        />
      ))}
    </div>
  )
}

function RewardRow({
  reward,
  itemsById,
  achievementLevel,
}: {
  reward: AchievementReward
  itemsById: Map<number, import('@/db/schema').Item>
  achievementLevel?: number
}) {
  const itemIds = reward.itemsReward ?? []
  const quantities = reward.itemsQuantityReward ?? []
  const lvl = achievementLevel ?? 1
  const playerLevel = ACHIEVEMENT_REFERENCE_LEVEL

  const kamas =
    (reward.kamasRatio ?? 0) > 0
      ? computeKamasReward(
          reward.kamasScaleWithPlayerLevel ?? false,
          lvl,
          reward.kamasRatio ?? 0,
          1,
          playerLevel,
        )
      : 0
  const xp =
    (reward.experienceRatio ?? 0) > 0
      ? computeXpReward(playerLevel, lvl, reward.experienceRatio ?? 0)
      : 0

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-sm border border-arcane-500/30 bg-ink-800/40 p-2">
      {kamas > 0 && (
        <span
          className="chip border-amber-400/60 text-amber-300"
          title={
            reward.kamasScaleWithPlayerLevel
              ? `Scalé avec niveau joueur (×${reward.kamasRatio})`
              : `Ratio ×${reward.kamasRatio}`
          }
        >
          💰 {formatAmount(kamas)} kamas
        </span>
      )}
      {xp > 0 && (
        <span
          className="chip border-moss-500/60 text-moss-400"
          title={`Calculé pour lvl ${playerLevel} · ratio ×${reward.experienceRatio}`}
        >
          ✨ {formatAmount(xp)} XP
        </span>
      )}
      {(reward.guildPoints ?? 0) > 0 && (
        <span className="chip">🏰 {reward.guildPoints} pts guilde</span>
      )}
      {itemIds.map((itemId, idx) => {
        const item = itemsById.get(itemId)
        const qty = quantities[idx] ?? 1
        return (
          <Link
            key={itemId}
            to={`/items/${itemId}`}
            className="inline-flex items-center gap-1.5 rounded-sm border border-gold-500/40 bg-ink-900/60 px-2 py-1 hover:border-gold-400 hover:shadow-glow transition-all"
            onClick={(e) => e.stopPropagation()}
          >
            {item?.img ? (
              <img src={item.img} alt="" className="h-5 w-5 object-contain" />
            ) : (
              <span className="text-xs opacity-50">🗡</span>
            )}
            <span className="text-xs text-white truncate max-w-[180px]">
              {item?.name ?? `#${itemId}`}
            </span>
            {qty > 1 && (
              <span className="text-[10px] font-mono text-gold-300">×{qty}</span>
            )}
          </Link>
        )
      })}
      {(reward.titlesReward ?? []).length > 0 && (
        <span className="chip border-blood-500/60 text-blood-400">
          📜 {reward.titlesReward!.length} titre(s)
        </span>
      )}
      {(reward.emotesReward ?? []).length > 0 && (
        <span className="chip">😀 {reward.emotesReward!.length} emote(s)</span>
      )}
      {(reward.ornamentsReward ?? []).length > 0 && (
        <span className="chip border-arcane-500/60 text-arcane-400">
          🎗 {reward.ornamentsReward!.length} ornement(s)
        </span>
      )}
      {itemIds.length === 0 &&
        (reward.kamasRatio ?? 0) === 0 &&
        (reward.experienceRatio ?? 0) === 0 && (
          <span className="text-[10px] text-white/40 italic">Récompense sans contenu direct</span>
        )}
    </div>
  )
}
