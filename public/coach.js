import { climb, day, goal, moves, reward } from './core.js'
import { planMove } from './planner.js'

export const energyNames = ['Low', 'Steady', 'High']
export const effortNames = ['Too easy', 'Just right', 'Too hard']

// Ratings are private fields on personal history entries. Rebuild the model
// from those examples so an edit or deletion takes effect immediately.
export function ratedMoves(history) {
  return history.filter(e => Number.isInteger(e.effort) && effortNames[e.effort])
}

// Distance-weighted k-nearest-neighbor regression. Estimate a comfortable
// duration from up to five similar sessions, with one vote for the baseline.
export function learnMinutes(history, move, energy, baseline, today = day()) {
  const examples = ratedMoves(history).slice(0, 40).map(e => {
    const difference = Math.abs((e.energy ?? 1) - energy)
    const age = Math.max(0, today - day(e.at))
    const distance = (move === e.move ? 0 : 1) + difference * 1.5
      + Math.abs(Math.log(e.minutes / baseline)) + age / 14
    const weight = 1 / (1 + distance) ** 2
    // The labels describe direction, not a medically determined target.
    const change = e.effort === 2 ? -Math.ceil(e.minutes * 0.4)
      : e.effort === 0 ? Math.ceil(e.minutes * 0.2) : 0
    const target = Math.max(1, Math.min(e.minutes + change, 15))
    return { weight, target, event: e }
  }).sort((a, b) => b.weight - a.weight).slice(0, 5)
  let sum = baseline * 0.25
  let mass = 0.25
  for (const item of examples) {
    sum += item.target * item.weight
    mass += item.weight
  }
  // Bound changes even when earlier sessions had very different lengths.
  const predicted = Math.round(sum / mass)
  const minutes = Math.min(15, baseline + 2, Math.max(1, predicted))
  return { minutes, count: examples.length, closest: examples[0]?.event }
}

export function coachPlan({ profile, history, input = '', energy = 1, limit = null, swap = 0, today = day() }) {
  const text = input.trim().toLowerCase()
  const last = history[0]
  const gap = last ? today - day(last.at) : 0
  const easier = last?.effort === 2
  const back = gap > 1 || /\b(?:missed|skipped|coming back|comeback|after a break|back after|starting again)\b/.test(text)
  const match = planMove(text || 'today', profile, history, today, { low: energy === 0 || back })
  if (match.error) return { error: match.error }
  const { eligible, duration, low, quick } = match.constraints
  const currentEnergy = low ? 0 : /\b(high energy|energized|energetic)\b/.test(text) ? 2 : energy
  let first = match.move
  if (!match.matched && (low || back || easier)) first = [1, 0].find(i => eligible.includes(i)) ?? first
  else if (!match.matched && currentEnergy === 2 && profile.focus < 0 && eligible.includes(2)) first = 2
  const choices = [first, ...eligible.filter(i => i !== first)]
  const move = choices[swap % choices.length]
  const cap = Math.min(limit ?? 15, duration ?? 15, (low || back || quick) ? 3 : 15)
  const baseline = Math.min(cap, duration ?? limit ?? profile.minutes)
  const model = learnMinutes(history, move, currentEnergy, baseline, today)
  // A high baseline must never turn a "too hard" rating into a longer plan.
  const minutes = Math.min(model.minutes, cap, easier ? Math.max(1, last.minutes - 1) : 15)
  const reasons = []
  if (back) reasons.push('Let’s ease back in with three minutes or less.')
  else if (low || quick) reasons.push('Keeping it short today. One small move still counts.')
  if (model.closest) {
    const e = easier ? last : model.closest
    reasons.push(`You rated ${moves[e.move].name.toLowerCase()} (${e.minutes} min) “${effortNames[e.effort]}.”`)
    if (minutes < baseline) reasons.push(`I trimmed this plan from ${baseline} to ${minutes} min.`)
    if (minutes > baseline) reasons.push(`I added ${minutes - baseline} min to your usual time.`)
  }
  if (!reasons.length) {
    if (match.matched && move === first) reasons.push(match.reason)
    else if (profile.focus === move) reasons.push(`This fits your goal to ${moves[move].focus.toLowerCase()}.`)
    else if (currentEnergy === 2 && move === 2) reasons.push('You have energy to spare. Try a few steps to your own beat.')
    else reasons.push(history.length ? 'Try a change of pace. You can swap the move anytime.' : 'A simple starting point. Your ratings will shape future plans.')
  }
  return {
    move, minutes, energy: currentEnergy, back, options: choices.length, count: model.count,
    heading: back ? 'Welcome back' : model.count ? 'From your ratings' : 'Your next move',
    reason: reasons.join(' ')
  }
}

// Compare two adjacent seven-day windows using local calendar days.
export function coachWeek(history, today = day()) {
  const recent = history.filter(e => day(e.at) <= today && day(e.at) > today - 7)
  const prior = history.filter(e => day(e.at) <= today - 7 && day(e.at) > today - 14)
  const minutes = list => list.reduce((s,e) => s + e.minutes, 0)
  const active = list => new Set(list.map(e => day(e.at))).size
  const days = active(recent)
  const total = minutes(recent)
  const relays = recent.filter(e => e.steps === 2).length
  let insight = 'One minute is enough to start your week. Rate a move to teach Coach what fits.'
  if (recent.length) {
    if (prior.length) {
      const change = days - active(prior)
      insight = change > 0 ? `You moved on ${change} more day${change > 1 ? 's' : ''} than in the previous seven days.`
        : change === 0 ? 'You matched your active days from the previous seven days.'
        : `You made time for ${total} min this week. A short session is a good next step.`
    } else {
      const counts = moves.map((_,i) => recent.filter(e => e.move === i).length)
      const top = counts.indexOf(Math.max(...counts))
      insight = counts[top] > 1 ? `You came back to ${moves[top].name.toLowerCase()} ${counts[top]} times this week.`
        : recent.length === 1 ? `You started this week with ${moves[top].name.toLowerCase()}.`
        : `You tried ${counts.filter(Boolean).length} different moves this week.`
    }
  } else if (history.length) insight = 'Your old steps are safe. Try a short comeback whenever you’re ready.'
  return { days, minutes: total, relays, insight,
    bars: Array.from({ length: 7 }, (_,i) => minutes(recent.filter(e => day(e.at) === today - 6 + i))) }
}

// Every challenge uses existing, shared events on the current peak.
// A relay that crosses a summit also counts toward the next peak.
export function squadMission(room, member) {
  const peak = climb(room.total)
  const turns = room.events.filter(e => e.total > peak.index * goal)
  const participants = new Set(turns.map(e => e.by))
  const size = room.people.length
  const steps = reward(room, member)
  if (size === 1) return { title: 'Start a relay', text: 'Invite a friend and take turns to earn a bonus step.', invite: true }
  if (peak.left <= steps) return { title: 'Reach ' + peak.name, text: `Just ${peak.left} step${peak.left === 1 ? '' : 's'} left. Your next turn could reach the top.` }
  if (participants.size < size) {
    return { title: `Everyone in · ${participants.size}/${size}`, text: participants.has(member)
      ? 'You’ve taken a turn. Leave a trail note for the next friend.'
      : `Add your move so everyone takes a turn on ${peak.name}.` }
  }
  const types = new Set(turns.map(e => e.move)).size
  if (types < 3) return { title: `Mix it up · ${types}/3`, text: 'Try three different moves together on this climb.' }
  return { title: 'Summit push', text: `${peak.left} steps left to ${peak.name}. Take turns for the relay bonus.` }
}
