import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type RushRoute } from '@/db/schema'
import { createRoute, deleteRoute } from '@/features/routes/routeActions'

export function RoutesPage() {
  const routes = useLiveQuery(
    () => db.routes.orderBy('updatedAt').reverse().toArray(),
    [],
    [],
  )
  const [newName, setNewName] = useState('')
  const navigate = useNavigate()

  const handleCreate = async () => {
    const name = newName.trim() || 'Nouvelle route'
    const id = await createRoute({ name })
    setNewName('')
    navigate(`/routes/${id}`)
  }

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="heading-dofus text-3xl">Mes routes de rush</h1>
          <p className="text-sm text-gold-200/70 mt-1">
            {(routes ?? []).length} route(s) · tout est stocké en local
          </p>
        </div>
      </header>

      <div className="panel-parchment p-4 flex gap-3 items-center">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nom de la nouvelle route (ex: Rush 1-50 Incarnam → Astrub)"
          className="flex-1 bg-ink-800 border border-gold-800/60 rounded-sm px-3 py-2 text-gold-50 placeholder:text-gold-300/40 focus:outline-none focus:border-gold-500"
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
        />
        <button className="btn-gold" onClick={handleCreate}>⚔ Créer</button>
      </div>

      {(routes ?? []).length === 0 ? (
        <div className="panel-parchment p-10 text-center text-gold-200/70">
          Pas encore de route. Crée ta première au-dessus.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {(routes ?? []).map((r) => <RouteCard key={r.id} route={r} />)}
        </div>
      )}
    </div>
  )
}

function RouteCard({ route }: { route: RushRoute }) {
  const stepCount = useLiveQuery(
    () => db.steps.where('routeId').equals(route.id).count(),
    [route.id],
    0,
  ) ?? 0

  return (
    <div className="panel-parchment p-5 hover:shadow-glow transition-shadow group">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/routes/${route.id}`} className="flex-1 min-w-0">
          <div className="font-display text-lg text-gold-100 truncate group-hover:text-gold-50">
            {route.name}
          </div>
          {route.description && (
            <p className="text-sm text-gold-200/70 mt-1 line-clamp-2">{route.description}</p>
          )}
          <div className="mt-3 flex gap-2 flex-wrap">
            <span className="chip">{stepCount} étapes</span>
            {route.targetLevelStart != null && route.targetLevelEnd != null && (
              <span className="chip">Lv {route.targetLevelStart} → {route.targetLevelEnd}</span>
            )}
            {route.tags.map((t) => (
              <span key={t} className="chip border-arcane-500/60 text-arcane-400">{t}</span>
            ))}
          </div>
        </Link>
        <button
          className="text-gold-300/40 hover:text-blood-400 text-sm"
          onClick={() => {
            if (confirm(`Supprimer la route « ${route.name} » ?`)) deleteRoute(route.id)
          }}
          aria-label="Supprimer"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
