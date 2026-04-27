import { useState, useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import { RESOURCES } from '@/features/sync/resources'
import {
  morphAll,
  morphResource,
  syncAll,
  syncResource,
  type SyncProgress,
} from '@/features/sync/syncEngine'
import { dumpMonsterImagesToDisk, syncMonsterImages } from '@/features/sync/monsterImages'
import {
  getPersistStatus,
  type PersistStatus,
} from '@/features/persistence/serverStore'
import { hydrateAll, hydrateResource } from '@/features/persistence/hydrate'
import {
  downloadAllAsJson,
  exportAllToDisk,
  exportResourceJson,
  importResourceJson,
} from '@/features/persistence/manualExport'

export function SyncPage() {
  const [running, setRunning] = useState<string | null>(null)
  const [progress, setProgress] = useState<Record<string, SyncProgress>>({})
  const [abortCtl, setAbortCtl] = useState<AbortController | null>(null)

  const [persistStatus, setPersistStatus] = useState<PersistStatus>({ enabled: false, resources: [] })
  const fileInputRef = useRef<HTMLInputElement>(null)

  const meta = useLiveQuery(() => db.syncMeta.toArray(), [], [])
  const metaByKey = Object.fromEntries((meta ?? []).map((m) => [m.resource, m]))

  const rowCounts = useLiveQuery(
    async () => {
      const res: Record<string, number> = {}
      for (const spec of RESOURCES) {
        const table = (db as unknown as Record<string, import('dexie').Table<unknown, number>>)[spec.table]
        res[spec.key] = table ? await table.count() : 0
      }
      return res
    },
    [],
    {} as Record<string, number>,
  )

  const monsterImagesCount = useLiveQuery(() => db.monsterImages.count(), [], 0)

  const refreshStatus = async () => {
    const s = await getPersistStatus(true)
    setPersistStatus(s)
  }

  useEffect(() => {
    void refreshStatus()
  }, [])

  const handleHydrateAll = async () => {
    await withRunner('__hydrate_all__', async () => {
      const reports = await hydrateAll()
      const hydrated = reports.filter((r) => !r.skipped)
      if (hydrated.length === 0) {
        alert('Rien à hydrater (IndexedDB déjà peuplé pour les JSONs présents).')
      } else {
        alert(`Hydraté ${hydrated.length} ressource(s) depuis ./data/.`)
      }
      await refreshStatus()
    })
  }

  const handleExportAllToDisk = async () => {
    try {
      await withRunner('__export_all__', async () => {
        const { wrote, skipped, failed } = await exportAllToDisk()
        alert(
          `Export vers ./data/ terminé.\n` +
            `${wrote} écrit(s), ${skipped} vide(s) skippé(s)` +
            (failed > 0 ? `, ${failed} échec(s).` : '.'),
        )
      })
    } catch (err) {
      alert(`Export échoué : ${(err as Error).message}`)
    }
  }

  const handleDownloadAll = async () => {
    try {
      await withRunner('__download_all__', async () => {
        const { downloaded, skipped } = await downloadAllAsJson()
        alert(`${downloaded} JSON(s) téléchargé(s) dans ~/Downloads, ${skipped} vide(s) skippé(s).`)
      })
    } catch (err) {
      alert(`Téléchargement échoué : ${(err as Error).message}`)
    }
  }

  const handleHydrateOne = async (key: string) => {
    const report = await hydrateResource(key, { overwrite: true })
    alert(
      report.skipped
        ? `Skipped : ${report.reason ?? ''}`
        : `Hydraté ${report.hydrated} ${key}.`,
    )
  }

  const withRunner = async (label: string, fn: (signal: AbortSignal) => Promise<void>) => {
    const ctl = new AbortController()
    setAbortCtl(ctl)
    setRunning(label)
    try {
      await fn(ctl.signal)
    } finally {
      setRunning(null)
      setAbortCtl(null)
      void refreshStatus()
    }
  }

  const handleSyncAll = () =>
    withRunner('__sync_all__', (signal) =>
      syncAll((p) => setProgress((prev) => ({ ...prev, [p.resource]: p })), signal),
    )

  const handleMorphAll = () =>
    withRunner('__morph_all__', (signal) =>
      morphAll((p) => setProgress((prev) => ({ ...prev, [p.resource]: p })), signal),
    )

  const handleSyncMonsterImages = () =>
    withRunner('__sync_monster_images__', (signal) =>
      syncMonsterImages((p) => setProgress((prev) => ({ ...prev, [p.resource]: p })), signal),
    )

  const handleDumpMonsterImages = () =>
    withRunner('__dump_monster_images__', async (signal) => {
      const r = await dumpMonsterImagesToDisk(
        (p) => setProgress((prev) => ({ ...prev, [p.resource]: p })),
        signal,
      )
      alert(
        `Dump IndexedDB → disque :\n` +
          `${r.written} écrit(s), ${r.skipped} déjà sur disque` +
          (r.errors > 0 ? `, ${r.errors} échec(s).` : '.'),
      )
    })

  const handleSyncOne = (key: string) => {
    const spec = RESOURCES.find((r) => r.key === key)
    if (!spec) return
    return withRunner(`sync:${key}`, (signal) =>
      syncResource(spec, (p) => setProgress((prev) => ({ ...prev, [p.resource]: p })), signal),
    )
  }

  const handleMorphOne = (key: string) => {
    const spec = RESOURCES.find((r) => r.key === key)
    if (!spec) return
    return withRunner(`morph:${key}`, (signal) =>
      morphResource(spec, (p) => setProgress((prev) => ({ ...prev, [p.resource]: p })), signal),
    )
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const res = await importResourceJson(file)
      alert(`Importé : ${res.count} ${res.resource}.`)
    } catch (err) {
      alert(`Import échoué : ${(err as Error).message}`)
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const persistedByKey: Record<string, { size: number; modified: number }> = {}
  for (const r of persistStatus.resources) persistedByKey[r.key] = { size: r.size, modified: r.modified }

  const isBusy = running != null

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-6 flex-wrap">
        <div>
          <h1 className="heading-dofus text-3xl">Data pipeline</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/70">
            <span className="text-white font-semibold">Sync</span> = fetch DofusDB + stockage raw + transform.{' '}
            <span className="text-white font-semibold">Morph</span> = ré-applique la transform sur les raw (offline).{' '}
            <span className="text-white font-semibold">./data/</span> = chaque sync écrit un{' '}
            <span className="font-mono">&lt;resource&gt;.json</span> sur disque, auto-hydraté au boot.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isBusy ? (
            <button
              className="btn-ghost border-blood-500/60 text-blood-400"
              onClick={() => abortCtl?.abort()}
            >
              ⏹ Stop
            </button>
          ) : (
            <>
              <button className="btn-gold" onClick={handleSyncAll}>🔄 Sync tout</button>
              <button className="btn-ghost" onClick={handleMorphAll}>🔧 Re-transformer</button>
              <button
                className="btn-ghost"
                onClick={handleSyncMonsterImages}
                title="Fetch et stocke en local les rendus HD (Blob PNG) de tous les monstres"
              >
                🖼 Images monstres
              </button>
            </>
          )}
        </div>
      </div>

      {/* Section persistance locale */}
      <div className="panel-parchment p-4 space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-2xl">📁</span>
          <div className="flex-1 min-w-[200px]">
            <div className="font-display uppercase tracking-wider text-white">
              Persistance sur disque
            </div>
            <div className="text-xs text-white/60 mt-0.5">
              {persistStatus.enabled ? (
                <>
                  Actif · écriture auto dans{' '}
                  <span className="font-mono text-gold-300">{persistStatus.folder}</span> ·{' '}
                  {persistStatus.resources.length} fichier(s) JSON
                </>
              ) : (
                <>
                  Plugin Vite <span className="font-mono">data-persist</span> injoignable.
                  Es-tu bien en <span className="font-mono">npm run dev</span> ?
                </>
              )}
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              className="btn-gold text-xs"
              disabled={!persistStatus.enabled || isBusy}
              onClick={handleExportAllToDisk}
              title="Écrit toutes les ressources non vides dans ./data/ (un JSON par ressource)"
            >
              💾 Exporter tout vers ./data/
            </button>
            <button
              className="btn-ghost text-xs"
              disabled={!persistStatus.enabled || isBusy || persistStatus.resources.length === 0}
              onClick={handleHydrateAll}
              title="Lit les JSONs du dossier et peuple IndexedDB"
            >
              📥 Hydrater depuis ./data/
            </button>
          </div>
        </div>

        {/* Fallback manuel (téléchargement individuel ou import) */}
        <div className="flex items-center gap-3 flex-wrap border-t border-arcane-500/20 pt-3">
          <span className="text-xs text-white/50 font-mono uppercase tracking-wider">
            Fallback download
          </span>
          <button
            className="btn-ghost text-xs"
            disabled={isBusy}
            onClick={handleDownloadAll}
            title="Télécharge chaque JSON dans ~/Downloads (un par un)"
          >
            📦 Télécharger tout en JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            className="btn-ghost text-xs"
            onClick={() => fileInputRef.current?.click()}
          >
            📤 Importer un JSON
          </button>
        </div>
      </div>

      {/* Images de monstres (ressource dérivée, pas dans RESOURCES car ce
          n'est pas un simple endpoint paginé — c'est un fetch par monstre vers
          le renderer DofusDB). */}
      {(() => {
        const key = 'monster-images'
        const p = progress[key]
        const pct = p && p.total > 0 ? Math.min(100, Math.round((p.fetched / p.total) * 100)) : 0
        return (
          <div className="panel-parchment p-4">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="text-2xl">🖼</div>
              <div className="flex-1 min-w-[200px]">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="font-display uppercase tracking-wider text-white">
                    monster-images
                  </div>
                  <span className="chip">{monsterImagesCount.toLocaleString('fr-FR')} Blob(s) cachés</span>
                  {p?.error && (
                    <span className="chip border-blood-500/60 text-blood-400">{p.error}</span>
                  )}
                </div>
                <div className="mt-2 h-2 rounded bg-ink-800 overflow-hidden border border-arcane-500/20">
                  <div
                    className="h-full transition-[width] duration-200 bg-gradient-to-r from-gold-400 to-gold-600"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {p && (
                  <div className="mt-1 font-mono text-[11px] text-white/60">
                    {p.fetched.toLocaleString('fr-FR')} / {p.total.toLocaleString('fr-FR')}
                    {p.done ? ' · OK' : ' · en cours'}
                  </div>
                )}
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  className="btn-ghost text-xs"
                  disabled={isBusy}
                  onClick={handleSyncMonsterImages}
                  title="Fetch renderer.dofusdb.fr pour chaque monstre avec un `look`, stocke le PNG en Blob. Re-run = idempotent (skip ceux déjà cachés)."
                >
                  🔄 Sync images
                </button>
                <button
                  className="btn-ghost text-xs"
                  disabled={isBusy || !persistStatus.enabled}
                  onClick={handleDumpMonsterImages}
                  title="Copie tous les Blobs IndexedDB vers ./data/monster-images/ sans refetch. Utile pour rattraper les images déjà cachées en IDB avant l'ajout du dump disque."
                >
                  💾 Dump → disque
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      <div className="grid gap-3">
        {RESOURCES.map((spec) => {
          const p = progress[spec.key]
          const m = metaByKey[spec.key]
          const count = rowCounts?.[spec.key] ?? 0
          const persisted = persistedByKey[spec.key]
          const pct = p && p.total > 0 ? Math.min(100, Math.round((p.fetched / p.total) * 100)) : 0
          const phaseLabel = p?.phase === 'morph' ? 'morph' : p?.phase === 'fetch' ? 'fetch' : null

          return (
            <div key={spec.key} className="panel-parchment p-4">
              <div className="flex items-center gap-4 flex-wrap">
                <div className="text-2xl">{spec.icon}</div>
                <div className="flex-1 min-w-[200px]">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="font-display uppercase tracking-wider text-white">
                      {spec.key}
                    </div>
                    <span className="chip">{count.toLocaleString('fr-FR')} en base</span>
                    {m?.lastFullSyncAt && (
                      <span className="chip">sync {formatRel(m.lastFullSyncAt)}</span>
                    )}
                    {persisted && (
                      <span
                        className="chip border-gold-500/50 text-gold-300"
                        title={`${formatSize(persisted.size)} sur disque, modifié ${formatRel(persisted.modified)}`}
                      >
                        💾 {formatSize(persisted.size)}
                      </span>
                    )}
                    {phaseLabel && (
                      <span
                        className={
                          'chip font-mono ' +
                          (phaseLabel === 'morph'
                            ? 'border-arcane-500/60 text-arcane-400'
                            : 'border-gold-500/60')
                        }
                      >
                        {phaseLabel}
                      </span>
                    )}
                    {p?.error && (
                      <span className="chip border-blood-500/60 text-blood-400">{p.error}</span>
                    )}
                  </div>
                  <div className="mt-2 h-2 rounded bg-ink-800 overflow-hidden border border-arcane-500/20">
                    <div
                      className={
                        'h-full transition-[width] duration-200 ' +
                        (p?.phase === 'morph'
                          ? 'bg-gradient-to-r from-arcane-400 to-arcane-600'
                          : 'bg-gradient-to-r from-gold-400 to-gold-600')
                      }
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {p && (
                    <div className="mt-1 font-mono text-[11px] text-white/60">
                      {p.fetched.toLocaleString('fr-FR')} / {p.total.toLocaleString('fr-FR')}
                      {p.done ? ' · OK' : ' · en cours'}
                    </div>
                  )}
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    className="btn-ghost text-xs"
                    disabled={isBusy}
                    onClick={() => handleSyncOne(spec.key)}
                    title="Fetch DofusDB + transform"
                  >
                    🔄 Sync
                  </button>
                  <button
                    className="btn-ghost text-xs"
                    disabled={isBusy || count === 0}
                    onClick={() => handleMorphOne(spec.key)}
                    title="Ré-applique la transformation"
                  >
                    🔧 Morph
                  </button>
                  <button
                    className="btn-ghost text-xs"
                    disabled={count === 0}
                    onClick={() => exportResourceJson(spec.key)}
                    title="Télécharger le JSON"
                  >
                    💾 Export
                  </button>
                  {persisted && (
                    <button
                      className="btn-ghost text-xs"
                      onClick={() => handleHydrateOne(spec.key)}
                      title="Re-peupler IndexedDB depuis le JSON sur disque"
                    >
                      📥 Hydrate
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function formatRel(ts: number): string {
  const diff = Date.now() - ts
  const s = Math.floor(diff / 1000)
  if (s < 60) return `il y a ${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `il y a ${m}min`
  const h = Math.floor(m / 60)
  if (h < 24) return `il y a ${h}h`
  const d = Math.floor(h / 24)
  return `il y a ${d}j`
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ko`
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`
}
