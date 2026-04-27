import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Dungeon, type Monster, type MonsterGrade } from '@/db/schema'
import { useBossMap, useDungeonAchievements, useMonsters } from '@/features/resolvers/hooks'
import { useMonsterImageUrl } from '@/features/monsters/image'
import { MonsterThumb } from '@/components/monsters/MonsterThumb'
import { computeDungeonEffectiveXpByGrade, computeDungeonXpByGrade } from '@/features/dungeons/xp'
import { analyzeDungeonElements } from '@/features/dungeons/bestElement'
import { DungeonElementHint } from '@/components/dungeons/DungeonElementHint'
import {
  computeKamasReward,
  computeXpReward,
  formatAmount,
} from '@/features/achievements/rewardFormulas'
import { ACHIEVEMENT_REFERENCE_LEVEL, useCharacterSettings } from '@/features/character/settings'
import { getCharacteristicIcon } from '@/assets/icons/characteristics'
import { RawButton } from '@/components/debug/RawButton'

export function DungeonsPage() {
  const [query, setQuery] = useState('')
  const dungeons = useLiveQuery(
    () => db.dungeons.orderBy('optimalPlayerLevel').toArray(),
    [],
    [],
  )
  const bossMap = useBossMap()

  // Charge tous les monstres référencés par les donjons en UNE live query.
  // Évite 60 live queries `anyOf()` quand chaque DungeonCard faisait son
  // propre `useMonsters(dungeon.monsterIds)`.
  const allMonsterIds = useMemo(() => {
    const set = new Set<number>()
    for (const d of dungeons ?? []) {
      for (const id of d.monsterIds ?? []) set.add(id)
    }
    return [...set]
  }, [dungeons])
  const monsterList = useMonsters(allMonsterIds)
  const monsterMap = useMemo(() => {
    const m = new Map<number, Monster>()
    for (const mon of monsterList ?? []) m.set(mon.id, mon)
    return m
  }, [monsterList])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (dungeons ?? []).filter((d) => !q || (d.name ?? '').toLowerCase().includes(q))
  }, [dungeons, query])

  // Infinite scroll : on rend N cartes, sentinel en bas déclenche +10 quand
  // elle entre dans le viewport. Reset à 10 à chaque changement de query/liste.
  const PAGE = 10
  const [visibleCount, setVisibleCount] = useState(PAGE)
  useEffect(() => {
    setVisibleCount(PAGE)
  }, [query, filtered.length])

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    if (visibleCount >= filtered.length) return
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((c) => Math.min(c + PAGE, filtered.length))
        }
      },
      { rootMargin: '400px' },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [visibleCount, filtered.length])

  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="heading-dofus text-3xl">Donjons</h1>
          <p className="text-sm text-white/70 mt-1">
            {(dungeons ?? []).length} donjons ·{' '}
            <Link to="/sync" className="underline decoration-gold-500/60 hover:text-white">
              synchroniser
            </Link>
          </p>
        </div>
      </header>

      <div className="panel-parchment p-4">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un donjon…"
          className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-3 py-2 text-white placeholder:text-white/40 focus:outline-none focus:border-gold-500"
        />
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((d) => (
          <DungeonCard
            key={d.id}
            dungeon={d}
            boss={findBoss(d, bossMap)}
            monsterMap={monsterMap}
          />
        ))}
      </div>

      {/* Sentinel : quand elle entre dans le viewport (+400px de marge pour
          anticiper), on charge la tranche suivante. */}
      {visibleCount < filtered.length && (
        <div
          ref={sentinelRef}
          className="text-center text-xs text-white/40 py-4"
        >
          Chargement… {visibleCount} / {filtered.length}
        </div>
      )}

      {(dungeons ?? []).length === 0 && (
        <div className="panel-parchment p-10 text-center text-white/70">
          Aucun donjon en base. <Link to="/sync" className="underline">Synchroniser</Link>.
        </div>
      )}
    </div>
  )
}

function findBoss(
  dungeon: Dungeon,
  bossMap: Map<number, Monster> | undefined,
): Monster | undefined {
  if (!bossMap || !dungeon.monsterIds) return undefined
  for (const id of dungeon.monsterIds) {
    const m = bossMap.get(id)
    if (m) return m
  }
  return undefined
}

