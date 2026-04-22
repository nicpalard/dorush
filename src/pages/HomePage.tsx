import { Link } from 'react-router-dom'
import { useSyncSummary } from '@/features/sync/useSyncSummary'
import { Lightning } from '@/components/ornaments/Lightning'

export function HomePage() {
  const summary = useSyncSummary()

  return (
    <div className="space-y-10">
      <section className="relative">
        {/* Éclairs ornementaux aux 4 coins, façon card CASHPRIZE */}
        <Lightning className="absolute -top-4 -left-4 h-24 w-24 opacity-80 pointer-events-none" />
        <Lightning className="absolute -top-4 -right-4 h-24 w-24 opacity-80 pointer-events-none" flipH />
        <Lightning className="absolute -bottom-4 -left-4 h-20 w-20 opacity-70 pointer-events-none" flipV />
        <Lightning className="absolute -bottom-4 -right-4 h-20 w-20 opacity-70 pointer-events-none" flipH flipV />

        <div className="panel-hero p-10">
          <div className="aurora-hero" />
          <div className="relative z-10 max-w-3xl">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-300">
              Forge de rush · v0.1
            </p>
            <h1 className="heading-dofus mt-2 text-5xl leading-tight">
              Planifie tes rushs,<br />domine le Monde des Douze.
            </h1>
            <p className="mt-5 text-white/85 max-w-xl">
              Conçois tes routes, annote chaque étape avec images, vidéos et liens, et garde toute la
              data Dofus sous la main — monstres, donjons, items, sorts. Tout local. Tout à toi.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/routes" className="btn-gold">⚔ Ouvrir mes routes</Link>
              <Link to="/sync" className="btn-ghost">🔄 Synchroniser la data</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-4">
        <StatCard label="Monstres" value={summary.monsters} to="/bestiary" />
        <StatCard label="Donjons" value={summary.dungeons} to="/dungeons" />
        <StatCard label="Items" value={summary.items} to="/items" />
        <StatCard label="Routes" value={summary.routes} to="/routes" accent="blood" />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <ActionTile
          to="/routes"
          title="Designer une route"
          desc="Crée une séquence d'étapes, réorganise-les au drag & drop, associe un visuel et un objectif à chacune."
          icon="🗺"
        />
        <ActionTile
          to="/bestiary"
          title="Explorer le bestiaire"
          desc="Stats, résistances, sorts, loots, zones. Filtre par niveau, boss ou sous-zone."
          icon="🐉"
        />
        <ActionTile
          to="/dungeons"
          title="Fiches de donjons"
          desc="Composition, niveau optimal, et tes propres notes vidéo pour chaque boss."
          icon="🏰"
        />
      </section>
    </div>
  )
}

function StatCard({
  label,
  value,
  to,
  accent = 'gold',
}: {
  label: string
  value: number | string
  to: string
  accent?: 'gold' | 'blood'
}) {
  const ring = accent === 'blood' ? 'hover:shadow-glow-blood' : 'hover:shadow-glow'
  return (
    <Link
      to={to}
      className={`panel-parchment p-5 transition-shadow ${ring}`}
    >
      <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-gold-300/70">
        {label}
      </div>
      <div className="mt-2 font-display text-4xl text-gold-100">
        {typeof value === 'number' ? value.toLocaleString('fr-FR') : value}
      </div>
    </Link>
  )
}

function ActionTile({
  to,
  title,
  desc,
  icon,
}: {
  to: string
  title: string
  desc: string
  icon: string
}) {
  return (
    <Link to={to} className="panel-parchment group block p-6 transition-shadow hover:shadow-glow">
      <div className="flex items-start gap-4">
        <div className="text-3xl">{icon}</div>
        <div>
          <h3 className="font-display uppercase tracking-wider text-gold-100 group-hover:text-gold-50">
            {title}
          </h3>
          <p className="mt-1 text-sm text-gold-200/70">{desc}</p>
        </div>
      </div>
    </Link>
  )
}
