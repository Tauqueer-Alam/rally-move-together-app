// Shared by the UI and the server. One small activity always counts.
export const goal = 10

// Keep active conversations responsive without polling an abandoned tab.
export function syncDue(idleMs, sinceLastRead) {
  if (idleMs >= 180000) return false
  const interval = idleMs < 30000 ? 5000 : idleMs < 90000 ? 15000 : 60000
  // Allow a little clock jitter between five-second timer callbacks.
  return sinceLastRead >= interval - 200
}

export const durations = [1, 3, 5, 10, 15]
export const peaks = ['Pine Peak', 'Amber Ridge', 'Blue Summit', 'Dusk Point']
export const phrases = [
  'Your pace is perfect.',
  'Look at us showing up!',
  'One small move. Big team energy.',
  'I’m cheering for you!',
  'We’re closer with every step.',
  'You’ve got this. I’m with you.'
]
export const checkpoints = [
  { name: 'Start', at: 0 },
  { name: 'Halfway', at: 0.5 },
  { name: 'Last quarter', at: 0.75 }
]

function safeNote(note) {
  if (note == null) return null
  const { phrase, stage } = note
  if (!Number.isInteger(phrase) || !phrases[phrase] || !Number.isInteger(stage) || !checkpoints[stage]) {
    throw Error('Pick a trail note and a checkpoint.')
  }
  return { phrase, stage }
}

// A note is attached to the friend's saved turn, independent of the bonus.
// Snapshot it at the start so a later save can't change a running session.
export function nextNote(room, member) {
  for (const event of room.events) {
    if (event.by === member) break
    if (event.note) return { ...event.note, by: event.by, id: event.id }
  }
  return null
}

export function noteVisible(note, elapsed) {
  return Boolean(note && elapsed >= checkpoints[note.stage].at)
}
export const moves = [
  {
    name: 'Easy walk', action: 'walk', level: 'Easy', focus: 'Get moving',
    summary: 'A short walk indoors or outside.',
    cues: [
      'Choose a clear, level path. Start with a few slow steps.',
      'Walk at a pace that lets you chat. Short laps around the room count.',
      'Let your arms swing naturally and keep your shoulders relaxed.',
      'Slow down for the last few steps. Take a moment to breathe.'
    ]
  },
  {
    name: 'Desk stretch', action: 'stretch', level: 'Gentle', focus: 'Loosen up',
    summary: 'A seated break for your shoulders and hands.',
    cues: [
      'Sit comfortably with feet supported. Let your hands rest on your lap.',
      'Slowly roll your shoulders back in small circles. Relax between rolls.',
      'Open and close your hands gently. Stretch your fingers as far as feels easy.',
      'Let your arms rest and take a few easy breaths.'
    ]
  },
  {
    name: 'Dance break', action: 'dance', level: 'Easy', focus: 'Have fun',
    summary: 'Step to your own beat. No routine to learn.',
    cues: [
      'Find some space. Start by tapping one foot at a time.',
      'Try a small step to the side, bring your feet together and switch sides.',
      'Add a gentle arm swing or just keep tapping. Pick your own rhythm.',
      'Make each step a little smaller. Finish with a shoulder shake.'
    ]
  },
  {
    name: 'Wall push-ups', action: 'session', level: 'Steady', focus: 'Build strength',
    summary: 'A standing strength break using a sturdy wall.',
    cues: [
      'Face a sturdy wall about an arm’s length away. Place hands at shoulder height.',
      'Bend your elbows a little, lean toward the wall, then press back gently.',
      'Try a few slow repetitions with breaks. Stand closer to make it easier.',
      'Step away from the wall and relax your arms. Take a break.'
    ]
  }
]

export function climb(steps) {
  const index = Math.floor(steps / goal)
  const current = steps % goal
  return { index, current, name: peaks[index % peaks.length], left: goal - current }
}

export function reward(room, member) {
  return room.events.length && room.events[0].by !== member ? 2 : 1
}

