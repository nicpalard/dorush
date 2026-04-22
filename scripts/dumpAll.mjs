#!/usr/bin/env node
// Aspire toute la data DofusDB en JSON local dans ./data/.
//
// Stratégie : probe une liste large d'endpoints possibles, garde ceux qui
// répondent, et dump chaque endpoint page par page. Le format de sortie
// matche celui de la persistance applicative (`{resource, exportedAt, count, data}`)
// → l'app peut hydrater directement IndexedDB depuis ces fichiers au boot.
//
// Usage :
//   npm run dump              → dump complet avec probe
//   npm run dump -- --only monsters,items  → dump ciblé
//   npm run dump -- --skip items           → tout sauf ces endpoints
//   npm run dump -- --force                → re-dump même si le fichier existe déjà
//
// Les fichiers sont écrits au fur et à mesure (atomiquement via `.tmp`) pour
// pouvoir reprendre sans perdre ce qui est déjà aspiré.

import { promises as fs } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const API = 'https://api.dofusdb.fr'
const LANG = 'fr'
const PAGE_SIZE = 50
const OUT_DIR = path.resolve('./data')

// --- Endpoints connus (confirmés via l'app ou la doc DofusDB) ----------------
const CORE = [
  // Référentiels petits (priorité max — sync rapide, utiles pour les autres)
  'characteristics',
  'item-types',
  'item-super-types',
  'monster-races',
  'monster-super-races',
  'breeds',
  'jobs',
  'effects',
  'spell-variants',
  'spell-types',
  'achievement-categories',
  'areas',
  'subareas',
  'item-sets',

  // Contenu moyen
  'dungeons',
  'npcs',
  'quests',
  'spells',
  'achievements',
  'challenges',

  // Gros volumes
  'monsters',
  'achievement-objectives',
  'achievement-rewards',
  'items',
]

// --- Endpoints spéculatifs (probe pour découvrir ce qui existe en plus) ------
const PROBE = [
  // Cartographie
  'maps',
  'map-positions',
  'world-maps',
  'points-of-interest',
  'interactive-objects',

  // Craft / Recettes
  'recipes',
  'recipe-slots',

  // Sorts
  'spell-levels',
  'spell-states',
  'spell-pairs',

  // Cosmétique
  'titles',
  'ornaments',
  'emotes',
  'companions',
  'pets',
  'mounts',
  'harnesses',
  'costumes',

  // Quêtes
  'quest-steps',
  'quest-objectives',
  'quest-categories',

  // Autres référentiels
  'bonus-dungeons',
  'alignment-orders',
  'alignment-gifts',
  'documents',
  'almanax',
  'almanax-calendar',
  'monuments',
  'servers',
  'presets',
  'idols',
  'optional-features',
]

// --- Endpoints fiabilisés (inutile de probe, on sait qu'ils existent) --------
const WELL_KNOWN = new Set(CORE)

// --- Parsing args -----------------------------------------------------------
function parseArgs(argv) {
  const opts = { only: null, skip: new Set(), force: false, probe: true }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--only') opts.only = new Set(argv[++i].split(','))
    else if (a === '--skip') for (const k of argv[++i].split(',')) opts.skip.add(k)
    else if (a === '--force') opts.force = true
    else if (a === '--no-probe') opts.probe = false
  }
  return opts
}

// --- Utilitaires HTTP --------------------------------------------------------
async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`)
  return await res.json()
}

async function probeEndpoint(name) {
  try {
    const data = await fetchJson(`${API}/${name}?%24limit=1&lang=${LANG}`)
    if (data && typeof data === 'object' && 'total' in data && Array.isArray(data.data)) {
      return { exists: true, total: data.total }
    }
    return { exists: false }
  } catch {
    return { exists: false }
  }
}

// --- Dump d'un endpoint ------------------------------------------------------
async function dumpEndpoint(name, { force }) {
  const outFile = path.join(OUT_DIR, `${name}.json`)
  const tmpFile = `${outFile}.tmp`

  if (!force) {
    try {
      const stat = await fs.stat(outFile)
      if (stat.size > 0) {
        console.log(`[skip] ${name} (déjà présent, --force pour refaire)`)
        return
      }
    } catch {
      // fichier absent, on continue
    }
  }

  process.stdout.write(`[dump] ${name} `)
  const accumulated = []
  let skip = 0
  let total = 0

  while (true) {
    const url = `${API}/${name}?%24limit=${PAGE_SIZE}&%24skip=${skip}&lang=${LANG}`
    let page
    try {
      page = await fetchJson(url)
    } catch (err) {
      process.stdout.write(` ✗ ${err.message}\n`)
      return
    }
    total = page.total ?? 0
    const batch = Array.isArray(page.data) ? page.data : []
    accumulated.push(...batch)
    skip += batch.length
    const pct = total > 0 ? Math.round((skip / total) * 100) : 0
    process.stdout.write(`\r[dump] ${name} ${skip}/${total} (${pct}%)          `)
    if (batch.length === 0 || skip >= total) break
  }
  process.stdout.write('\n')

  const payload = {
    resource: name,
    exportedAt: new Date().toISOString(),
    count: accumulated.length,
    data: accumulated,
  }
  await fs.writeFile(tmpFile, JSON.stringify(payload))
  await fs.rename(tmpFile, outFile)
  const stat = await fs.stat(outFile)
  console.log(
    `[done] ${name} · ${accumulated.length.toLocaleString('fr-FR')} entries · ${(stat.size / 1024 / 1024).toFixed(1)} Mo`,
  )
}

// --- Main --------------------------------------------------------------------
async function main() {
  const opts = parseArgs(process.argv.slice(2))
  await fs.mkdir(OUT_DIR, { recursive: true })

  let endpoints = [...CORE]
  if (opts.probe) {
    console.log(`[probe] vérification de ${PROBE.length} endpoints spéculatifs…`)
    for (const name of PROBE) {
      const res = await probeEndpoint(name)
      if (res.exists) {
        endpoints.push(name)
        console.log(`[probe] ✓ ${name} (${res.total} entries)`)
      }
    }
  }

  if (opts.only) endpoints = endpoints.filter((e) => opts.only.has(e))
  endpoints = endpoints.filter((e) => !opts.skip.has(e))

  console.log(`\n${endpoints.length} endpoints à dumper dans ${OUT_DIR}\n`)

  const t0 = Date.now()
  for (const name of endpoints) {
    try {
      await dumpEndpoint(name, { force: opts.force })
    } catch (err) {
      console.error(`[fail] ${name} : ${err.message}`)
    }
  }
  const dt = ((Date.now() - t0) / 1000).toFixed(1)
  console.log(`\nDump terminé en ${dt}s.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
