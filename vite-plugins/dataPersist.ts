// Plugin Vite (dev only) qui expose /api/data/... pour lire/écrire des JSONs
// sur disque dans ./data/. Utilisé par la persistance SpeedRush pour garder
// les syncs entre sessions sans dépendre de File System Access API.

import type { Plugin, ViteDevServer } from 'vite'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

const BASE = '/api/data'

function sanitizeResource(name: string): string | null {
  // Accepte alpha-num, tirets, underscores uniquement — pas de slash ni de dot
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) return null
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
