import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Spell } from '@/db/schema'
import { useCharacterLevel } from '@/features/character/settings'

export function ClassDetailPage() {
  const { id } = useParams()
  const breedId = id ? Number(id) : NaN
  const breed = useLiveQuery(
    () => (Number.isFinite(breedId) ? db.breeds.get(breedId) : undefined),
    [breedId],
  )

  // Spell-variants de cette classe : chaque entry = [spell_standard, spell_variante]
  const variants = useLiveQuery(
    async () => {
      if (!Number.isFinite(breedId)) return []
      return db.spellVariants.where('breedId').equals(breedId).sortBy('id')
    },
    [breedId],
    [],
  )

  // Tous les sorts concernés (standards + variantes), résolus en une passe
  const allSpellIds = Array.from(
    new Set((variants ?? []).flatMap((v) => v.spellIds ?? [])),
  )
  const spellKey = allSpellIds.join(',')
  const spellsList = useLiveQuery(
    async () => {
      if (allSpellIds.length === 0) return []
      return db.spells.where('id').anyOf(allSpellIds).toArray()
    },
    [spellKey],
    [],
  )
  const spellsById = new Map((spellsList ?? []).map((s) => [s.id, s]))

  // Tous les minPlayerLevel triés par grade, par sort. Permet de rendre les
  // badges de grade par variante, indépendamment de la paire.
  const gradesBySpell = useLiveQuery(
    async () => {
      if (allSpellIds.length === 0) return new Map<number, number[]>()
      const gradeRows = await db.spellLevels
        .where('spellId')
        .anyOf(allSpellIds)
        .toArray()
      const map = new Map<number, Array<{ grade: number; lvl: number }>>()
      for (const g of gradeRows) {
        const sid = g.spellId
        if (sid == null) continue
        const grade = g.grade ?? 0
        const lvl = g.minPlayerLevel ?? 0
        if (!map.has(sid)) map.set(sid, [])
        map.get(sid)!.push({ grade, lvl })
      }
      // Trie + compacte en tableau de minPlayerLevel ordonnés par grade.
      const out = new Map<number, number[]>()
      for (const [sid, list] of map) {
        list.sort((a, b) => a.grade - b.grade)
        out.set(sid, list.map((x) => x.lvl))
      }
      return out
    },
    [spellKey],
    new Map<number, number[]>(),
  )

  const playerLevel = useCharacterLevel()

  // Tri des paires par niveau d'obtention (le plus bas entre standard et
  // variante, tous grades confondus). La paire reste liée.
  const sortedVariants = [...(variants ?? [])].sort((a, b) => {
    const minOf = (ids: number[] | undefined) => {
      if (!ids || ids.length === 0) return Number.POSITIVE_INFINITY
      let m = Number.POSITIVE_INFINITY
      for (const id of ids) {
        for (const l of gradesBySpell?.get(id) ?? []) {
          if (l < m) m = l
        }
      }
      return m
    }
    return minOf(a.spellIds) - minOf(b.spellIds)
  })

  if (!Number.isFinite(breedId)) return <p className="text-white/80">ID invalide.</p>
  if (breed === undefined) return <p className="text-white/80">Chargement…</p>
  if (!breed) {
    return (
      <div className="panel-parchment p-8 text-center">
        <p className="text-white">Classe introuvable.</p>
        <Link to="/sync" className="btn-ghost mt-4 inline-flex">Sync breeds</Link>
      </div>
    )
  }

  const hasVariantsData = (variants ?? []).length > 0

  return (
    <div className="space-y-6">
      <Link to="/classes" className="text-sm text-gold-300 hover:text-white">
        ← Retour aux classes
      </Link>

      <header className="panel-parchment p-6 flex gap-6 items-center">
        <div className="w-28 h-28 shrink-0 rounded-sm overflow-hidden bg-ink-800 border border-arcane-500/40 flex items-center justify-center">
          {breed.img ? (
            <img src={breed.img} alt={breed.name} className="w-full h-full object-contain" />
          ) : (
            <span className="text-5xl opacity-30">⚔</span>
          )}
        </div>
        <div>
          <h1 className="heading-dofus text-4xl">{breed.name}</h1>
          <div className="mt-2 flex gap-2 flex-wrap">
            {breed.shortName && <span className="chip">{breed.shortName}</span>}
            {breed.breedSpellsId && (
              <span className="chip border-arcane-500/60 text-arcane-400">
                {breed.breedSpellsId.length} sorts
              </span>
            )}
            {hasVariantsData && (
              <span className="chip border-blood-500/60 text-blood-400">
                {variants?.length ?? 0} paires de variantes
              </span>
            )}
          </div>
        </div>
      </header>

      <section className="panel-parchment p-6">
        <h2 className="font-display uppercase tracking-wider text-white mb-4">
          Sorts & variantes
        </h2>

        {!hasVariantsData ? (
          <p className="text-sm text-white/70">
            Variantes non synchronisées. Lance la sync sur{' '}
            <Link to="/sync" className="underline font-mono">spell-variants</Link>{' '}
            et <Link to="/sync" className="underline font-mono">spells</Link>.
          </p>
        ) : (
          // Flow colonne-major : remplit la colonne gauche de haut en bas,
          // puis la colonne droite. `gridAutoFlow: column` + `gridTemplateRows`.
          <div
            className="grid gap-3 md:grid-cols-2"
            style={{
              gridAutoFlow: 'column',
              gridTemplateRows: `repeat(${Math.ceil(sortedVariants.length / 2)}, auto)`,
            }}
          >
            {sortedVariants.map((v) => {
              const [id1, id2] = v.spellIds ?? []
              const standard = id1 != null ? spellsById.get(id1) : undefined
              const variante = id2 != null ? spellsById.get(id2) : undefined
              const grades1 = id1 != null ? gradesBySpell?.get(id1) ?? [] : []
              const grades2 = id2 != null ? gradesBySpell?.get(id2) ?? [] : []
              return (
                <div
                  key={v.id}
                  className="grid gap-2 grid-cols-[1fr_1fr] items-stretch"
                >
                  <SpellSide spell={standard} grades={grades1} playerLevel={playerLevel} />
                  <SpellSide spell={variante} grades={grades2} playerLevel={playerLevel} variant />
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

function SpellSide({
  spell,
  grades,
  playerLevel,
  variant = false,
}: {
  spell?: Spell
  /** minPlayerLevel de chaque grade, ordonné par grade croissant. */
  grades: number[]
  playerLevel: number
  variant?: boolean
}) {
  const Wrapper = spell?.id ? Link : 'div'
  const wrapperProps = spell?.id ? { to: `/spells/${spell.id}` } : {}

  // État "actif" = au moins un grade débloqué → mise en valeur (fond teinté).
  const anyUnlocked = grades.some((g) => g <= playerLevel)

  return (
    <Wrapper
      {...(wrapperProps as { to: string })}
      className={`flex items-center gap-3 rounded-sm border p-2 transition-all ${
        anyUnlocked
          ? variant
            ? 'border-moss-500/60 bg-moss-900/30'
            : 'border-moss-500/70 bg-moss-900/25'
          : 'border-arcane-500/20 bg-ink-900/40 opacity-60'
      } ${spell?.id ? 'hover:border-gold-400 hover:shadow-glow cursor-pointer' : ''}`}
    >
      <div className="h-12 w-12 shrink-0 rounded-sm overflow-hidden bg-ink-900 border border-arcane-500/30 flex items-center justify-center">
        {spell?.img ? (
          <img src={spell.img} alt="" className="w-full h-full object-contain" />
        ) : (
          <span className="text-lg opacity-30">✨</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-display text-white truncate">
          {spell?.name ?? '—'}
        </div>
        {grades.length > 0 && (
          <div className="mt-1 flex gap-1 flex-wrap">
            {grades.map((lvl, i) => {
              const unlocked = lvl <= playerLevel
              return (
                <span
                  key={i}
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-sm tabular-nums ${
                    unlocked
                      ? 'bg-moss-600/80 text-white font-bold'
                      : 'bg-ink-950/70 text-white/40'
                  }`}
                  title={unlocked ? 'Débloqué' : `Niveau requis : ${lvl}`}
                >
                  {lvl}
                  {unlocked && ' ✓'}
                </span>
              )
            })}
          </div>
        )}
      </div>
    </Wrapper>
  )
}
