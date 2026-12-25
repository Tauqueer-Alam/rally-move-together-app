import { get, put, del, BlobPreconditionFailedError } from '@vercel/blob'
import { createHmac } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { service, handleApi } from './service.mjs'
import { createCoach } from './gemini.mjs'

// Always read directly from private storage. Concurrent functions must retry
// against the winning version instead of blindly replacing another edit.
export function privateStore(blobs = { get, put, del }) {
  return {
    async edit(key, change) {
      const path = 'rally/v1/' + key + '.json'
      for (let attempt = 0; attempt < 5; attempt++) {
        const old = await blobs.get(path, { access: 'private', useCache: false })
        if (old && !old.blob?.etag) throw Error('Storage version missing')
        const snapshot = old ? await new Response(old.stream).json() : null
        const { value, reply } = change(snapshot)
        if (value === undefined) return reply
        try {
          if (value === null) {
            if (old) await blobs.del(old.blob.url, { ifMatch: old.blob.etag })
          } else {
            await blobs.put(path, JSON.stringify(value), {
              access: 'private', addRandomSuffix: false, contentType: 'application/json',
              ...(old ? { allowOverwrite: true, ifMatch: old.blob.etag } : { allowOverwrite: false })
            })
          }
          return reply
        } catch (error) {
          if (attempt === 4 || (old && !(error instanceof BlobPreconditionFailedError))) throw error
          await wait(60 * (attempt + 1) + Math.random() * 80)
        }
      }
    }
  }
}

// One bounded counter for the entire public deployment. No raw addresses,
// conversations or activity details are recorded in this object.
export function reserveGeneration(store, ip, secret, now = new Date()) {
  const date = now.toISOString().slice(0,10)
  const client = createHmac('sha256', secret).update(date + ':' + ip).digest('hex')
  return store.edit('ai-budget', previous => {
    const value = previous?.date === date ? previous : { date, total: 0, clients: {} }
    const used = value.clients[client] || 0
    if (value.total >= 60 || used >= 12) return { reply: false }
    value.clients[client] = used + 1
    value.total++
    return { value, reply: true }
  })
}

const store = privateStore()
const route = service(store, createCoach(), ip => reserveGeneration(store, ip, process.env.BLOB_READ_WRITE_TOKEN))
export function handler(chat) {
  return (req, res) => {
    const address = req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown'
    return handleApi(req, res, route, chat, address.split(',')[0].trim())
  }
}
