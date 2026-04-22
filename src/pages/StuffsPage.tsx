import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { createStuff } from '@/features/stuffs/stuffActions'
import { SLOTS } from '@/features/stuffs/slots'
import { StuffCard } from '@/components/stuffs/StuffCard'

export function StuffsPage() {
  const stuffs = useLiveQuery(
    () => db.stuffs.orderBy('updatedAt').reverse().toArray(),
    [],
    [],
  )
  const [newName, setNewName] = useState('')
  const [newLevel, setNewLevel] = useState<string>('')
  const navigate = useNavigate()

  const handleCreate = async () => {
    const name = newName.trim() || 'Nouveau stuff'
    const parsedLevel = Number(newLevel)
    const id = await createStuff({
      name,
      targetLevel:
        Number.isFinite(parsedLevel) && parsedLevel > 0 ? parsedLevel : undefined,
    })
    setNewName('')
    setNewLevel('')
    navigate(`/stuffs/${id}`)
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="heading-dofus text-3xl">Mes stuffs</h1>
        <p className="text-sm text-gold-200/70 mt-1">
          {(stuffs ?? []).length} stuff(s) · stockés en local · {SLOTS.length} slots par stuff
        </p>
      </header>

      <div className="panel-parchment p-4 flex gap-3 items-center flex-wrap">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nom du stuff (ex: Full PA lvl 120)"
          className="flex-1 min-w-[240px] bg-ink-800 border border-gold-800/60 rounded-sm px-3 py-2 text-gold-50 placeholder:text-gold-300/40 focus:outline-none focus:border-gold-500"
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
        />
        <input
          value={newLevel}
          onChange={(e) => setNewLevel(e.target.value.replace(/[^\d]/g, ''))}
          placeholder="Lvl visé"
          className="w-24 bg-ink-800 border border-gold-800/60 rounded-sm px-3 py-2 text-gold-50 placeholder:text-gold-300/40 focus:outline-none focus:border-gold-500"
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
          inputMode="numeric"
        />
        <button className="btn-gold" onClick={handleCreate}>⚒ Créer</button>
      </div>

      {(stuffs ?? []).length === 0 ? (
        <div className="panel-parchment p-10 text-center text-gold-200/70">
          Pas encore de stuff. Crée ton premier au-dessus.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3">
          {(stuffs ?? []).map((s) => (
            <StuffCard key={s.id} stuff={s} withActions fallbackBreedId={1} />
          ))}
        </div>
      )}
    </div>
  )
}
