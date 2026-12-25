import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createCoach } from '../gemini.mjs'
import { makeServer } from '../server.mjs'

const message = 'Try a tiny break.'
const sample = { message: 'I have 2 minutes at my desk', weekday: 4 }
const pick = { move: 'Desk stretch', minutes: 2 }
const rest = { move: 'Rest', minutes: 0 }
const call = (name, args) => ({ functionCall: { name, args: { message, ...args } } })
const response = (...parts) => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts } }] })
const mock = request => createCoach({ apiKey: 'test-only', model: 'gemini-test', request })
const ask = (coach, input = sample) => coach.ask(input, new AbortController().signal)

test('agent drafts challenges and reminder times without executing commands', async () => {
  const tool = (name, args) => ask(mock(() => response(call(name, args))))
  const days = [pick, rest, pick, rest, pick, rest, rest]
  assert.deepEqual((await tool('challenge_friend', { ...pick, to: 'someone' })).body,
    { message, challenge: { move: 1, minutes: 2 } })
  assert.deepEqual((await tool('show_report')).body, { message, review: true })
  assert.equal((await tool('build_week', { days, reminder: '19:00' })).body.reminder, '19:00')
  assert.equal((await tool('set_reminder', { reminder: '07:25' })).body.reminder, '07:25')
  assert.equal((await tool('set_reminder', { reminder: '24:01' })).status, 502)
  assert.equal((await tool('build_week', { days, reminder: 'javascript:alert(1)' })).status, 502)
})

test('weekly report sends only validated counts and accepts only a reflection and valid week', async () => {
  const report = { days: 2, minutes: 6, byMove: [1,1,0,0], byTime: [1,0,1], effort: 2, name: 'secret' }
  const input = { ...sample, report, history: [{ user: 'secret', coach: 'private' }] }
  const suggestion = { days: [pick, rest, pick, rest, pick, rest, rest], nextStep: 'Try another short walk.' }
  let sent
  const result = await ask(mock((url, options) => {
    sent = JSON.parse(options.body)
    return response(call('weekly_report', suggestion))
  }), input)
  assert.deepEqual(sent.tools[0].functionDeclarations.map(t => t.name), ['weekly_report'])
  const data = JSON.parse(sent.contents[0].parts[0].text)
  assert.equal(data.lastSevenDays.totalMoves, 2)
  assert.equal(data.lastSevenDays.evening, 1)
  assert.equal(data.lastSevenDays.effort, undefined)
  assert.equal(JSON.stringify(data).includes('secret'), false)
  assert.equal(JSON.stringify(data).includes(sample.message), false)
  assert.equal(result.body.nextStep, suggestion.nextStep)
  assert.equal(result.body.days.length, 7)
  assert.equal((await ask(mock(() => response(call('reply'))), input)).status, 502)
  for (const bad of [{ days: 3 }, { minutes: 31 }, { byTime: [1,1,1] }, { byMove: [1,1,0,'secret'] }]) {
    assert.equal((await ask(mock(() => {}), { ...input, report: { ...report, ...bad } })).status, 400)
  }
})

async function setup(t, coach) {
  const server = makeServer(':memory:', coach).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/coach'
  const send = (data, extra) => fetch(url, { method: 'POST',
    headers: { origin, 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(data) })
  return { origin, url, send }
}

test('only chat context and weekday reach Gemini, and only validated fields come back', async t => {
  let seen
  const coach = mock(async (url, options) => {
    seen = { url, ...options }
    return response(call('suggest_move', { ...pick, minutes: 9, extra: 'private' }))
  })
  const { send, origin, url } = await setup(t, coach)
  assert.deepEqual(await (await fetch(url)).json(), { enabled: true })
  assert.equal((await fetch(origin + '/.env')).status, 404)
  assert.equal((await fetch(origin + '/gemini.mjs')).status, 404)
  const history = [{ user: 'Hello', coach: 'Welcome', extra: 'private' }]
  const r = await send({ ...sample, profile: 'private', history, token: 'private' }, { Authorization: 'Bearer private' })
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { message, pick: { move: 1, minutes: 2 } })
  assert.equal(seen.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent')
  assert.equal(seen.headers['x-goog-api-key'], 'test-only')
  assert.equal(seen.headers.Authorization, undefined)
  assert.equal(seen.redirect, 'error')
  assert.equal(seen.body.includes('test-only'), false)
  const body = JSON.parse(seen.body)
  assert.equal(body.toolConfig.functionCallingConfig.mode, 'ANY')
  assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), {
    today: 'Thursday', recent: [{ user: 'Hello', coach: 'Welcome' }], request: sample.message
  })
})

