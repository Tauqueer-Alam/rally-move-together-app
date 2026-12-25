import { moves, day } from './core.js'
import { icon } from './icons.js'

const starters = ['I have 2 min at my desk', 'Plan my week and remind me at 7 PM', 'Challenge a friend to a walk']
export const issues = {
  busy: 'Coach is busy. Try again in a minute.',
  quota: 'Rally AI has reached its usage limit. Try My plan now or come back later.',
  disabled: 'Gemini isn’t set up on this server.',
  configuration: 'Gemini couldn’t connect with this server’s settings.',
  timeout: 'Gemini took too long to answer.',
  invalid: 'Try a shorter message about your day.',
  unusable: 'I couldn’t verify that suggestion. Try adding a time or a place.',
  unavailable: 'I couldn’t reach Gemini. Check your connection.'
}
const describe = pick => pick ? moves[pick.move].name + ' · ' + pick.minutes + ' min' : 'Rest'
const weekday = n => new Date(n * 86400000).toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' })

export function activeWeek(plan) {
  return plan && day() >= plan.first && day() < plan.first + 7
}

export function weekCard(plan, saved = false, replace = false, report = false) {
  const index = day() - plan.first
  const total = plan.days.reduce((sum, p) => sum + (p?.minutes || 0), 0)
  const now = plan.days[index]
  return `<article class="card chat-week">
    <span class="eyebrow">${icon('sparkle',15)} ${saved ? 'Saved week' : 'Your next 7 days'} · ${total} min</span>
    <ol>${plan.days.map((p,i) => `<li class="${i === index ? 'current-day' : i < index ? 'past-day' : ''}">
      <strong>${i === index ? 'Today' : weekday(plan.first + i)}</strong>
      <span class="grow">${p ? moves[p.move].name : 'Rest'}</span>
      <b>${p ? p.minutes + ' min' : '—'}</b></li>`).join('')}</ol>
    ${saved ? `${now ? `<button class="primary" data-do="week-start">${icon('play',15)} Start ${now.minutes} min ${moves[now.move].action}</button>` : '<small>Today is a rest day. Your progress is safe.</small>'}
      <button class="secondary" data-do="reminder">${icon('bell',16)} ${plan.reminder ? 'Reminder at ' + plan.reminder : 'Set a reminder'}</button>
      ${plan.reminder ? `<button class="link export-plan" data-do="calendar">${icon('download',15)} Download calendar (.ics)</button>
        <small>Import for alerts outside Rally. Changes here won’t update imported events.</small>` : ''}
      <button class="link" data-do="week-remove">Remove saved plan</button>` :
      `<label class="time-setting">${icon('bell',16)} Reminder <input type="time" aria-label="Reminder time" value="${plan.reminder || ''}"></label>
      <small>Optional · In Rally on move days. Export to your calendar after saving.</small>
      <button class="primary" ${report ? 'data-do="report-save"' : 'data-chat="save"'}>${icon('check',17)} ${replace ? 'Replace saved plan' : 'Save to My week'}</button>`}
    </article>`
}

function contextOf({ user, reply }) {
  const plan = reply.pick || reply.challenge ? describe(reply.pick || reply.challenge) : reply.days?.map(describe).join(', ')
  return { user, coach: [reply.message, plan, reply.reminder].filter(Boolean).join(' ').slice(0, 640) }
}

