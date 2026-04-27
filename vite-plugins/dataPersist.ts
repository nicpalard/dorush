// Plugin Vite (dev only) qui expose /api/data/... pour lire/écrire des JSONs
// sur disque dans ./data/. Utilisé par la persistance SpeedRush pour garder
// les syncs entre sessions sans dépendre de File System Access API.

import type { Plugin, ViteDevServer } from 'vite'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

const BASE = '/api/data'
const BLOB_BASE = '/api/blob'

// Répertoires binaires autorisés sous ./data/. Permet d'ajouter d'autres types
// de blobs (monster-images, map-tiles, whatever) sans rouvrir le middleware.
const BLOB_DIRS = new Set(['monster-images'])

function sanitizeResource(name: string): string | null {
  // Accepte alpha-num, tirets, underscores uniquement — pas de slash ni de dot
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) return null
  return name
}

function sanitizeBlobId(name: string): string | null {
  // On stocke par id numérique uniquement — élimine tout risque de path
  // traversal (`..`, `/`, etc.)
  if (!/^\d+$/.test(name)) return null
  return name
}

async function readBody(req: IncomingMessage, limit = 200 * 1024 * 1024): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error(`Payload trop gros (> ${limit} octets)`))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    req.on('error', reject)
  })
}

async function readBinaryBody(
  req: IncomingMessage,
  limit = 10 * 1024 * 1024,
): Promise<Buffer> {
  return await new Promise<Buffer>((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error(`Blob trop gros (> ${limit} octets)`))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

export function dataPersistPlugin(options: { dir?: string } = {}): Plugin {
  let dataDir: string

  return {
    name: 'speedrush-data-persist',
    apply: 'serve', // dev server uniquement
    configResolved(config) {
      dataDir = path.resolve(config.root, options.dir ?? 'data')
    },
    configureServer(server: ViteDevServer) {
      // --------- API binaire : /api/blob/<dir>/<id> (ex: monster-images/31) ---------
      server.middlewares.use(BLOB_BASE, async (req, res) => {
        try {
          await fs.mkdir(dataDir, { recursive: true })

          const url = new URL(req.url ?? '/', 'http://localhost')
          const pathname = url.pathname.replace(/^\/+|\/+$/g, '')
          const method = (req.method ?? 'GET').toUpperCase()
          const parts = pathname.split('/').filter(Boolean)

          const dirName = parts[0]
          if (!dirName || !BLOB_DIRS.has(dirName)) {
            sendJson(res, 400, { error: `Dossier blob non autorisé: ${dirName}` })
            return
          }
          const blobDir = path.join(dataDir, dirName)
          await fs.mkdir(blobDir, { recursive: true })

          // GET /<dir> → liste des ids persistés
          if (parts.length === 1 && method === 'GET') {
            const files = await fs.readdir(blobDir)
            const ids: number[] = []
            for (const f of files) {
              const m = /^(\d+)\.png$/.exec(f)
              if (m) ids.push(Number(m[1]))
            }
            sendJson(res, 200, { dir: dirName, count: ids.length, ids })
            return
          }

          const idRaw = parts[1]
          const id = idRaw ? sanitizeBlobId(idRaw) : null
          if (!id) {
            sendJson(res, 400, { error: 'ID blob invalide (numérique attendu)' })
            return
          }
          const file = path.join(blobDir, `${id}.png`)

          if (method === 'GET') {
            try {
              const data = await fs.readFile(file)
              res.statusCode = 200
              res.setHeader('Content-Type', 'image/png')
              res.setHeader('Cache-Control', 'public, max-age=31536000')
              res.end(data)
            } catch (err) {
              if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
                sendJson(res, 404, { error: 'Blob absent', dir: dirName, id })
              } else {
                throw err
              }
            }
            return
          }

          if (method === 'PUT' || method === 'POST') {
            const buf = await readBinaryBody(req)
            await fs.writeFile(file, buf)
            sendJson(res, 200, { ok: true, dir: dirName, id, bytes: buf.length })
            return
          }

          if (method === 'DELETE') {
            try {
              await fs.unlink(file)
            } catch (err) {
              if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
            }
            sendJson(res, 200, { ok: true })
            return
          }

          sendJson(res, 405, { error: 'Méthode non autorisée' })
        } catch (err) {
          sendJson(res, 500, { error: (err as Error).message })
        }
      })

      // --------- API JSON historique : /api/data/<resource> ---------
      server.middlewares.use(BASE, async (req, res) => {
        try {
          await fs.mkdir(dataDir, { recursive: true })

          const url = new URL(req.url ?? '/', 'http://localhost')
          const pathname = url.pathname.replace(/^\/+|\/+$/g, '')
          const method = (req.method ?? 'GET').toUpperCase()

          // GET /api/data  → liste des ressources persistées + meta
          if (pathname === '' && method === 'GET') {
            const files = await fs.readdir(dataDir)
            const resources: Array<{ key: string; size: number; modified: number }> = []
            for (const f of files) {
              if (!f.endsWith('.json')) continue
              const full = path.join(dataDir, f)
              const st = await fs.stat(full)
              resources.push({
                key: f.replace(/\.json$/, ''),
                size: st.size,
                modified: st.mtimeMs,
              })
            }
            sendJson(res, 200, { enabled: true, folder: dataDir, resources })
            return
          }

          // /<resource>
          const resourceKey = sanitizeResource(pathname)
          if (!resourceKey) {
            sendJson(res, 400, { error: 'Nom de ressource invalide' })
            return
          }
          const file = path.join(dataDir, `${resourceKey}.json`)

          if (method === 'GET') {
            try {
              const data = await fs.readFile(file, 'utf-8')
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.end(data)
            } catch (err) {
              if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
                sendJson(res, 404, { error: 'Fichier absent', resource: resourceKey })
              } else {
                throw err
              }
            }
            return
          }

          if (method === 'PUT' || method === 'POST') {
            const body = await readBody(req)
            // Valide que le body est JSON (ne stocke pas de garbage)
            try {
              JSON.parse(body)
            } catch {
              sendJson(res, 400, { error: 'Body non-JSON' })
              return
            }
            await fs.writeFile(file, body, 'utf-8')
            sendJson(res, 200, { ok: true, resource: resourceKey, bytes: body.length })
            return
          }

          if (method === 'DELETE') {
            try {
              await fs.unlink(file)
            } catch (err) {
              if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
            }
            sendJson(res, 200, { ok: true })
            return
          }

          sendJson(res, 405, { error: 'Méthode non autorisée' })
        } catch (err) {
          sendJson(res, 500, { error: (err as Error).message })
        }
      })
    },
  }
}