// Activity IDs stay stable on retry, so a network timeout can't score twice.
export function addActivity(room, by, { id, move, minutes, note }, at = Date.now()) {
  const previous = room.events.find(e => e.id === id)
  if (previous) {
    if (previous.by !== by) throw Error('Activity ID already used.')
    return previous
  }
  if (!room.people.some(p => p.id === by) || !Number.isInteger(move) || !moves[move]
    || !Number.isInteger(minutes) || minutes < 1 || minutes > durations.at(-1)
    || typeof id !== 'string' || !/^[a-zA-Z0-9-]{8,50}$/.test(id)) {
    throw Error('Choose a move and a time from the list.')
  }
  const trailNote = safeNote(note)
  const steps = reward(room, by)
  room.total += steps
  const event = { id, by, move, minutes, at, steps, total: room.total, cheers: {} }
  if (trailNote) event.note = trailNote
  room.events.unshift(event)
  // Only a new save after acceptance can count. Retries return above.
  for (const c of room.challenges || []) {
    if (c.status !== 'active' || (by !== c.from && by !== c.to) ||
      c.move !== move || minutes < c.minutes || c.done[by]) continue
    c.done[by] = id
    c.updated = at
    if (c.done[c.from] && c.done[c.to]) c.status = 'complete'
  }
  return event
}

// A pair has at most one open challenge. Identity comes from the session,
// and only saved activities can fill the completion slots.
export function challenge(room, by, { id, to, move, minutes, decision }, at = Date.now()) {
  if (!room.people.some(p => p.id === by)) throw Error('Join this squad first.')
  const list = room.challenges ??= []
  const current = list.find(c => c.id === id)
  if (decision === 'send') {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{8,50}$/.test(id) ||
      !room.people.some(p => p.id === to && to !== by) ||
      !Number.isInteger(move) || !moves[move] || !Number.isInteger(minutes) || minutes < 1 || minutes > 15) {
      throw Error('Choose a squadmate, a move and 1 to 15 minutes.')
    }
    if (current) {
      if (current.from === by && current.to === to && current.move === move && current.minutes === minutes) return current
      throw Error('Challenge already exists.')
    }
    if (list.some(c => ['pending','active'].includes(c.status) &&
      [c.from,c.to].includes(by) && [c.from,c.to].includes(to))) {
      throw Error('You already have an open challenge together.')
    }
    const invite = { id, from: by, to, move, minutes, status: 'pending', updated: at, done: {} }
    list.unshift(invite)
    return invite
  }
  if (!current || ![current.from,current.to].includes(by)) throw Error('Choose one of your challenges.')
  const pending = current.status === 'pending'
  if (pending && by === current.to && ['accept','decline'].includes(decision)) {
    current.status = decision === 'accept' ? 'active' : 'declined'
  } else if (decision === 'cancel' && ((pending && by === current.from) || current.status === 'active')) {
    current.status = 'cancelled'
  } else {
    throw Error('This action is no longer available. Check Squad for updates.')
  }
  current.updated = at
  return current
}

export function cheer(room, by, id, active, now = Date.now()) {
  const event = room.events.find(e => e.id === id)
  if (!event || by === event.by || !room.people.some(p => p.id === by)) {
    throw Error('Choose a friend’s activity to cheer.')
  }
  if (active) event.cheers[by] ??= now
  else delete event.cheers[by]
}

// Use local calendar days, even across midnight or a daylight saving change.
export function day(time = Date.now()) {
  const date = new Date(time)
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
}

export function suggest(profile, history, today = day()) {
  const last = history[0]
  const back = Boolean(last && today - day(last.at) > 1)
  const focus = profile.focus
  const move = focus < 0 ? (last ? (last.move + 1) % moves.length : 0) : focus
  const minutes = back ? Math.min(3, profile.minutes) : profile.minutes
  const reason = back ? 'Welcome back. A short move is enough today.'
    : focus >= 0 ? 'Picked for your goal to ' + moves[focus].focus.toLowerCase() + '.'
    : last ? 'A change from your last move. Swap anytime.'
    : 'A simple first move, with no equipment needed.'
  return { move, minutes, reason, back }
}

export function sampleRoom(person, now = Date.now()) {
  const room = {
    name: 'Peak Pals', total: 0, events: [],
    people: [person, { id: 'a', name: 'Maya', face: 1 },
      { id: 'b', name: 'Kabir', face: 2 }, { id: 'c', name: 'Zoe', face: 3 }]
  }
  ;[['c', 3, 3, 1540], ['b', 1, 5, 420], ['b', 2, 10, 48], ['a', 0, 5, 12]]
    .forEach(([by, move, minutes, age], i) => {
      addActivity(room, by, { id: 'sample-0' + i, move, minutes }, now - age * 60000)
    })
  room.events[0].note = { phrase: 5, stage: 0 }
  cheer(room, 'b', 'sample-03', true, now - 600000)
  cheer(room, 'c', 'sample-03', true, now - 500000)
  cheer(room, 'a', 'sample-02', true, now - 1000000)
  return room
}
