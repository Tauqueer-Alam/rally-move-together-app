import { test } from 'node:test'
import assert from 'node:assert/strict'
import { day, sampleRoom, addActivity, nextNote, noteVisible } from '../public/core.js'
import { planMove } from '../public/planner.js'
import { storyFacts } from '../public/story.js'

const match = input => planMove(input, { focus: -1, minutes: 5 }, [])
const seed = () => sampleRoom({ id: 'me', name: 'Alex', face: 0 })
const finish = { id: 'move-0001', move: 2, minutes: 2, note: { phrase: 1, stage: 1 } }

test('Ask Rally recognizes space, energy, activity and exact minutes', () => {
  const examples = [
    ['two minutes at my desk', 1, 2],
    ['I have 2 minutes for a seated desk stretch.', 1, 2],
    ['I have 5 minutes for an easy walk.', 0, 5],
    ['I have 4min between meetings', 1, 4],
    ['Try a one-minute stroll around campus', 0, 1],
    ['10 mins of strength training, no weights', 3, 10],
    ['I feel bored, only 6 minutes', 2, 6],
    ['Low energy today', 1, 3],
    ['Need fresh air', 0, 5],
    ['7 minutes of dancing', 2, 7],
    ['Build upper body strength at home', 3, 5]
  ]
  for (const [input, move, time] of examples) {
    const r = match(input)
    assert.deepEqual([r.move,r.minutes,r.matched], [move,time,true], input)
  }
})

test('negative lists override the goal and positive words', () => {
  const r = planMove('no walking or dancing, music please', { focus: 2, minutes: 3 }, [])
  assert.ok([1,3].includes(r.move))
  assert.equal(match('No walking, dancing, or stretching').move, 3)
  assert.equal(match('no easy walk, desk stretch or dance').move, 3)
  assert.equal(match("I can’t stand, but have energy").move, 1)
  assert.notEqual(match('No wall, need some strength').move, 3)
  assert.ok(match('no walking or dancing, no strength or stretching').error)
  assert.ok(match('at my desk, no stretching').error)
})

test('unmatched text uses the profile and comeback cap with an explicit fallback', () => {
  const result = planMove('zebra', { focus: 3, minutes: 10 }, [{ at: Date.now(), move: 0 }], day() + 4)
  assert.equal(result.matched, false)
  assert.equal(result.move, 3)
  assert.equal(result.minutes, 3)
})

test('planner bounds duration and refuses symptom requests', () => {
  assert.equal(match('45 minute walk').minutes, 15)
  for (const text of ['', '90 seconds', '0 min', '1.5 min', '-2 min', 'my arms hurt', 'my foot hurts', 'I have knee pain']) {
    assert.ok(match(text).error, text)
  }
})

test('a note for the next friend opens at the selected fraction of any workout', () => {
  const room = seed()
  assert.equal(nextNote(room, 'me').by, 'a')
  addActivity(room, 'me', finish)
  assert.equal(nextNote(room, 'me'), null)
  const note = nextNote(room, 'b')
  assert.equal(note.by, 'me')
  assert.equal(noteVisible(note, 0.499), false)
  assert.equal(noteVisible(note, 0.5), true)
  assert.equal(noteVisible({ stage: 2 }, 0.74), false)
  assert.equal(noteVisible({ stage: 2 }, 0.75), true)
  assert.equal(noteVisible({ stage: 0 }, 0), true)
  addActivity(room, 'b', { ...finish, id: 'move-0002', note: null })
  assert.equal(nextNote(room, 'b'), null)
  assert.equal(nextNote(room, 'c').id, finish.id)
})

test('reject invalid notes before changing the score and preserve the first note on retry', () => {
  const room = seed()
  for (const note of [{}, { stage: '1', phrase: 0 }, { stage: 0, phrase: -1 }, { stage: 4, phrase: 1 }, 'test']) {
    assert.throws(() => addActivity(room, 'me', { ...finish, note }))
  }
  assert.equal(room.total, 6)
  addActivity(room, 'me', finish)
  assert.deepEqual(addActivity(room, 'me', { ...finish, note: null }).note, finish.note)
  assert.equal(room.total, 8)
})

test('story marks the completed summit, omitting identifiers and squad data', () => {
  const f = storyFacts({ ...finish, at: 123456, steps: 2, total: 11, by: 'private', squad: 'private', token: 'private' })
  assert.equal(f.mountain, 'Pine Peak')
  assert.equal(f.position, 10)
  assert.equal(f.caption, 'SUMMIT REACHED')
  assert.equal(f.steps, '+2 steps')
  assert.equal(f.minutes, '2 MIN')
  assert.equal(JSON.stringify(f).includes('private'), false)
  assert.equal('note' in f, false)
})
