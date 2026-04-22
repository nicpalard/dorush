import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { RawButton } from '@/components/debug/RawButton'

export function ClassesPage() {
  const breeds = useLiveQuery(() => db.breeds.orderBy('id').toArray(), [], [])

  return (
    <div className="space-y-6">
      <header>
        <h1 className="heading-dofus text-3xl">Classes</h1>
        <p className="text-sm text-gold-200/70 mt-1">
          {(breeds ?? []).length} classes jouables ·{' '}
          <Link to="/sync" className="underline">synchroniser</Link>
        </p>
      </header>

      {(breeds ?? []).length === 0 ? (
        <div className="panel-parchment p-10 text-center text-gold-200/70">
          Aucune classe en base. Lance la sync sur <span className="font-mono">breeds</span>.
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {(breeds ?? []).map((b) => (
            <Link
              key={b.id}
              to={`/classes/${b.id}`}
              className="panel-parchment group p-4 hover:shadow-glow transition-shadow text-center relative"
            >
              <RawButton
                title={b.name ?? `Classe #${b.id}`}
                subtitle={`breed #${b.id}`}
                data={b}
                size="xs"
                className="absolute top-2 right-2"
              />
              <div className="aspect-square rounded-sm overflow-hidden bg-ink-800 border border-gold-800/40 flex items-center justify-center mb-3">
                {b.img ? (
                  <img
                    src={b.img}
                    alt={b.name}
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                    loading="lazy"
                  />
                ) : (
                  <span className="text-5xl opacity-30">⚔</span>
                )}
              </div>
              <div className="font-display uppercase tracking-wider text-gold-100">
                {b.name ?? `#${b.id}`}
              </div>
              {b.breedSpellsId && (
                <div className="text-xs text-gold-300/60 font-mono mt-1">
                  {b.breedSpellsId.length} sorts
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
