import { createHash, randomBytes } from 'node:crypto'
import { addActivity, cheer, challenge } from './public/core.js'

const digest = value => createHash('sha256').update(value).digest('hex')
const fail = (status, error) => ({ status, body: { error } })

class InputError extends Error {}

function label(input, max) {
  if (typeof input !== 'string' || !input.trim() || input.trim().length > max || /[\p{C}]/u.test(input)) {
    throw new InputError('Use a short name, up to ' + max + ' characters.')
  }
  return input.trim()
}

function identity(body) {
  if (![0,1,2,3].includes(body.face)) throw new InputError('Pick an avatar.')
  return { name: label(body.name, 16), face: body.face }
}

// The storage adapter may re-run this operation after a concurrent write.
// Only the winning edit and its response are returned to the caller.
function squad(store, body, authorization) {
  const { action } = body
  const creating = action === 'create'
  const code = creating ? randomBytes(5).toString('hex').toUpperCase() : body.code
  if (typeof code !== 'string' || !/^[0-9A-F]{10}$/.test(code)) throw new InputError('Check the 10-character invite code.')
  const joining = action === 'join' || creating
  const token = authorization?.match(/^Bearer ([a-f0-9]{48})$/)?.[1]
  if (!joining && !token) throw new InputError('Open the invite again to join this squad.')
  const profile = joining || action === 'profile' ? identity(body) : null
  return store.edit(code, previous => {
    if (!creating && !previous) throw new InputError('Squad not found. Check the code or try the original invite link.')
    if (creating && previous) throw new InputError('Try creating the squad again.')
    const value = previous || { keys: {}, room: { name: label(body.title, 24), total: 0, people: [], events: [] } }
    const { keys, room } = value
    const reply = { room }
    if (joining) {
      if (room.people.length >= 6) throw new InputError('This squad has six people already.')
      const id = randomBytes(8).toString('hex')
      const secret = randomBytes(24).toString('hex')
      keys[digest(secret)] = id
      room.people.push({ id, ...profile })
      reply.session = { code, id, token: secret }
    } else {
      // Older local SQLite databases stored raw tokens. Migrate on first write.
      const hash = digest(token)
      const id = keys[hash] || keys[token]
      if (!id) throw new InputError('Open the invite again to join this squad.')
      if (action === 'sync') return { reply }
      if (keys[token]) {
        keys[hash] = id
        delete keys[token]
      }
      try {
        switch (action) {
          case 'challenge': challenge(room, id, body); break
          case 'log': reply.event = addActivity(room, id, body); break
          case 'cheer': cheer(room, id, body.id, body.active === true); break
          case 'profile': Object.assign(room.people.find(p => p.id === id), profile); break
          case 'leave': {
            delete keys[hash]
            room.people = room.people.filter(p => p.id !== id)
            room.events = room.events.filter(e => e.by !== id)
            for (const event of room.events) delete event.cheers[id]
            room.challenges = room.challenges?.filter(c => c.from !== id && c.to !== id)
            // Keep the earned climb total. Delete the record when everyone leaves.
            return { value: room.people.length ? value : null, reply: { left: true } }
          }
          default: throw new InputError('Unknown action.')
        }
      } catch (error) {
        if (error.constructor === Error) throw new InputError(error.message)
        throw error
      }
    }
    // Limit the synced feed, without resetting the aggregate climb.
    room.events = room.events.slice(0, 300)
    if (room.challenges) {
      let closed = 0
      room.challenges = room.challenges.filter(c => ['pending','active'].includes(c.status) || ++closed <= 60)
    }
    return { value, reply }
  })
}

// Short bursts are limited per running instance. Production also reserves
// AI slots in the private store, shared by all instances and deployments.
export function service(store, coach, reserveAI) {
  const clients = new Map()
  function allowed(ip, group, limit) {
    const bucket = Math.floor(Date.now() / 60000)
    const key = group + digest(ip)
    if (clients.size > 5000) {
      for (const [k,v] of clients) if (v.bucket !== bucket) clients.delete(k)
      if (clients.size > 5000 && !clients.has(key)) return false
    }
    if (clients.get(key)?.bucket !== bucket) clients.set(key, { bucket, count: 0 })
    return ++clients.get(key).count <= limit
  }

  return async ({ chat, method, headers, ip, signal, read }) => {
    if (method === 'GET' && chat) return { status: 200, body: { enabled: coach.enabled } }
    if (method !== 'POST') return fail(405, 'Use POST.')
    if (!/^application\/json(?:;|$)/i.test(headers['content-type'] || '')) return fail(400, 'Expected JSON.')
    if (headers['sec-fetch-site'] === 'cross-site' || (headers.origin &&
      !['http://', 'https://'].some(p => headers.origin === p + headers.host))) return fail(403, 'origin')
    const max = chat ? 8192 : 2048
    if (Number(headers['content-length']) > max) return fail(413, 'Request too large.')
    const limited = fail(429, chat ? 'busy' : 'Too many requests. Please try again in a minute.')
    if (!allowed(ip, chat ? 'coach' : 'app', chat ? 8 : 120)) return limited
    let body
    try {
      body = await read(max)
      if (!body || typeof body !== 'object' || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > max) {
        return fail(400, 'invalid')
      }
    } catch { return fail(400, 'invalid') }
    try {
      if (chat) {
        return await coach.ask(body, signal, reserveAI ? () => reserveAI(ip) : undefined)
      }
      if (['create','join'].includes(body.action) && !allowed(ip, 'join', 12)) return limited
      const data = await squad(store, body, headers.authorization)
      return { status: 200, body: data }
    } catch (error) {
      if (error instanceof InputError) return fail(400, error.message)
      return fail(503, chat ? 'unavailable' : 'Squad storage is temporarily unavailable. Please retry.')
    }
  }
}

export async function readJson(req, max) {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
      if (Buffer.byteLength(req.body) > max) throw Error('Request too large.')
      return JSON.parse(req.body.toString())
    }
    return req.body
  }
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > max) throw Error('Request too large.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function handleApi(req, res, route, chat, ip) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'private, no-store')
  const cancel = new AbortController()
  res.once('close', () => cancel.abort())
  const result = await route({ chat, method: req.method, headers: req.headers, ip, signal: cancel.signal,
    read: max => readJson(req, max) })
  if (result.status === 429) res.setHeader('Retry-After', '60')
  res.statusCode = result.status
  res.end(JSON.stringify(result.body))
}