/**
 * Carte de donjon façon tooltip Dofus in-game — fond image floutée du boss,
 * bordure ambre, header avec emblème + titre + niveau, stats en 2 colonnes
 * (vitalité / PA / PM à gauche, 5 résistances élémentaires à droite),
 * onglets "Succès donjon" / "Description", footer avec lien bestiaire.
 */
function DungeonCard({
  dungeon,
  boss,
  monsterMap,
}: {
  dungeon: Dungeon
  boss?: Monster
  monsterMap: Map<number, Monster>
}) {
  const [tab, setTab] = useState<'achievements' | 'details'>('achievements')
  // Autres monstres du donjon (hors boss) — résolus depuis la map globale,
  // pas de live query par carte.
  const otherMonsters = useMemo(() => {
    const out: Monster[] = []
    for (const id of dungeon.monsterIds ?? []) {
      if (id === boss?.id) continue
      const m = monsterMap.get(id)
      if (m) out.push(m)
    }
    return out
  }, [dungeon.monsterIds, boss?.id, monsterMap])
  const bossImgUrl = useMonsterImageUrl(boss?.id, boss?.img)
  const elementAnalysis = useMemo(
    () => analyzeDungeonElements(dungeon, boss, monsterMap),
    [dungeon, boss, monsterMap],
  )

// Grade "de référence" pour les stats affichées : le plus haut grade du boss
  // (= encounter le plus dur). Si pas de boss, on n'affiche pas les stats.
  const refGrade: MonsterGrade | undefined = boss?.grades?.[boss.grades.length - 1]

  // Niveau conseillé = `optimalPlayerLevel` du donjon (ce que Dofus affiche
  // in-game). Les grades du boss sont son propre niveau, pas la reco joueur.
  const levelLabel =
    dungeon.optimalPlayerLevel && dungeon.optimalPlayerLevel > 0
      ? dungeon.optimalPlayerLevel
      : undefined

  return (
    <article className="panel-parchment h-[540px] overflow-hidden transition-colors">
      <div className="relative z-10 flex flex-col h-full">
        {/* Bouton debug + badge niveau au coin — au-dessus de tout. */}
        <DungeonElementHint
          analysis={elementAnalysis}
          className="absolute top-2 right-2 z-30"
        />
        {levelLabel != null && (
          <div className="absolute top-2 left-2 z-20 text-[10px] uppercase tracking-wider text-white/60 whitespace-nowrap">
            Lv. conseillé {levelLabel}
          </div>
        )}

        {/* Région HAUTE : header + bloc stats + sprite boss, avec la map
            d'entrée en arrière-plan. `overflow-hidden` masque le scale de
            la map. Le gradient interne fond vers la couleur de la carte
            (`ink-950`) en bas pour raccorder avec la région basse. */}
        <div className="relative overflow-hidden">
          {dungeon.entranceMapId != null ? (
            <img
              aria-hidden
              src={`https://api.dofusdb.fr/img/maps/1/${dungeon.entranceMapId}.jpg`}
              alt=""
              className="absolute inset-0 w-full h-full object-cover scale-[1.4] opacity-80"
              loading="lazy"
            />
          ) : (
            <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-blood-900/40 to-ink-900" />
          )}
          {/* Voile : sombre en haut pour lisibilité, fondu vers ink-950 plein
              en bas pour raccord invisible avec la section onglets. */}
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-b from-ink-900/25 from-0% via-ink-900/25 via-70% to-ink-700 to-100%"
          />

          <div className="relative z-10">
            {/* Header : on rend toujours les deux titres (fallback ` `
                quand le boss n'est pas encore chargé) pour réserver la
                hauteur et éviter un layout shift qui pousse les onglets. */}
            <header className="px-7 pt-8 pb-3 text-center">
              <h2 className="font-display text-lg font-bold text-amber-300 tracking-wide uppercase truncate">
                {boss?.name ?? ' '}
              </h2>
              <h3 className="mt-1 font-display text-sm font-semibold text-white/90 tracking-wide truncate">
                {dungeon.name ?? `Donjon #${dungeon.id}`}
              </h3>
            </header>

            {/* Bloc stats : sprite boss centré (absolute) + stats à gauche
                + résistances à droite. Toujours rendu avec `min-h-56` pour
                réserver la place — évite le layout shift quand le boss ou
                ses grades finissent de charger. */}
            <div className="relative px-7 pt-6 pb-3 min-h-56 flex items-start justify-between gap-4">
              {bossImgUrl && (
                <img
                  aria-hidden
                  src={bossImgUrl}
                  alt=""
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-56 w-auto object-contain opacity-85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] pointer-events-none"
                />
              )}
              <div className="space-y-3 shrink-0 relative">
                <GradeStatColumn charId={11} grades={boss?.grades ?? []} pick={(g) => g.lifePoints} />
                <GradeStatColumn charId={1} grades={boss?.grades ?? []} pick={(g) => g.actionPoints} />
                <GradeStatColumn charId={23} grades={boss?.grades ?? []} pick={(g) => g.movementPoints} />
              </div>
              {refGrade && (
                <dl className="space-y-1 text-sm shrink-0 relative">
                  <ResRow charId={37} value={refGrade.neutralResistance} />
                  <ResRow charId={33} value={refGrade.earthResistance} />
                  <ResRow charId={34} value={refGrade.fireResistance} />
                  <ResRow charId={35} value={refGrade.waterResistance} />
                  <ResRow charId={36} value={refGrade.airResistance} />
                </dl>
              )}
            </div>

            {/* Onglets à gauche + miniatures des autres monstres du donjon à
                droite. Toujours par-dessus la map — le fondu se termine juste
                après (cf. `to-100%` du voile ci-dessus). */}
            <div className="px-7 border-b border-amber-500/30 flex items-end justify-between gap-3">
              <nav className="flex gap-0 text-xs font-display font-semibold uppercase tracking-wider">
                <TabButton active={tab === 'achievements'} onClick={() => setTab('achievements')}>
                  Succès
                </TabButton>
                <TabButton active={tab === 'details'} onClick={() => setTab('details')}>
                  Détails
                </TabButton>
              </nav>
              {otherMonsters.length > 0 && (
                <div className="flex items-center gap-1 pb-1">
                  {otherMonsters.slice(0, 5).map((m) => (
                    <MonsterThumb key={m.id} monster={m} />
                  ))}
                  {otherMonsters.length > 5 && (
                    <span className="text-[10px] text-white/50 pl-0.5">
                      +{otherMonsters.length - 5}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="px-7 py-3 flex-1 overflow-y-auto text-[12px] text-white/80 leading-relaxed">
          {tab === 'achievements' ? (
            <AchievementsTab dungeon={dungeon} />
          ) : (
            <DetailsTab dungeon={dungeon} boss={boss} monsterMap={monsterMap} />
          )}
        </div>

        {/* Footer : lien vers page détail + bouton bestiaire (boss). */}
        <footer className="px-7 py-2.5 border-t border-amber-500/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RawButton
              title={dungeon.name ?? `Donjon #${dungeon.id}`}
              subtitle={`dungeon #${dungeon.id}`}
              data={dungeon}
              size="xs"
            />
            <Link
              to={`/dungeons/${dungeon.id}`}
              className="text-[10px] uppercase tracking-wider text-white/50 hover:text-white transition-colors"
            >
              Voir tout →
            </Link>
          </div>
          {boss && (
            <Link
              to={`/bestiary/${boss.id}`}
              className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-300 hover:text-amber-100 border border-amber-500/50 hover:border-amber-300 rounded-sm px-2.5 py-1 transition-colors"
            >
              <span>⚔</span>
              <span>Bestiaire</span>
            </Link>
          )}
        </footer>
      </div>
    </article>
  )
}

/** Colonne stat par grade : une icône + 2 lignes max (grade min + grade max).
 *  Si les deux grades ont la même valeur → une seule ligne. */
function GradeStatColumn({
  charId,
  grades,
  pick,
}: {
  charId: number
  grades: MonsterGrade[]
  pick: (g: MonsterGrade) => number | undefined
}) {
  const icon = getCharacteristicIcon(charId)
  if (grades.length === 0) return null
  const firstVal = pick(grades[0])
  const lastVal = pick(grades[grades.length - 1])
  if (firstVal == null && lastVal == null) return null
  const rows =
    grades.length === 1 || firstVal === lastVal
      ? [firstVal ?? lastVal]
      : [firstVal, lastVal]
  return (
    <div className="flex items-center gap-2">
      {icon && <img src={icon} alt="" className="h-6 w-6 object-contain shrink-0" />}
      <div className="flex items-baseline gap-1.5 text-sm">
        {rows.map((v, i) => (
          <span key={i} className="flex items-baseline gap-1.5">
            {i > 0 && <span className="text-xs text-white/40">à</span>}
            <span className="tabular-nums font-semibold text-white">{v}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

/** Ligne de résistance avec icône — right column (5 éléments).
 *  Rouge si négatif, vert si très haut, sinon gold pâle. */
function ResRow({ charId, value }: { charId: number; value: number | undefined }) {
  const icon = getCharacteristicIcon(charId)
  if (value == null) return null
  const cls =
    value < 0 ? 'text-red-500' : value >= 50 ? 'text-moss-300' : 'text-white'
  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className={`tabular-nums font-semibold ${cls}`}>{value}%</span>
      {icon && <img src={icon} alt="" className="h-[22px] w-[22px] object-contain shrink-0" />}
    </div>
  )
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative px-4 py-2 uppercase transition-colors ${
        active ? 'text-amber-300' : 'text-white/50 hover:text-white/80'
      }`}
    >
      {children}
      {active && (
        <span
          aria-hidden
          className="absolute left-0 right-0 -bottom-[2px] h-[2px] bg-amber-400"
        />
      )}
    </button>
  )
}

/** Onglet "Détails" : métadonnées structurelles du donjon (niveau, maps,
 *  nombre de monstres, boss). */
function DetailsTab({
  dungeon,
  boss,
  monsterMap,
}: {
  dungeon: Dungeon
  boss?: Monster
  monsterMap: Map<number, Monster>
}) {
  const rows: { label: string; value: React.ReactNode }[] = []
  if (dungeon.optimalPlayerLevel) {
    rows.push({ label: 'Niveau conseillé', value: dungeon.optimalPlayerLevel })
  }
  if (dungeon.monsterIds?.length) {
    rows.push({ label: 'Monstres', value: dungeon.monsterIds.length })
  }
  if (boss) {
    rows.push({ label: 'Boss', value: boss.name ?? `#${boss.id}` })
  }
  const mapIds = dungeon.mapIds ?? []
  const xpByGrade = useMemo(
    () => computeDungeonXpByGrade(dungeon, boss, monsterMap),
    [dungeon, boss, monsterMap],
  )
  const charSettings = useCharacterSettings()
  // On assume que le joueur farme au niveau conseillé du donjon — c'est la
  // référence affichée sur la carte ; pour des estim plus fines (route avec
  // rolling level), voir `xpEstimation.ts`.
  const refPlayerLevel = dungeon.optimalPlayerLevel && dungeon.optimalPlayerLevel > 0
    ? dungeon.optimalPlayerLevel
    : 200
  // Sasa default 100 (= base in-game) pour la liste des donjons : on n'a pas
  // de stuff/route en contexte ici, donc pas de wisdom rolling à appliquer.
  const effectiveXpByGrade = useMemo(
    () =>
      computeDungeonEffectiveXpByGrade(dungeon, boss, monsterMap, {
        playerLevel: refPlayerLevel,
        wisdom: 100,
        mapRewardRate: charSettings.xpBonus,
      }),
    [dungeon, boss, monsterMap, refPlayerLevel, charSettings.xpBonus],
  )
  if (rows.length === 0 && mapIds.length === 0) {
    return <p className="italic text-white/40">Aucun détail.</p>
  }
  return (
    <div className="space-y-3">
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
          {rows.map((r, i) => (
            <div key={i} className="contents">
              <dt className="text-[10px] uppercase tracking-wider text-white/50 self-baseline">
                {r.label}
              </dt>
              <dd className="text-white/90 tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {effectiveXpByGrade.length > 0 && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
            XP estimée{' '}
            <span className="text-white/40">
              (Lv {refPlayerLevel}, sasa 100)
            </span>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {effectiveXpByGrade.map((x) => {
              const raw = xpByGrade.find((b) => b.grade === x.grade)
              return (
                <li
                  key={x.grade}
                  className="rounded-sm border border-amber-500/20 bg-ink-950/40 px-2 py-1 text-[11px]"
                  title={
                    `B${x.mobs} = ${x.mobs} mobs/salle × ${mapIds.length} salles — ` +
                    `salle trash ${x.trashRoomXp.toLocaleString('fr-FR')} + boss ${x.bossRoomXp.toLocaleString('fr-FR')}` +
                    (raw ? ` (brut ${raw.totalXp.toLocaleString('fr-FR')})` : '')
                  }
                >
                  <span className="text-amber-300/80">B{x.mobs}</span>{' '}
                  <span className="text-white/90 tabular-nums">{x.totalXp.toLocaleString('fr-FR')}</span>
                  <span className="text-white/40 ml-0.5 text-[10px]">XP</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {mapIds.length > 0 && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
            Salles <span className="text-white/40">({mapIds.length})</span>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {mapIds.map((mapId) => (
              <li
                key={mapId}
                className="h-10 w-14 shrink-0 rounded-sm overflow-hidden border border-amber-500/20 bg-ink-950/40 hover:border-amber-400/60 transition-colors"
                title={`Map #${mapId}`}
              >
                <img
                  src={`https://api.dofusdb.fr/img/maps/1/${mapId}.jpg`}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function AchievementsTab({ dungeon }: { dungeon: Dungeon }) {
  const achievements = useDungeonAchievements(dungeon)
  const playerLevel = ACHIEVEMENT_REFERENCE_LEVEL
  const shown = (achievements ?? []).slice(0, 5)
  const shownIds = shown.map((a) => a.id)

  // Charge les rewards des 5 succès affichés en une seule requête, pour
  // calculer leur XP au niveau perso courant.
  const rewards = useLiveQuery(
    async () => {
      if (shownIds.length === 0) return []
      return db.achievementRewards.where('achievementId').anyOf(shownIds).toArray()
    },
    [shownIds.join(',')],
  )
  const rewardsByAchievement = useMemo(() => {
    const m = new Map<number, { xp: number; kamas: number }>()
    for (const a of shown) {
      let xp = 0
      let kamas = 0
      for (const r of rewards ?? []) {
        if (r.achievementId !== a.id) continue
        if ((r.experienceRatio ?? 0) > 0) {
          xp += computeXpReward(playerLevel, a.level ?? 1, r.experienceRatio ?? 0)
        }
        if ((r.kamasRatio ?? 0) > 0) {
          kamas += computeKamasReward(
            r.kamasScaleWithPlayerLevel ?? false,
            a.level ?? 1,
            r.kamasRatio ?? 0,
            1,
            playerLevel,
          )
        }
      }
      if (xp > 0 || kamas > 0) m.set(a.id, { xp, kamas })
    }
    return m
  }, [shown, rewards, playerLevel])

  if (!achievements || achievements.length === 0) {
    return <p className="italic text-white/40">Aucun succès lié.</p>
  }
  return (
    <ul className="divide-y divide-amber-500/10">
      {shown.map((a) => {
        const r = rewardsByAchievement.get(a.id)
        return (
          <li key={a.id}>
            <Link
              to={`/achievements/${a.id}`}
              onClick={(e) => e.stopPropagation()}
              className="group flex items-center gap-3 py-1.5"
            >
              {a.img ? (
                <img
                  src={a.img}
                  alt=""
                  className="h-6 w-6 shrink-0 object-contain"
                  loading="lazy"
                />
              ) : (
                <span
                  aria-hidden
                  className="h-6 w-6 shrink-0 flex items-center justify-center text-amber-300/60 text-sm"
                >
                  🏆
                </span>
              )}
              <span className="flex-1 min-w-0 truncate text-white/85 group-hover:text-amber-100 transition-colors text-[13px]">
                {a.name ?? `Succès #${a.id}`}
              </span>
              <span className="shrink-0 flex items-baseline gap-2 tabular-nums text-[12px] font-semibold">
                {r && r.xp > 0 && (
                  <span
                    className="text-moss-300"
                    title={`XP estimé pour un perso lvl ${playerLevel}`}
                  >
                    {formatAmount(r.xp)}
                    <span className="text-white/40 ml-0.5 text-[10px]">XP</span>
                  </span>
                )}
                {r && r.kamas > 0 && (
                  <span
                    className="text-amber-300"
                    title={`Kamas estimés pour un perso lvl ${playerLevel}`}
                  >
                    {formatAmount(r.kamas)}
                    <span className="text-white/40 ml-0.5 text-[10px]">K</span>
                  </span>
                )}
              </span>
            </Link>
          </li>
        )
      })}
      {achievements.length > 5 && (
        <li className="pt-1.5 text-[11px] text-white/40 italic">
          +{achievements.length - 5} autres…
        </li>
      )}
    </ul>
  )
}

