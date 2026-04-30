import { NavLink, Outlet } from 'react-router-dom'
import { clsx } from '@/lib/clsx'
import { MENU_ICONS, type MenuIconKey } from '@/assets/icons/menu'
import { RawModal } from '@/components/debug/RawModal'
import { CharacterBadge } from '@/components/character/CharacterBadge'

interface NavItem {
  to: string
  label: string
  icon?: MenuIconKey
  end?: boolean
}

const navItems: NavItem[] = [
  { to: '/', label: 'Accueil', end: true, icon: 'worldmap' },
  { to: '/routes', label: 'Routes', icon: 'quests' },
  { to: '/bestiary', label: 'Bestiaire', icon: 'monsters' },
  { to: '/dungeons', label: 'Donjons', icon: 'dungeons' },
  { to: '/items', label: 'Items', icon: 'items' },
  { to: '/stuffs', label: 'Stuffs', icon: 'stuffs' },
  { to: '/xp-explorer', label: 'Farm XP', icon: 'challenges' },
  { to: '/spell-explorer', label: 'Sorts', icon: 'havenbags' },
  { to: '/classes', label: 'Classes', icon: 'breeds' },
  { to: '/achievements', label: 'Succès', icon: 'achievements' },
  { to: '/sync', label: 'Sync', icon: 'tools' },
]

export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-arcane-500/30 bg-ink-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-6 px-6 py-3">
          <a href="/" className="flex items-center gap-3 group">
            <EmblemDofus className="h-9 w-9 text-gold-400 transition-transform duration-300 group-hover:rotate-[8deg]" />
            <span className="heading-dofus text-xl leading-none">SpeedRush</span>
          </a>
          <nav className="flex items-center gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => clsx('nav-link flex items-center gap-2', isActive && 'is-active')}
              >
                {item.icon && (
                  <img src={MENU_ICONS[item.icon]} alt="" className="h-5 w-5 object-contain" />
                )}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <CharacterBadge />
            <span className="chip">v0.1</span>
          </div>
        </div>
        <div className="aurora-strip" />
      </header>
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-6 py-8 animate-fade-in-up">
        <Outlet />
      </main>
      <footer className="border-t border-arcane-500/20 py-4 text-center text-xs text-arcane-300/60 font-mono">
        forge locale · stockage IndexedDB · data DofusDB
      </footer>
      <RawModal />
    </div>
  )
}

function EmblemDofus({ className }: { className?: string }) {
  // Emblème stylisé : œuf de dofus avec lueur
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <radialGradient id="egg" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.95" />
          <stop offset="55%" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.1" />
        </radialGradient>
      </defs>
      <ellipse cx="20" cy="22" rx="12" ry="15" fill="url(#egg)" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 22 Q20 14 30 22" stroke="currentColor" strokeWidth="1" fill="none" opacity="0.5" />
      <path d="M10 26 Q20 18 30 26" stroke="currentColor" strokeWidth="1" fill="none" opacity="0.4" />
      <path d="M10 18 Q20 10 30 18" stroke="currentColor" strokeWidth="1" fill="none" opacity="0.4" />
      <circle cx="20" cy="22" r="2" fill="currentColor" />
    </svg>
  )
}
