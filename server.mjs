import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { service, handleApi } from './service.mjs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

import { createCoach } from './gemini.mjs'

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml',
  webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain' }
const files = ['index.html', 'app.js', 'core.js', 'icons.js', 'planner.js', 'coach.js', 'chat.js', 'insights.js', 'story.js', 'style.css', 'assets/logo.svg',
  'assets/manrope.woff2', 'assets/OFL.txt', 'assets/avatars.webp', 'assets/alpine.webp', 'assets/moves.webp']
const staticFiles = new Map(files.map(file => ['/' + file, new URL('public/' + file, import.meta.url)]))

export function makeServer(database = process.env.DB_PATH || 'rally.sqlite', coach = createCoach()) {
  const db = new DatabaseSync(database)
  db.exec('CREATE TABLE IF NOT EXISTS squads (code TEXT PRIMARY KEY, data TEXT NOT NULL)')
  const load = db.prepare('SELECT data FROM squads WHERE code=?')
  const save = db.prepare('INSERT OR REPLACE INTO squads VALUES (?, ?)')
  const remove = db.prepare('DELETE FROM squads WHERE code=?')
  const route = service({
    edit(code, change) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const row = load.get(code)
        const { value, reply } = change(row ? JSON.parse(row.data) : null)
        if (value === null) remove.run(code)
        else if (value !== undefined) save.run(code, JSON.stringify(value))
        db.exec('COMMIT')
        return reply
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }, coach)

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    const path = req.url.split('?')[0]
    const chat = path === '/api/coach'
    if (chat || path === '/api' || path === '/api/squad') {
      return handleApi(req, res, route, chat, req.socket.remoteAddress || 'local')
    }
    const file = path === '/' ? '/index.html' : path
    if (!staticFiles.has(file) || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[file.split('.').pop()])
    res.setHeader('Cache-Control', file.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache')
    res.end(readFileSync(staticFiles.get(file)))
  })
  server.on('close', () => db.close())
  return server
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url))) }
  catch (e) { if (e.code !== 'ENOENT') throw e }
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 4173)
  makeServer().listen(port, host, () => console.log('Rally is ready at http://' + host + ':' + port))
}
