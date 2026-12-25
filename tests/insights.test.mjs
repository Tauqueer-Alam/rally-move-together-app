import { test } from 'node:test'
import assert from 'node:assert/strict'
import { day } from '../public/core.js'
import { calendarFile, reminderDue, weekSummary } from '../public/insights.js'

const date = (n, hour = 12, min = 0) => new Date(2026, 11, 29+n, hour, min)
const first = day(date(0))
const pick = { minutes: 2, move: 1 }
const plan = { first, reminder: '19:00', days: [pick, null, pick, pick, null, pick, null] }

test('reports include seven local dates and exclude identifying information', () => {
  const events = [[0,18], [0,12], [-6,10], [-7,22], [1,9]].map(([offset,hour]) =>
    ({ at: date(offset,hour).getTime(), ...pick, id: 'private', effort: 2, squad: 'private' }))
  assert.deepEqual(weekSummary(events, first), { days: 2, minutes: 6, byMove: [0,3,0,0], byTime: [1,1,1] })
  assert.equal(weekSummary([], first).days, 0)
})

test('reminders respect local dates, dismissals, completed moves and rest days', () => {
  assert.equal(reminderDue(plan, [], date(0,18,59)), false)
  assert.equal(reminderDue(plan, [], date(0,19)), true)
  assert.equal(reminderDue(plan, [], date(1,20)), false)
  assert.equal(reminderDue(plan, [], date(7,20)), false)
  assert.equal(reminderDue({ ...plan, dismissed: first }, [], date(0,19)), false)
  assert.equal(reminderDue({ ...plan, dismissed: first }, [], date(2,19)), true)
  assert.equal(reminderDue(plan, [{ ...pick, at: date(0,15) }], date(0,20)), false)
  assert.equal(reminderDue(plan, [{ ...pick, minutes: 1, at: date(0,15) }], date(0,20)), true)
  assert.equal(reminderDue({ ...plan, reminder: '' }, [], date(0,20)), false)
})

test('calendar contains only future plan activities and a local-time alarm for each', () => {
  const data = calendarFile(plan, date(0,20))
  assert.equal((data.match(/BEGIN:VEVENT/g) || []).length, 3)
  assert.equal((data.match(/TRIGGER:PT0S/g) || []).length, 3)
  assert.equal((data.match(/DURATION:PT2M/g) || []).length, 3)
  assert.match(data, /DTSTART:20270101T190000\r\n/)
  assert.doesNotMatch(data, /DTSTART:20261229|DTSTART:20261230/)
  assert.equal(calendarFile(plan, date(6,10)), '')
  assert.equal(calendarFile({ ...plan, reminder: '19:00\r\nInjected' }, date(0)), '')
})
