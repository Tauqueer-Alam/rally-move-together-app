import { test } from 'node:test'
import assert from 'node:assert/strict'
import { privateStore, reserveGeneration } from '../cloud.mjs'
import { BlobPreconditionFailedError } from '@vercel/blob'
import { service } from '../service.mjs'
import { createCoach } from '../gemini.mjs'

function fixture() {
  const blobs = new Map()
  let version = 0
  const store = privateStore({
    async get(path, options) {
      assert.equal(options.access, 'private')
      assert.equal(options.useCache, false)
      const value = blobs.get(path)
      if (!value) return null
      return { stream: new Response(value.data).body, blob: { etag: value.etag, url: path } }
    },
    async put(path, data, options) {
      assert.equal(options.access, 'private')
      assert.equal(options.addRandomSuffix, false)
      const old = blobs.get(path)
      if (old && !options.allowOverwrite) throw new BlobPreconditionFailedError()
      if (old?.etag !== options.ifMatch) throw new BlobPreconditionFailedError()
      blobs.set(path, { data, etag: String(++version) })
    },
    async del(path, options) {
      if (blobs.get(path)?.etag !== options.ifMatch) throw new BlobPreconditionFailedError()
      blobs.delete(path)
    }
  })
  const route = service(store, createCoach({ apiKey: '' }))
  const send = (action, fields, member = {}) => route({
    method: 'POST', ip: 'example', chat: false,
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + member.token },
    read: async () => ({ action, code: member.code, ...fields })
  })
  return { store, send, blobs }
}

test('private storage retries simultaneous edits and stores only digests of session credentials', async () => {
  const { send, blobs } = fixture()
  const first = await send('create', { title: 'Climb', name: 'A', face: 0 })
  const a = first.body.session
  assert.ok(![...blobs.values()][0].data.includes(a.token))
  const b = (await send('join', { name: 'B', face: 1, code: a.code })).body.session
  const log = (id, member) => send('log', { id, move: 0, minutes: 2 }, member)
  const changes = await Promise.all([log('move-first', a),log('move-second', b)])
  assert.ok(changes.every(r => r.status === 200))
  const synced = await send('sync', {}, a)
  assert.equal(synced.body.room.total, 3)
  assert.equal(synced.body.room.events.length, 2)
  assert.equal((await log('move-first', a)).body.room.total, 3)
  assert.equal((await send('leave', {}, a)).body.left, true)
  assert.equal((await send('sync', {}, a)).status, 400)
  const remaining = (await send('sync', {}, b)).body.room
  assert.equal(remaining.people.length, 1)
  assert.equal(remaining.events.length, 1)
  assert.equal(remaining.total, 3)
  await send('leave', {}, b)
  assert.equal(blobs.size, 0)
})

test('AI use is bounded by a shared daily budget, including after a cold start', async () => {
  const { store, blobs } = fixture()
  const reserve = (ip, day = 1) => reserveGeneration(store, ip, 'fake', new Date(Date.UTC(2026,9,day)))
  for (let i = 0; i < 5; i++) {
    for (let n = 0; n < 12; n++) assert.equal(await reserve('address-' + i), true)
    assert.equal(await reserve('address-' + i), false)
  }
  assert.equal(await reserve('new-client'), false)
  assert.ok(![...blobs.values()][0].data.includes('address-'))
  assert.equal(await reserve('address-1', 2), true)
})

test('the AI limit fails closed on storage errors before authorizing a model request', async () => {
  let calls = 0
  const client = createCoach({ apiKey:'fake', request: async () => { calls++ } })
  const body = { message: 'Plan my week', weekday: 1 }
  const signal = new AbortController().signal
  assert.equal((await client.ask(body, signal, async () => false)).status, 429)
  assert.equal((await client.ask(body, signal, async () => { throw Error('storage offline') })).status, 503)
  assert.equal(calls, 0)
})