// The only durable chat output is a schedule explicitly saved by the user.
// Leaving this view removes the transcript and cancels an outstanding request.
export function mountChat(root, { portable, replace, esc, initialMessage = '', begin, keep, inviteFriend, setReminder }) {
  const lifetime = new AbortController()
  let inFlight
  let turns = []
  let pending = false
  let choices = starters

  function actionCard(turn) {
    const { pick, challenge, reminder, review, days } = turn.reply
    if (days) return weekCard({ first: turn.first, days, reminder }, false, replace)
    if (review) return `<button class="secondary" data-do="report">${icon('bars',16)} Preview weekly report</button>`
    if (challenge) return `<article class="card chat-pick">
      <span class="eyebrow">${icon('users',16)} Friend challenge</span>
      <h3>${describe(challenge)}</h3><small>Choose a squadmate and review before sending.</small>
      <button class="primary" data-chat="challenge">Choose a friend ${icon('arrow',17)}</button></article>`
    if (reminder) return `<button class="secondary" data-chat="reminder">${icon('bell',16)} ${replace ? 'Review reminder' : 'Plan a week'} · ${reminder}</button>`
    if (!pick) return ''
    const move = moves[pick.move]
    return `<article class="card chat-pick">
      <div class="row"><span class="object tile t${pick.move}" aria-hidden="true"></span>
      <div><h3>${move.name}</h3><small>${pick.minutes} min · ${move.level}</small></div></div>
      <button class="primary" data-chat="start">${icon('play',15)} Start ${pick.minutes} min ${move.action}</button></article>`
  }

  function bubble(turn, latest) {
    const { user, reply, issue } = turn
    let out = `<div class="bubble mine">${esc(user)}</div>`
    if (issue) return out + `<div class="bubble">${issues[issue] || issues.unavailable}
      ${latest ? `<div class="chat-actions"><button data-chat="retry">Retry</button>
      <button data-do="coach-tab" data-n="0">Use offline plan</button></div>` : ''}</div>`
    if (!reply) return out + `<div class="thinking">${icon('sparkle',16)} Thinking…</div>`
    const summary = reply.pick ? describe(reply.pick) : reply.days ? '7-day plan' : ''
    return out + `<div class="bubble">${reply.local ? '<small>Rally · local check</small>' : ''}${esc(reply.message)}
      ${!latest && summary ? `<small>${summary}</small>` : ''}</div>${latest ? actionCard(turn) : ''}`
  }

  function draw() {
    const log = root.querySelector('.chat-log')
    const last = turns.at(-1)
    const pick = last?.reply?.pick
    choices = !last ? starters : !last.reply || last.reply.local ? [] : last.reply.days
      ? ['Lighter week', 'Add a rest day'] : pick
        ? [pick.minutes > 1 ? 'Make it shorter' : 'Another move', 'Plan my week']
        : ['Suggest a move', 'Plan my week']
    log.innerHTML = last ? turns.map(t => bubble(t, t === last)).join('') :
      `<div class="chat-welcome">
        <div class="chat-orb">${icon('sparkle',36)}</div>
        <h2>What fits your day?</h2>
        <p>Tell me what’s getting in the way. We can pick one small move or plan a whole week.</p>
        <div class="starters">${choices.map((s,i) => `<button data-chat="choose" data-index="${i}">${s} ${icon('arrow',16)}</button>`).join('')}</div>
      </div>`
    root.querySelector('.chat-choices').innerHTML = !last ? '' : choices.map((s,i) =>
      `<button data-chat="choose" data-index="${i}">${s}</button>`).join('')
    root.querySelector('[data-chat="clear"]').hidden = !last
    root.querySelector('form button').disabled = pending
    root.querySelector('form input').disabled = pending
    // Keep the beginning of a long reply visible on short phone screens.
    const latest = log.querySelectorAll('.mine')[turns.length - 1]
    const reply = latest?.nextElementSibling
    const anchor = last?.reply?.days ? log.querySelector('.chat-week') : reply
    log.scrollTop = anchor ? Math.min(log.scrollHeight - log.clientHeight,
      anchor.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop) : 0
  }

  async function send(text) {
    if (pending || !text.trim()) return
    pending = true
    const history = turns.filter(t => t.reply && !t.reply.local).slice(-3).map(contextOf)
    const turn = { user: text.trim(), first: day() }
    turns = [...turns.slice(-9), turn]
    const input = root.querySelector('form input')
    input.value = ''
    input.blur()
    draw()
    inFlight = new AbortController()
    const waiting = setTimeout(() => {
      const status = root.querySelector('.thinking')
      if (status && turns.includes(turn)) {
        status.innerHTML = 'Still working… <button class="link" data-do="coach-tab" data-n="0">Use offline plan</button>'
      }
    }, 6000)
    try {
      const result = await fetch('/api/coach', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: turn.user, weekday: new Date().getDay(), history }),
        signal: AbortSignal.any([lifetime.signal, inFlight.signal, AbortSignal.timeout(30000)])
      })
      const data = await result.json()
      if (result.ok && typeof data.message === 'string') turn.reply = data
      else turn.issue = Object.hasOwn(issues, data.error) ? data.error : 'unavailable'
    } catch (e) {
      turn.issue = e.name === 'TimeoutError' ? 'timeout' : 'unavailable'
    } finally {
      clearTimeout(waiting)
      if (!lifetime.signal.aborted && turns.includes(turn)) {
        pending = false
        draw()
      }
    }
  }

  function offline(reason) {
    root.innerHTML = `<div class="chat-welcome"><div class="chat-orb">${icon('coach',34)}</div>
      <h2>Coach on this device</h2><p>${reason} My plan can still suggest a move based on your time and energy.</p>
      <button class="primary" data-do="coach-tab" data-n="0">Open My plan ${icon('arrow',17)}</button>
      ${portable ? '' : '<button class="subtle" data-do="coach-tab" data-n="2">Check connection</button>'}</div>`
  }

  async function connect() {
    if (portable) return offline('AI chat needs the live Rally app.')
    // A message submitted on Today can go straight to the chat endpoint.
    if (!initialMessage) {
      root.innerHTML = '<p role="status">Connecting to Coach…</p>'
      try {
        const r = await fetch('/api/coach', { signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(4000)]) })
        if (!r.ok || !(await r.json()).enabled) return offline(issues.disabled)
      } catch {
        return offline(issues.unavailable)
      }
    }
    root.innerHTML = `<div class="chat-top row"><span class="eyebrow">${icon('sparkle',15)} Gemini</span>
      <button class="link" data-chat="clear">Clear chat</button></div>
      <div class="chat-log" role="log" aria-label="Coach conversation"></div>
      <div class="chat-choices"></div>
      <form class="coach-request"><input aria-label="Message Rally Coach" placeholder="Tell me about your day…" maxlength="400" autocomplete="off" enterkeyhint="send" required>
      <button aria-label="Send message">${icon('arrow',20)}</button></form>
      <small class="chat-disclosure">Gemini gets this chat and the weekday. Leave AI chat to clear it here. Keep personal details out.</small>`
    root.querySelector('form').addEventListener('submit', e => {
      e.preventDefault()
      e.stopPropagation()
      send(root.querySelector('form input').value)
    })
    root.addEventListener('click', e => {
      const button = e.target.closest('[data-chat]')
      if (!button) return
      const last = turns.at(-1)
      switch (button.dataset.chat) {
        case 'choose': return send(choices[Number(button.dataset.index)])
        case 'start': return begin(last.reply.pick)
        case 'challenge': return inviteFriend(last.reply.challenge)
        case 'reminder': return replace ? setReminder(last.reply.reminder) :
          send('Build a seven-day plan and remind me at ' + last.reply.reminder)
        case 'save': return keep({ first: last.first, days: last.reply.days, reminder: root.querySelector('input[type=time]').value })
        case 'clear':
          inFlight?.abort()
          turns = []
          pending = false
          root.querySelector('form input').value = ''
          return draw()
        case 'retry': return send(turns.pop().user)
      }
    })
    if (initialMessage) send(initialMessage)
    else draw()
  }
  connect()
  return () => lifetime.abort()
}
