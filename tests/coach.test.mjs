import { test } from 'node:test'
import assert from 'node:assert/strict'
import { day, sampleRoom, addActivity } from '../public/core.js'
import { coachPlan, coachWeek, ratedMoves, learnMinutes, squadMission } from '../public/coach.js'

const now = new Date(2026, 11, 24, 12).getTime()
const today = day(now)
const profile = { minutes: 5, focus: -1 }
const plan = (options = {}) => coachPlan({ profile, history: [], today, ...options })
const entry = (days, extras = {}) => ({ at: now - days * 86400000, move: 0, minutes: 5, steps: 1, ...extras })

test('coach cold start, check-in and comeback respect available time', () => {
  assert.equal(plan().minutes, 5)
  assert.equal(plan({ energy: 2 }).move, 2)
  assert.equal(plan({ energy: 0 }).minutes, 3)
  const back = plan({ input: 'I missed three days, I’m tired and have only five minutes' })
  assert.deepEqual([back.move, back.minutes, back.back], [1, 3, true])
  assert.equal(plan({ history: [entry(5)], limit: 1 }).minutes, 1)
  assert.equal(plan({ input: 'I have ten minutes', history: [entry(3)] }).minutes, 3)
  assert.equal(plan({ input: 'two minutes at my desk', limit: 5 }).minutes, 2)
  assert.equal(plan({ history: [entry(1)] }).back, false)
})

test('changing activity never removes explicit limits or symptom stops', () => {
  assert.equal(plan({ input: 'at my desk', swap: 5 }).move, 1)
  assert.ok(plan({ input: 'my knee hurts' }).error)
  for (let swap = 0; swap < 5; swap++) {
    const result = plan({ input: 'no walking or dancing', swap })
    assert.ok([1,3].includes(result.move))
  }
})

test('nearest neighbor estimate learns from rating direction and favors similar moves', () => {
  const minutes = effort => learnMinutes([entry(0, { effort, energy: 1 })], 0, 1, 5, today).minutes
  assert.deepEqual([minutes(0), minutes(1), minutes(2)], [6,5,3])
  const history = [entry(0, { effort: 0, move: 2 }), entry(0, { effort: 2, move: 0 })]
  assert.ok(learnMinutes(history, 0, 1, 5, today).minutes < learnMinutes(history, 2, 1, 5, today).minutes)
  assert.equal(learnMinutes(Array(10).fill(history[0]), 0, 1, 5, today).count, 5)
  assert.equal(ratedMoves([entry(1),entry(2, { effort: 6 })]).length, 0)
})

test('too hard always shortens the next suggestion within a one minute floor', () => {
  for (const minutes of [1,2,3,5,15]) {
    const history = [entry(0, { minutes, effort: 2 })]
    const result = plan({ history, profile: { minutes: 15, focus: 3 } })
    assert.ok(result.minutes >= 1 && result.minutes <= Math.max(1, minutes - 1))
    assert.equal(result.move, 1)
    assert.match(result.reason, /Too hard/)
  }
  assert.equal(plan({ history: [entry(0, { effort: 0 })], limit: 5 }).minutes, 5)
})

test('weekly insight counts active dates once, includes today and excludes older entries', () => {
  const summary = coachWeek([entry(0),entry(0, { steps: 2 }),entry(6),entry(7),entry(18)], today)
  assert.deepEqual(summary.bars, [5,0,0,0,0,0,10])
  assert.equal(summary.days, 2)
  assert.equal(summary.minutes, 15)
  assert.equal(summary.relays, 1)
  assert.match(summary.insight, /1 more day/)
  assert.equal(coachWeek([], today).minutes, 0)
})

test('squad missions use only turns on the current climb and never expose ratings', () => {
  const room = sampleRoom({ id: 'me', name: 'Alex', face: 0 }, now)
  assert.match(squadMission(room, 'me').title, /3\/4/)
  const e = addActivity(room, 'me', { id: 'move-012', move: 1, minutes: 3, effort: 2, energy: 0 })
  assert.equal('effort' in e || 'energy' in e, false)
  assert.equal(squadMission(room, 'b').title, 'Reach Pine Peak')
  addActivity(room, 'b', { id: 'move-013', move: 0, minutes: 2 })
  assert.match(squadMission(room, 'b').title, /0\/4/)
  assert.equal(squadMission({ people: [{ id: 'a' }], total: 0, events: [] }, 'a').invite, true)
})
