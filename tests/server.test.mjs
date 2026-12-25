import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { makeServer } from '../server.mjs'

async function setup(t) {
  const server = makeServer(':memory:').listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  async function send(action, data, session = {}, expected = 200) {
    const reply = await fetch(url + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.token },
      body: JSON.stringify({ action, code: session.code, ...data })
    })
    assert.equal(reply.status, expected)
    return reply.json()
  }
  const { session: alex } = await send('create', { title: 'Morning Crew', name: 'Alex', face: 0 })
  const { session: riya } = await send('join', { code: alex.code, name: 'Riya', face: 1 })
  return { send, alex, riya, url }
}

test('a challenge requires consent and matching new saves from both authenticated members', async t => {
  const { send, alex, riya } = await setup(t)
  const { session: guest } = await send('join', { code: alex.code, name: 'Ray', face: 2 })
  const invite = { decision: 'send', id: 'pair-0001', to: riya.id, move: 1, minutes: 3 }
  await send('challenge', { ...invite, to: alex.id }, alex, 400)
  await send('challenge', { ...invite, minutes: 16 }, alex, 400)
  await send('challenge', { ...invite, move: -1 }, alex, 400)
  const created = await send('challenge', { ...invite, from: guest.id, done: { fake: 'id' } }, alex)
  assert.equal(created.room.challenges[0].from, alex.id)
  assert.equal((await send('challenge', invite, alex)).room.challenges.length, 1)
  await send('challenge', { ...invite, id: 'pair-0002', to: alex.id }, riya, 400)
  const accept = { id: invite.id, decision: 'accept' }
  await send('challenge', accept, alex, 400)
  await send('challenge', accept, guest, 400)
  const prior = { id: 'before-accept', move: 1, minutes: 3 }
  await send('log', prior, alex)
  await send('challenge', accept, riya)
  await send('log', prior, alex)
  await send('log', { ...prior, id: 'guest-saved' }, guest)
  await send('log', { ...prior, id: 'too-short', minutes: 2 }, alex)
  await send('log', { ...prior, id: 'different', move: 0 }, riya)
  assert.deepEqual((await send('sync', {}, riya)).room.challenges[0].done, {})
  const first = await send('log', { ...prior, id: 'first-move' }, alex)
  assert.deepEqual(first.room.challenges[0].done, { [alex.id]: 'first-move' })
  const last = { ...prior, id: 'last-move', minutes: 4 }
  const second = await send('log', last, riya)
  assert.equal(second.room.challenges[0].status, 'complete')
  assert.equal(second.room.challenges[0].done[riya.id], last.id)
  assert.equal((await send('log', last, riya)).room.total, second.room.total)
  await send('challenge', { ...accept, decision: 'cancel' }, alex, 400)
})

test('declining or ending a challenge allows another invite without awarding a badge', async t => {
  const { send, alex, riya } = await setup(t)
  const invite = { decision: 'send', id: 'pair-0003', to: riya.id, move: 0, minutes: 1 }
  await send('challenge', invite, alex)
  await send('challenge', { ...invite, decision: 'decline' }, alex, 400)
  const declined = await send('challenge', { ...invite, decision: 'decline' }, riya)
  assert.equal(declined.room.challenges[0].status, 'declined')
  const next = { ...invite, id: 'pair-0004' }
  await send('challenge', next, alex)
  await send('challenge', { ...next, decision: 'accept' }, riya)
  const ended = await send('challenge', { ...next, decision: 'cancel' }, riya)
  assert.equal(ended.room.challenges[0].status, 'cancelled')
  assert.equal(ended.room.total, 0)
})

test('two browsers can join, move, cheer and sync without sharing credentials', async t => {
  const { send, alex, riya } = await setup(t)
  const one = { id: 'move-111', minutes: 1, move: 1 }
  const two = { ...one, id: 'move-222' }
  const first = await send('log', { ...one, steps: 100, by: riya.id }, alex)
  assert.equal(first.event.by, alex.id)
  assert.equal(first.event.steps, 1)
  await send('cheer', { id: one.id, active: true }, riya)
  const second = await send('log', two, riya)
  assert.equal(second.event.steps, 2)
  await send('log', one, alex)
  const { room } = await send('sync', {}, alex)
  assert.equal(room.total, 3)
  assert.equal(room.events.length, 2)
  assert.ok(room.events[1].cheers[riya.id])
  assert.equal(JSON.stringify(room).includes(riya.token), false)
  await send('profile', { name: 'Sky', face: 2 }, alex)
  assert.equal((await send('sync', {}, riya)).room.people[0].name, 'Sky')
})

test('invalid membership, full squads and private files are handled', async t => {
  const { send, alex, url } = await setup(t)
  await send('sync', { code: alex.code }, {}, 400)
  await send('join', { code: 'invalid', name: 'Ray', face: 0 }, {}, 400)
  for (let i = 0; i < 4; i++) await send('join', { code: alex.code, name: 'Sam' + i, face: i })
  await send('join', { code: alex.code, name: 'Sky', face: 0 }, {}, 400)
  assert.equal((await fetch(url + '/rally.sqlite')).status, 404)
  assert.equal((await fetch(url + '/')).status, 200)
})

test('simultaneous saves with the same ID score only once', async t => {
  const { send, alex } = await setup(t)
  const log = () => send('log', { move: 0, minutes: 5, id: 'same-event' }, alex)
  await Promise.all([log(),log(),log()])
  assert.equal((await send('sync', {}, alex)).room.total, 1)
})

test('a different member receives the note and only its preset fields', async t => {
  const { send, alex, riya } = await setup(t)
  const move = { move: 1, minutes: 2, id: 'trail-note' }
  await send('log', { ...move, note: { phrase: 99, stage: 1 } }, alex, 400)
  const note = { phrase: 3, stage: 1 }
  await send('log', { ...move, note: { ...note, customText: 'ignored' } }, alex)
  const { room } = await send('sync', {}, riya)
  assert.equal(room.total, 1)
  assert.deepEqual(room.events[0].note, note)
  assert.equal(room.events[0].by, alex.id)
})
