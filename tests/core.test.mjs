import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addActivity, cheer, climb, day, durations, moves, reward, sampleRoom, suggest, syncDue } from '../public/core.js'

test('one-minute test: changing the workout never changes the relay score', () => {
  // Compare every ordered pair of valid moves, holding the turn order fixed.
  // The control repeats the same member. The other case passes to a friend.
  const choices = moves.flatMap((_, move) =>
    Array.from({ length: durations.at(-1) }, (_, i) => ({ move, minutes: i + 1 })))
  for (const first of choices) {
    for (const second of choices) {
      for (const by of ['a', 'b']) {
        const room = { total: 0, people: [{ id: 'a' }, { id: 'b' }], events: [] }
        const opening = addActivity(room, 'a', { ...first, id: 'first-move' })
        const next = addActivity(room, by, { ...second, id: 'next-move' })
        assert.equal(opening.steps, 1)
        assert.equal(next.steps, by === 'a' ? 1 : 2)
        assert.equal(room.total, by === 'a' ? 2 : 3)
      }
    }
  }
})

test('squad updates slow down while idle and resume after interaction', () => {
  assert.equal(syncDue(1000, 5000), true)
  assert.equal(syncDue(35000, 5000), false)
  assert.equal(syncDue(35000, 15000), true)
  assert.equal(syncDue(95000, 15000), false)
  assert.equal(syncDue(150000, 60000), true)
  assert.equal(syncDue(180000, 120000), false)
  assert.equal(syncDue(0, 120000), true)
})

const make = () => sampleRoom({ id: 'me', name: 'Alex', face: 0 })
const pick = { id: 'activity-1', move: 1, minutes: 1 }

test('a short move counts and a retry does not add extra credit', () => {
  const room = make()
  assert.equal(room.total, 6)
  assert.equal(reward(room, 'me'), 2)
  assert.equal(addActivity(room, 'me', pick).steps, 2)
  assert.equal(addActivity(room, 'me', pick).total, 8)
  assert.equal(room.total, 8)
  assert.equal(addActivity(room, 'me', { ...pick, id: 'activity-2', minutes: 15 }).steps, 1)
  assert.equal(room.total, 9)
})

test('a relay across a summit carries the extra step to the next climb', () => {
  const room = make()
  room.total = 9
  const result = addActivity(room, 'me', pick)
  assert.deepEqual(climb(result.total), { index: 1, name: 'Amber Ridge', current: 1, left: 9 })
  assert.equal(climb(10).current, 0)
  assert.equal(climb(40).name, 'Pine Peak')
})

test('cheers are reversible and cannot be duplicated or given to yourself', () => {
  const room = make()
  const event = addActivity(room, 'me', pick)
  cheer(room, 'b', pick.id, true, 123)
  cheer(room, 'b', pick.id, true, 222)
  assert.deepEqual(event.cheers, { b: 123 })
  cheer(room, 'b', pick.id, false)
  assert.deepEqual(event.cheers, {})
  assert.throws(() => cheer(room, 'me', pick.id, true))
  assert.throws(() => cheer(room, 'x', pick.id, true))
})

test('invalid entries do not change the climb', () => {
  const room = make()
  for (const bad of [{ minutes: -3 }, { minutes: 16 }, { minutes: 0.5 }, { move: 5 }, { id: [] }]) {
    assert.throws(() => addActivity(room, 'me', { ...pick, ...bad }))
  }
  assert.equal(room.total, 6)
})

test('personal plan rotates, honors a fixed goal, and eases back in after a gap', () => {
  const now = new Date(2026,11,24,23,58).getTime()
  const history = [{ at: now, move: 0 }]
  const user = { minutes: 10, focus: -1 }
  assert.equal(suggest(user, []).move, 0)
  assert.equal(suggest(user, history, day(now) + 1).minutes, 10)
  assert.equal(suggest(user, history, day(now) + 1).move, 1)
  user.focus = 3
  const back = suggest(user, history, day(now) + 2)
  assert.equal(back.move, 3)
  assert.equal(back.back, true)
  assert.equal(back.minutes, 3)
  user.minutes = 1
  assert.equal(suggest(user, history, day(now) + 2).minutes, 1)
})
