import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import {
  setCharacterSettings,
  useCharacterSettings,
  type AlignmentSide,
  type CharacterSex,
} from '@/features/character/settings'

const ALIGNMENT_LABEL: Record<AlignmentSide, string> = {
  0: 'Neutre',
  1: 'Bontarien',
  2: 'Brakmarien',
  3: 'Sufokien',
}

/**
 * Badge cliquable dans le header avec popover de réglages :
 *   - classe jouée (utilisée pour l'avatar et certaines reco)
 *   - sagesse totale (calcul XP combat)
 *   - bonus XP global % (Almanax + zone hebdo + abo)
 *
 * Le niveau personnage n'est PAS persisté ici : pour les succès on assume
 * lvl 200 (max XP affichable), pour les combats route on dérive le niveau
 * du `targetLevelStart` de la route + XP cumulée des actions précédentes.
 */
export function CharacterBadge() {
  const settings = useCharacterSettings()
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const breeds = useLiveQuery(() => db.breeds.orderBy('id').toArray(), [], [])
  const currentBreed = breeds?.find((b) => b.id === settings.breedId)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleBreed = (breedId: number | undefined) => {
    void setCharacterSettings({ breedId })
  }
  const handleXpBonus = (xpBonus: number) => {
    void setCharacterSettings({ xpBonus })
  }
  const handleSex = (sex: CharacterSex | undefined) => {
    void setCharacterSettings({ sex })
  }
  const handleAlignmentSide = (alignmentSide: AlignmentSide | undefined) => {
    void setCharacterSettings({ alignmentSide })
  }
  const handleAlignmentLevel = (alignmentLevel: number | undefined) => {
    void setCharacterSettings({ alignmentLevel })
  }
  const handleSubscribed = (subscribed: boolean) => {
    void setCharacterSettings({ subscribed })
  }

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-arcane-500/50 bg-ink-700/60 hover:border-gold-400 hover:shadow-glow transition-all"
        title="Classe + bonus XP global"
      >
        {currentBreed?.img ? (
          <img src={currentBreed.img} alt="" className="h-5 w-5 rounded-sm object-contain" />
        ) : (
          <span className="text-sm">⚔</span>
        )}
        <span className="font-display font-semibold text-sm text-white">
          {currentBreed?.name ?? 'Perso'}
        </span>
        <span className="text-[10px] text-white/50 hidden sm:inline">
          +{settings.xpBonus ?? 0}% XP
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-40 w-72 panel-parchment p-4 space-y-3 animate-fade-in-up">
          <div>
            <label className="block text-[10px] uppercase tracking-[0.2em] text-gold-400 mb-2">
              Classe
            </label>
            <select
              value={settings.breedId ?? ''}
              onChange={(e) =>
                handleBreed(e.target.value === '' ? undefined : Number(e.target.value))
              }
              className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1.5 text-sm text-white"
            >
              <option value="">— aucune —</option>
              {(breeds ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase tracking-[0.2em] text-gold-400 mb-2">
              Bonus XP global (+%) ({settings.xpBonus ?? 0})
            </label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={200}
                step={5}
                value={settings.xpBonus ?? 0}
                onChange={(e) => handleXpBonus(Number(e.target.value))}
                className="flex-1 accent-gold-400"
              />
              <input
                type="number"
                min={0}
                max={500}
                value={settings.xpBonus ?? 0}
                onChange={(e) => handleXpBonus(Number(e.target.value))}
                className="w-16 bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1 text-sm text-white"
              />
            </div>
            <p className="mt-1 text-[10px] text-white/40 leading-snug">
              Almanax + bonus zone hebdo + abo. Le ×1.05 standard = 5.
            </p>
          </div>

          <div className="border-t border-arcane-500/20 pt-3 space-y-3">
            <div className="text-[10px] uppercase tracking-[0.2em] text-gold-400">
              Profil joueur (criterions d'items)
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-white/50 mb-1">
                  Sexe
                </label>
                <select
                  value={settings.sex ?? ''}
                  onChange={(e) =>
                    handleSex(
                      e.target.value === ''
                        ? undefined
                        : (Number(e.target.value) as CharacterSex),
                    )
                  }
                  className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1 text-xs text-white"
                >
                  <option value="">—</option>
                  <option value="0">Masculin</option>
                  <option value="1">Féminin</option>
                </select>
              </div>
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-white/50 mb-1">
                  Abonné
                </label>
                <select
                  value={
                    settings.subscribed === undefined
                      ? ''
                      : settings.subscribed ? 'yes' : 'no'
                  }
                  onChange={(e) =>
                    handleSubscribed(e.target.value === 'yes')
                  }
                  className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1 text-xs text-white"
                >
                  <option value="">—</option>
                  <option value="yes">Oui</option>
                  <option value="no">Non</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-[1fr_60px] gap-2">
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-white/50 mb-1">
                  Alignement
                </label>
                <select
                  value={settings.alignmentSide ?? ''}
                  onChange={(e) =>
                    handleAlignmentSide(
                      e.target.value === ''
                        ? undefined
                        : (Number(e.target.value) as AlignmentSide),
                    )
                  }
                  className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1 text-xs text-white"
                >
                  <option value="">—</option>
                  <option value="0">{ALIGNMENT_LABEL[0]}</option>
                  <option value="1">{ALIGNMENT_LABEL[1]}</option>
                  <option value="2">{ALIGNMENT_LABEL[2]}</option>
                  <option value="3">{ALIGNMENT_LABEL[3]}</option>
                </select>
              </div>
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-white/50 mb-1">
                  Niv.
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={settings.alignmentLevel ?? ''}
                  onChange={(e) =>
                    handleAlignmentLevel(
                      e.target.value === '' ? undefined : Number(e.target.value),
                    )
                  }
                  className="w-full bg-ink-800 border border-arcane-500/40 rounded-sm px-2 py-1 text-xs text-white"
                />
              </div>
            </div>

            <p className="text-[10px] text-white/50 leading-snug">
              Le solveur d'auto-gen utilise ces infos pour valider les criterions
              `PG`/`PS`/`Ps`/`Pa`/`PE` et exclure les items incompatibles.
            </p>
          </div>

          <p className="text-[10px] text-white/50 leading-snug">
            Sagesse et bonus servent à la formule d'XP combat. Pour les
            succès, l'XP est calculée à lvl 200 (max).
          </p>
        </div>
      )}
    </div>
  )
}
