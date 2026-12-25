import { moves, suggest, day } from './core.js'

// Example-based matching, deliberately limited to the four guided activities.
// Each row describes one move in the same order as the activity library.
const examples = [
  [
    'walk walking stroll around the block', 'outside outdoors fresh air sunny sunshine',
    'take some steps get moving indoors', 'a lunchtime walk around campus',
    'get out go for a walk in the park', 'walk around my room or hallway',
    'a quiet gentle stroll before dinner', 'legs moving light cardio',
    'bahar thoda walk karna hai', 'go outside clear my head'
  ],
  [
    'desk chair sitting seated office', 'loosen shoulders hands stretch stretching',
    'at work between meetings laptop desk', 'a quiet study break between classes',
    'relax unwind gentle movement', 'low energy feeling exhausted tired sleepy',
    'little space tiny room chair only', 'a quick reset while sitting down',
    'thak gaya tired desk par baitha', 'no energy for a workout need something gentle'
  ],
  [
    'dance dancing to my playlist', 'music song headphones rhythm beat',
    'bored fun playful something different', 'energetic upbeat high energy',
    'happy mood celebrate moving', 'fun break after studying',
    'a quick dance party with friends', 'dance to a song in my room',
    'masti gaana music dance', 'upbeat cardio moving to music'
  ],
  [
    'wall pushups push ups', 'strength training stronger muscles',
    'work my arms upper body strength', 'push against a sturdy wall',
    'something challenging strength at home', 'arm workout no weights',
    'build strength without equipment', 'easy standing pushups for beginners',
    'strength arms strong workout', 'try a few reps against the wall'
  ]
]

// "Easy" can describe any activity, even if only one example uses it.
const stopWords = new Set('a am an and are at be can do easy for get have i in is it just me min mins minute minutes my of on only please some something the this to want with workout'.split(' '))
function terms(text) {
  return new Set((text.toLowerCase().match(/[a-z]+/g) || []).filter(t => !stopWords.has(t)))
}

const samples = examples.flatMap((list, move) => list.map(s => ({ move, words: terms(s) })))
const weights = new Map()
for (const { words } of samples) {
  for (const word of words) weights.set(word, (weights.get(word) || 0) + 1)
}
for (const [word, count] of weights) {
  weights.set(word, Math.log((samples.length + 1) / (count + 1)) + 1)
}

// Binary term frequency with inverse document frequency. Rank each class by
// the cosine similarity of its nearest example, plus a smaller second vote.
function vector(words) {
  const values = new Map()
  let norm = 0
  for (const word of words) {
    const value = weights.get(word)
    if (!value) continue
    norm += value * value
    values.set(word, value)
  }
  for (const [word, value] of values) values.set(word, value / Math.sqrt(norm))
  return values
}
const vectors = samples.map(({ move, words }) => ({ move, v: vector(words) }))

function rank(text) {
  const query = vector(terms(text))
  const votes = moves.map(() => [])
  for (const { move, v } of vectors) {
    let similarity = 0
    for (const [word, weight] of query) similarity += weight * (v.get(word) || 0)
    votes[move].push(similarity)
  }
  return votes.map(scores => {
    const [a, b] = scores.sort((x, y) => y - x)
    return a + 0.3 * b
  })
}

const numbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'.split(' ')
function requestedTime(text) {
  const numbered = text.replace(/\b[a-z]+\b/g, word => numbers.includes(word) ? String(numbers.indexOf(word)) : word)
  const match = numbered.match(/(-?\d+(?:\.\d+)?)\s*[- ]?\s*(?:m|min|mins|minute|minutes)\b/)
  if (match) return Number(match[1])
  if (/\b(?:an?|a single)\s+(?:min|minute)\b/.test(text)) return 1
  if (/^\d+$/.test(numbered)) return Number(numbered)
  if (/\b(?:hours?|hrs?|seconds?|secs?|mins?|minutes?)\b/.test(numbered)) return NaN
  return null
}

