import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { HomePage } from '@/pages/HomePage'
import { BestiaryPage } from '@/pages/BestiaryPage'
import { MonsterDetailPage } from '@/pages/MonsterDetailPage'
import { DungeonsPage } from '@/pages/DungeonsPage'
import { DungeonDetailPage } from '@/pages/DungeonDetailPage'
import { ItemsPage } from '@/pages/ItemsPage'
import { ItemDetailPage } from '@/pages/ItemDetailPage'
import { ItemSetDetailPage } from '@/pages/ItemSetDetailPage'
import { ClassesPage } from '@/pages/ClassesPage'
import { ClassDetailPage } from '@/pages/ClassDetailPage'
import { AchievementsPage } from '@/pages/AchievementsPage'
import { AchievementDetailPage } from '@/pages/AchievementDetailPage'
import { SpellDetailPage } from '@/pages/SpellDetailPage'
import { RoutesPage } from '@/pages/RoutesPage'
import { RouteEditorPage } from '@/pages/RouteEditorPage'
import { SyncPage } from '@/pages/SyncPage'
import { StuffsPage } from '@/pages/StuffsPage'
import { StuffDetailPage } from '@/pages/StuffDetailPage'
import { XpExplorerPage } from '@/pages/XpExplorerPage'
import { SpellExplorerPage } from '@/pages/SpellExplorerPage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'bestiary', element: <BestiaryPage /> },
      { path: 'bestiary/:id', element: <MonsterDetailPage /> },
      { path: 'dungeons', element: <DungeonsPage /> },
      { path: 'dungeons/:id', element: <DungeonDetailPage /> },
      { path: 'items', element: <ItemsPage /> },
      { path: 'items/:id', element: <ItemDetailPage /> },
      { path: 'itemsets/:id', element: <ItemSetDetailPage /> },
      { path: 'classes', element: <ClassesPage /> },
      { path: 'classes/:id', element: <ClassDetailPage /> },
      { path: 'achievements', element: <AchievementsPage /> },
      { path: 'achievements/:id', element: <AchievementDetailPage /> },
      { path: 'spells/:id', element: <SpellDetailPage /> },
      { path: 'routes', element: <RoutesPage /> },
      { path: 'routes/:id', element: <RouteEditorPage /> },
      { path: 'stuffs', element: <StuffsPage /> },
      { path: 'stuffs/:id', element: <StuffDetailPage /> },
      { path: 'xp-explorer', element: <XpExplorerPage /> },
      { path: 'spell-explorer', element: <SpellExplorerPage /> },
      { path: 'sync', element: <SyncPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])
