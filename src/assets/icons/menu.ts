// Icônes de menu Dofus — utilisées pour la navigation et les placeholders.

import menuAchievements from '../img/menu_achievements.png'
import menuBreeds from '../img/menu_breeds.png'
import menuChallenges from '../img/menu_challenges.png'
import menuDungeons from '../img/menu_dungeons.png'
import menuHavenbags from '../img/menu_havenbags.png'
import menuItems from '../img/menu_items.png'
import menuItemSets from '../img/menu_itemsets.png'
import menuMonsters from '../img/menu_monsters.png'
import menuQuests from '../img/menu_quests.png'
import menuStuffs from '../img/menu_stuffs.png'
import menuTools from '../img/menu_tools.png'
import menuWorldmap from '../img/menu_worldmap.png'

export const MENU_ICONS = {
  achievements: menuAchievements,
  breeds: menuBreeds,
  challenges: menuChallenges,
  dungeons: menuDungeons,
  havenbags: menuHavenbags,
  items: menuItems,
  itemsets: menuItemSets,
  monsters: menuMonsters,
  quests: menuQuests,
  stuffs: menuStuffs,
  tools: menuTools,
  worldmap: menuWorldmap,
} as const

export type MenuIconKey = keyof typeof MENU_ICONS