const intents = [
  '(?:easy )?walk(?:ing)?|stroll(?:ing)?',
  '(?:desk )?stretch(?:es|ing)?|sitting|seated|chairs?',
  'danc(?:e|ing)|music',
  'walls?(?: push[ -]?ups?)?|push[ -]?ups?|strength'
]
// Parse lists as a unit so "no walking or dancing" excludes both moves.
// A clause ends when the next item is not a recognized activity.
function exclusions(text) {
  const excluded = new Set()
  const activity = '(?:' + intents.join('|') + ')'
  const list = new RegExp(`\\b(?:no|avoid|skip|without|don'?t want|do not want|can'?t|cannot|not|don'?t|unable to)(?: to| any| a| doing)* (${activity}(?:(?:,\\s*(?:(?:and|or) )?| (?:and|or) )${activity})*)\\b`, 'g')
  const clean = text.replace(list, (_,items) => {
    intents.forEach((intent,i) => {
      if (new RegExp(`\\b(?:${intent})\\b`).test(items)) excluded.add(i)
    })
    return ' '
  })
  return { clean, excluded }
}
const why = [
  'Take a few relaxed laps indoors or outside.',
  'You can stay seated and move your hands and shoulders.',
  'Step to your own beat. No routine or equipment needed.',
  'Try a few slow reps using a sturdy wall, with breaks.'
]

export function planMove(input, profile, history, date = day(), context = null) {
  const text = input.toLowerCase().trim().replaceAll('’', "'").replace(/\s+/g, ' ')
  if (!text) return { error: 'Tell me your time, space or energy first.' }
  if (/\b(pain|hurts?|injur\w*|dizzy|dizziness|sick|fever|faint\w*|surgery|medical|unwell|illness|dard)\b/.test(text)) {
    return { error: 'It’s fine to rest. Rally can’t assess symptoms or injuries. Your trail will be here when you’re ready.' }
  }
  const requested = requestedTime(text)
  // Let chat interpret phrases like "just a few minutes" without a number.
  const duration = context?.chat && Number.isNaN(requested) ? null : requested
  if (duration !== null && (!Number.isInteger(duration) || duration < 1)) {
    return { error: 'Try a whole number of minutes, like “2 min at my desk”.' }
  }
  const base = suggest(profile, history, date)
  const low = /\b(tired|exhausted|sleepy|gentle|thak|low energy|no energy)\b/.test(text) || context?.low
  const chair = /\b(seated only|stay seated|chair only|sitting only|can'?t stand|cannot stand|no standing|at (?:my |a |the )?desk)\b/.test(text)
  const { clean, excluded } = exclusions(text)
  if (chair) [0,2,3].forEach(i => excluded.add(i))
  if (low) [2,3].forEach(i => excluded.add(i))
  const scores = rank(clean)
  if (chair) scores[1] += 2
  const eligible = moves.map((_,i) => i).filter(i => !excluded.has(i))
  if (!eligible.length) return { error: 'None of the four moves fits those limits. You can rest or change the request.' }
  const matched = eligible.some(i => scores[i] >= 0.24)
  const preferred = eligible.includes(base.move) ? base.move : eligible[0]
  const move = matched ? eligible.reduce((best,i) => scores[i] > scores[best] ? i : best, preferred) : preferred
  const quick = /\b(quick|busy|short|rushed|hurry|low energy|tired|thak)\b/.test(text)
  const minutes = Math.min(15, duration ?? (quick || low ? Math.min(base.minutes, 3) : base.minutes))
  const reason = matched ? why[move] : preferred === base.move ? base.reason : 'Here’s another move to consider.'
  const timing = duration > 15 ? 'Rally caps each move at 15 minutes.'
    : duration !== null ? 'Using the time you gave me.'
    : base.back ? 'A shorter start after a break.'
    : quick || low ? 'Keeping this one short.' : 'Using your usual time.'
  const result = { move, minutes, reason, timing, matched }
  if (context) result.constraints = { eligible, duration, low: Boolean(low), quick }
  return result
}