test('disabled, invalid and cross-origin chat requests cannot trigger generation', async t => {
  let count = 0
  const { send } = await setup(t, mock(() => { count++ }))
  for (const bad of [{}, null, { ...sample, message: ' ' }, { ...sample, message: 'x'.repeat(401) },
    { ...sample, weekday: -1 }, { ...sample, history: [{}] }, { ...sample, history: Array(4).fill({ user: 'a', coach: 'b' }) }]) {
    assert.equal((await send(bad)).status, 400)
  }
  assert.equal((await send(sample, { origin: 'https://example.org' })).status, 403)
  assert.equal((await send(sample, { 'Content-Type': 'text/plain' })).status, 400)
  assert.equal(count, 0)
  const disabled = createCoach({ apiKey: '' })
  assert.equal(disabled.enabled, false)
  assert.equal((await ask(disabled)).body.error, 'disabled')
})

test('seven days are translated to local activities or rest, malformed weeks are rejected', async () => {
  const plan = days => ask(mock(() => response(call('build_week', { days }))))
  const days = [pick, pick, rest, pick, pick, rest, pick]
  const result = await plan(days)
  assert.equal(result.body.days.length, 7)
  assert.equal(result.body.days[2], null)
  assert.deepEqual(result.body.days[4], { move: 1, minutes: 2 })
  for (const invalid of [days.slice(1), Array(7).fill(pick), Array(7).fill(rest),
    [{ move: 'Sprint', minutes: 2 }, ...days.slice(1)], [{ move: 'Rest', minutes: 5 }, ...days.slice(1)]]) {
    assert.equal((await plan(invalid)).status, 502)
  }
})

test('chat rejects unknown tools, duplicate calls, impossible durations and moves outside stated constraints', async () => {
  for (const invalid of [[call('log', pick)], [call('reply'), call('reply')], [{ text: 'unstructured' }],
    ...[{ ...pick, move: 'Dance break' }, { ...pick, minutes: 22 }, { ...pick, minutes: 1.5 },
      { ...pick, minutes: -1 }].map(item => [call('suggest_move', item)])]) {
    assert.equal((await ask(mock(() => response(...invalid)))).status, 502)
  }
  assert.deepEqual((await ask(mock(() => response(call('reply'))))).body, { message })
})

test('symptom requests stay local and do not get a timer', async () => {
  let count = 0
  const result = await ask(mock(() => { count++ }), { message: 'I feel dizzy', weekday: 1 })
  assert.equal(result.body.local, true)
  assert.equal(result.body.pick, undefined)
  assert.equal(count, 0)
})

test('upstream errors are classified without returning raw responses or secrets', async () => {
  for (const [status, error] of [[429, 'quota'], [403, 'configuration'], [500, 'unavailable']]) {
    const result = await ask(mock(() => new Response('sensitive details', { status })))
    assert.deepEqual(result.body, { error })
  }
  const timeout = await ask(mock(() => { throw new DOMException('sensitive details', 'TimeoutError') }))
  assert.deepEqual(timeout.body, { error: 'timeout' })
})

test('the rolling generation budget is enforced before sending requests', async () => {
  const coach = mock(() => response(call('reply')))
  for (let n = 0; n < 12; n++) assert.equal((await ask(coach)).status, 200)
  assert.equal((await ask(coach)).body.error, 'busy')
})
