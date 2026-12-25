import { day, moves } from './core.js'

// The preview and the opt-in request use the same aggregate. Never copy any
// fields from individual history entries to the network request.
export function weekSummary(history, today = day()) {
  const dates = new Set()
  const byMove = moves.map(() => 0)
  const byTime = [0, 0, 0]
  let minutes = 0
  for (const e of history) {
    const d = day(e.at)
    if (d > today || d <= today - 7) continue
    dates.add(d)
    minutes += e.minutes
    byMove[e.move]++
    const hour = new Date(e.at).getHours()
    byTime[hour < 12 ? 0 : hour < 17 ? 1 : 2]++
  }
  return { days: dates.size, minutes, byMove, byTime }
}

export function validClock(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function reminderDue(plan, history, now = new Date()) {
  if (!validClock(plan?.reminder)) return false
  const today = day(now)
  const pick = plan.days[today - plan.first]
  return Boolean(pick && plan.dismissed !== today &&
    now.toTimeString().slice(0,5) >= plan.reminder &&
    !history.some(e => day(e.at) === today && e.move === pick.move && e.minutes >= pick.minutes))
}

// Local wall-clock starts preserve the chosen hour across daylight changes.
// An exported file is a snapshot. Editing the plan cannot change an import.
export function calendarFile(plan, now = new Date()) {
  if (!validClock(plan?.reminder)) return ''
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const clock = plan.reminder.replace(':', '') + '00'
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rally//Weekly plan//EN']
  let count = 0
  plan.days.forEach((pick, i) => {
    const d = plan.first + i
    if (!pick || d < day(now) || (d === day(now) && plan.reminder <= now.toTimeString().slice(0,5))) return
    const date = new Date(d * 86400000).toISOString().slice(0,10).replaceAll('-', '')
    const name = `Rally - ${moves[pick.move].name} (${pick.minutes} min)`
    lines.push('BEGIN:VEVENT', `UID:rally-${date}-${clock}-${pick.move}@rally.local`, 'DTSTAMP:' + stamp,
      `DTSTART:${date}T${clock}`, `DURATION:PT${pick.minutes}M`, 'SUMMARY:' + name,
      'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:' + name,
      'END:VALARM', 'END:VEVENT')
    count++
  })
  return count ? [...lines,'END:VCALENDAR',''].join('\r\n') : ''
}
