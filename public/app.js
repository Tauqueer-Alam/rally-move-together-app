import { moves, goal, durations, day, suggest, sampleRoom, addActivity, reward, climb, cheer, challenge, phrases, checkpoints, nextNote, noteVisible, syncDue } from './core.js'
import { icon, assistantFace, summitBadge } from './icons.js'
import { planMove } from './planner.js'
import { makeStory } from './story.js'
import { coachPlan, coachWeek, squadMission, energyNames, effortNames, ratedMoves } from './coach.js'
import { mountChat, weekCard, activeWeek, issues } from './chat.js'
import { weekSummary, validClock, reminderDue, calendarFile } from './insights.js'

const screen = document.querySelector('#screen')
const nav = document.querySelector('nav')
const sheet = document.querySelector('dialog')
const toast = document.querySelector('#toast')
const storageKey = 'rally-v1'
const tabs = [['Today','home'], ['Moves','moves'], ['Squad','users'], ['Progress','bars']]
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2,'0')).join('')
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const avatar = (n, size = 38) => `<span aria-hidden="true" class="avatar tile t${n}" style="--size:${size}px"></span>`
const object = n => `<span aria-hidden="true" class="object tile t${n}"></span>`
const portable = location.protocol === 'file:' || document.documentElement.hasAttribute('data-portable')
const defaultProfile = { name: portable ? 'Alex' : '', face: 0, minutes: 5, focus: -1 }
const invitePattern = /^#join=([a-f0-9]{10})$/i
let tourPage = -1
let friendNext = true

function initial() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (saved) return saved
  } catch { /* Storage may be disabled for a downloaded file. */ }
  // A saved profile already knows Rally. An invitation goes straight to joining.
  if (!invitePattern.test(location.hash)) tourPage = 0
  return {
    profile: { ...defaultProfile }, history: [], active: '', sessions: {}, seen: {},
    demo: portable ? sampleRoom({ id: 'me', ...defaultProfile }) :
      { name: 'My trail', total: 0, events: [], people: [{ id: 'me', ...defaultProfile }] },
    workout: null, pick: null
  }
}

const state = initial()
// Keep the original demo available in browsers that tried the first release.
const sampleTurn = state.demo.events.find(e => e.id === 'sample-03')
if (sampleTurn && !sampleTurn.note) sampleTurn.note = { phrase: 5, stage: 0 }
let tab = 0
let selectedTime = state.profile.minutes
let selectedMove = 0
let syncing = false
let lastInteraction = Date.now()
let lastRead = 0
let busy = false
let disconnected = false
let toastTimeout
let opened = ''
let leaveChat
let reportRequest
let proposedWeek
let lastDay = day()
const session = () => state.sessions[state.active]
const me = () => session()?.id || 'me'
const room = () => session()?.room || state.demo
const person = id => room().people.find(p => p.id === id)
const display = id => id === me() ? 'You' : esc(person(id).name)
const sample = () => !state.active && room().people.length > 1
const solo = () => !state.active && !sample()

function notify(text) {
  clearTimeout(toastTimeout)
  toast.textContent = text
  toast.classList.add('show')
  if (sheet.open) sheet.append(toast)
  else document.querySelector('#phone').append(toast)
  toastTimeout = setTimeout(() => toast.classList.remove('show'), 3200)
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)) }
  catch { notify('Storage unavailable. Keep this tab open to save your progress.') }
}

function ago(t) {
  const min = Math.max(0, Math.floor((Date.now() - t) / 60000))
  if (!min) return 'Just now'
  if (min < 60) return min + 'm ago'
  if (min < 1440) return Math.floor(min / 60) + 'h ago'
  return Math.floor(min / 1440) + 'd ago'
}

function today() {
  return state.pick?.day === day() ? state.pick : suggest(state.profile, state.history)
}

function leaveSheet() {
  if (opened === 'chat') leaveChat()
  if (opened === 'story') clearStory()
  if (opened === 'report') {
    reportRequest?.abort()
    proposedWeek = null
  }
  opened = ''
}

function pop(title, content, name = '') {
  leaveSheet()
  opened = name
  sheet.innerHTML = `<div class="sheet-scroll"><div class="handle"></div>
    <div class="section"><h2 id="sheet-title">${title}</h2>
    <button class="round close" data-do="close" aria-label="Close">${icon('close',18)}</button></div>
    ${content}</div>`
  if (!sheet.open) sheet.showModal()
  sheet.querySelector('.sheet-scroll').scrollTop = 0
}

function dismiss() {
  leaveSheet()
  sheet.close()
}

function go(page = 0) {
  toast.classList.remove('show')
  dismiss()
  tab = page
  selectedTime = today().minutes
  render()
  screen.scrollTop = 0
}

async function api(action, data = {}, current = session()) {
  let response
  try {
    response = await fetch('/api/squad', {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(current && { Authorization: 'Bearer ' + current.token }) },
      body: JSON.stringify({ action, code: current?.code, ...data }),
      signal: AbortSignal.timeout(16000)
    })
  } catch { throw Error('Can’t reach the squad. Check your connection and retry.') }
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw Error('Live squads need the Rally server. Open its app link.')
  }
  const dataOut = await response.json()
  if (!response.ok) throw Error(dataOut.error)
  return dataOut
}

async function synchronize(force = false) {
  if (document.hidden || busy || syncing || state.workout || sheet.open || tourPage >= 0) return
  if (lastDay !== day() || Boolean(screen.querySelector('.due')) !== reminderDue(state.weekPlan, state.history)) {
    lastDay = day()
    render()
  }
  const current = session()
  if (!current) return
  const now = Date.now()
  if (!force && !syncDue(now - lastInteraction, now - lastRead)) return
  lastRead = now
  syncing = true
  const cached = current.room
  try {
    const result = await api('sync', {}, current)
    if (busy || current !== session() || cached !== current.room || state.workout || sheet.open) return
    if (disconnected || JSON.stringify(cached) !== JSON.stringify(result.room)) {
      disconnected = false
      current.room = result.room
      save()
      render()
      if (cached.total < current.room.total) {
        const previous = climb(cached.total)
        const next = climb(current.room.total)
        if (tab === 0 && previous.index === next.index) animateClimb(previous.current, next.current, screen)
        notify('Your squad moved up the trail!')
      } else if (force) notify('Squad updated.')
    } else if (force) {
      notify('Your squad is up to date.')
    }
  } catch {
    if (!disconnected && current === session()) {
      disconnected = true
      render()
    }
  } finally { syncing = false }
}

function notices() {
  const items = []
  for (const c of myChallenges()) {
    if (c.status === 'pending' && c.to === me()) {
      items.push({ by: c.from, at: c.updated, text: `invited you to a ${c.minutes} min ${moves[c.move].name.toLowerCase()}.`, challenge: true })
    } else if (c.status === 'complete' || (c.from === me() && ['active','declined'].includes(c.status))) {
      const text = c.status === 'complete' ? 'and you earned the Trail partners badge.' :
        c.status === 'declined' ? 'passed on your challenge.' : 'accepted your challenge.'
      items.push({ by: partner(c), at: c.updated, text, challenge: true })
    }
  }
  for (const e of room().events) {
    if (e.by !== me()) {
      items.push({ by: e.by, at: e.at, text: `added ${e.steps} step${e.steps === 2 ? 's' : ''} with ${moves[e.move].name.toLowerCase()}.` })
    } else {
      for (const [by, at] of Object.entries(e.cheers)) {
        items.push({ by, at, text: `cheered your ${moves[e.move].name.toLowerCase()}!` })
      }
    }
  }
  return items.sort((a,b) => b.at - a.at)
}

// Preview the same turn rule as a saved move, using only an isolated example.
function relayExample() {
  const steps = reward({ events: [{ by: 'you' }] }, friendNext ? 'friend' : 'you')
  return `<div class="tour-pair" aria-hidden="true">
    <div>${avatar(0,88)}<b>+1</b></div>
    <svg viewBox="0 0 96 48"><path d="M5 37 Q47 -10 90 29" pathLength="1"/><path d="M76 30 90 29 88 15"/></svg>
    <div>${avatar(friendNext ? 1 : 0,88)}<b>+${steps}</b></div>
    </div><span class="tour-chip">${icon('bolt',17)} 1 + ${steps} = ${1 + steps} steps</span>`
}

function tour() {
  const pages = [
    ['Start', 'small.', 'A one-minute stretch earns one trail step. So does a 15-minute walk. Pick a move that fits your day.'],
    ['Take', 'turns.', 'Imagine you earned one step. A friend can take the next turn for two. Who goes next?'],
    ['Reach the', 'peak.', 'At ten steps, you unlock the next mountain. Climb solo or invite friends. Your steps stay put on rest days.']
  ]
  const [title, accent, detail] = pages[tourPage]
  const art = [
    `<div class="tour-shoe">${object(0)}</div><span class="tour-chip">${icon('bolt',17)} +1 trail step</span>`,
    relayExample(),
    `${summitBadge()}<span class="tour-chip">${icon('flag',17)} ${goal} / ${goal} steps</span>`
  ]
  return `<section class="tour tour-${tourPage}" aria-label="How Rally works">
    <header><span class="brand row"><img src="assets/logo.svg" alt="" height="33">Rally</span>
      <button class="tour-skip" data-do="tour-end">Skip</button></header>
    <div class="tour-scene"><div class="tour-art" aria-live="polite" aria-atomic="true">${art[tourPage]}</div></div>
    <div class="tour-copy">
      <div class="tour-steps" aria-hidden="true">${pages.map((_,i) => `<i class="${i === tourPage ? 'active' : ''}"></i>`).join('')}</div>
      <h1 tabindex="-1" aria-label="${tourPage+1} of 3. ${title} ${accent}">${title} <span>${accent}</span></h1>
      <p>${detail}</p>
      ${tourPage === 1 ? `<div class="tour-switch" role="group" aria-label="Who goes next?">
        <button data-do="tour-person" data-n="0" aria-pressed="${!friendNext}">You again</button>
        <button data-do="tour-person" data-n="1" aria-pressed="${friendNext}">A friend</button></div>` : ''}
    </div>
    <div class="tour-actions">
      ${tourPage ? `<button class="round" data-do="tour-back" aria-label="Back">${icon('back',22)}</button>` : ''}
      <button class="primary" data-do="${tourPage === 2 ? 'tour-end' : 'tour-next'}">${tourPage === 2 ? 'Get started' : 'Next'} ${icon('arrow',21)}</button>
    </div>
  </section>`
}

function showTour(page) {
  dismiss()
  tourPage = page
  render()
  screen.scrollTop = 0
  screen.querySelector(tourPage >= 0 ? '.tour h1' : '.brand')?.focus({ preventScroll: true })
}

function header() {
  const unread = notices().some(n => n.at > (state.seen[state.active] || 0))
  return `<header><button class="brand" data-do="tab" data-n="0" aria-label="Rally home">
    <img src="assets/logo.svg" width="38" height="33" alt="">Rally</button>
    <div class="row"><button class="coach-button" data-do="coach">${icon('coach',18)} Coach</button>
    <button class="round bell ${unread ? 'dot' : ''}" aria-label="Notifications" data-do="notifications">${icon('bell',21)}</button>
    <button class="profile" data-do="profile" aria-label="Edit profile">${avatar(person(me()).face,38)}</button></div></header>
    ${disconnected ? '<button class="offline" data-do="sync">Squad offline · Tap to retry</button>' : ''}
    ${reminderBanner()}`
}

function mountain(peak = climb(room().total), review = false) {
  const { index, name, current } = peak
  const route = 'M48 169 C64 146 153 151 150 132 S89 121 108 111 C136 92 224 122 239 97 Q245 86 221 87 C211 86 263 75 271 58'
  const people = room().people.slice(0, 4)
  return `<section class="hero theme-${index % 4}">
    <button class="trail" ${review ? 'disabled' : 'data-do="trail"'} aria-label="${name}, ${current} of ${goal} steps. How the climb works">
      <span class="eyebrow">${icon('flag',14)} ${solo() ? 'My climb' : 'Squad climb'}</span>
      <span class="peak">${name} ${review ? '' : icon('next',19)}</span>
      <svg viewBox="0 0 360 240" preserveAspectRatio="none" class="route" aria-hidden="true">
        <path class="shadow" d="${route}"/><path class="pending" d="${route}"/>
        <path class="line" pathLength="10" stroke-dasharray="${current} 11" d="${route}"/>
        <g class="points-map"></g>
        <path class="flag" d="M271 58V33l19 6-19 7" />
      </svg>
    </button>
    <div class="base">
      <button class="faces" ${review ? 'disabled' : 'data-do="invite" aria-label="Invite a friend"'}>
        ${people.map(p => avatar(p.face,31)).join('')}${review ? '' : '<span class="add">' + icon('plus',15) + '</span>'}
      </button>
      <button class="score" ${review ? 'disabled' : 'data-do="trail"'}><b>${current}</b> <span>/ ${goal} steps</span></button>
    </div>
    <div class="progress"><i style="width:${current * 10}%"></i></div>
  </section>`
}

// Build the markers once per view. Only the current marker travels along the path.
function drawRoute(root = screen, n = climb(room().total).current) {
  const line = root.querySelector('.line')
  if (!line) return
  const map = root.querySelector('.points-map')
  const length = line.getTotalLength() / goal
  const at = step => {
    const p = line.getPointAtLength(step * length)
    return `translate(${p.x} ${p.y})`
  }
  const stops = [0, 3, 6]
  map.innerHTML = stops.map(i => `<g transform="${at(i)}"><circle r="4"/></g>`).join('') +
    '<g class="here"><circle class="aura" r="15"/><circle class="rim" r="9"/><circle r="5"/></g>'
  const cursor = map.lastElementChild
  const markers = stops.map((_, i) => map.children[i])
  function move(step) {
    cursor.setAttribute('transform', at(step))
    markers.forEach((marker, i) => {
      marker.classList.toggle('ahead', step < stops[i])
      marker.style.opacity = Math.min(1, Math.max(0, (Math.abs(step - stops[i]) - .4) * 4))
    })
  }
  move(n)
  return move
}

function animateClimb(from, to, root = sheet) {
  const line = root.querySelector('.line')
  if (!line) return
  const bar = root.querySelector('.progress i')
  const score = root.querySelector('.score b')
  const move = drawRoute(root, from)
  const hero = root.querySelector('.hero')
  const start = performance.now()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  function frame(now) {
    if (!line.isConnected || (root === sheet && !sheet.open)) return
    const fraction = reduce ? 1 : Math.min(1, Math.max(0, (now - start - 160) / 720))
    const progress = from + (to - from) * (1 - Math.cos(Math.PI * fraction)) / 2
    line.setAttribute('stroke-dasharray', progress + ' 11')
    bar.style.width = progress / goal * 100 + '%'
    const shown = String(Math.round(progress))
    if (score.textContent !== shown) score.textContent = shown
    move(progress)
    if (fraction < 1) requestAnimationFrame(frame)
    else hero.classList.add('landed')
  }
  frame(start)
}

const details = (move, minutes) => `<span class="details">${icon('clock',15)} ${minutes} min <i></i> ${icon('level',15)} ${moves[move].level}</span>`

const quickChats = [
  ['clock', '2 min stretch', 'I have 2 minutes for a seated desk stretch.'],
  portable ? ['moves', 'Easy walk', 'I have 5 minutes for an easy walk.']
    : ['calendar', 'Plan my week', 'Plan my week with short moves and rest days.']
]

function homeChat() {
  const title = portable ? 'Ask Rally' : 'Rally AI'
  const greeting = portable ? 'Hi! How much time do you have?' : 'Hi! Need a move or a plan?'
  return `<form class="home-chat" aria-label="${title}">
    <button type="button" class="home-chat-open" aria-haspopup="dialog" data-do="open-chat"
        aria-label="${portable ? 'Open Ask Rally' : 'Open Rally AI chat'}" aria-describedby="rally-greeting">
      ${assistantFace()}
      <span class="hello grow">
        <span class="row">${title}<small>${portable ? 'On device' : 'Gemini'}</small>${icon('expand',16)}</span>
        <span id="rally-greeting">${greeting}</span>
      </span>
    </button>
    <div class="home-prompts">${quickChats.map(([symbol, label], i) =>
      `<button type="button" data-do="quick-chat" data-n="${i}" aria-haspopup="dialog">${icon(symbol,15)}${label}</button>`).join('')}</div>
    <div class="composer"><input name="question" aria-label="Message Rally" placeholder="Message Rally…"
      maxlength="${portable ? 150 : 400}" autocomplete="off" enterkeyhint="send">
      <button type="submit" aria-label="${portable ? 'Find my move' : 'Send to Rally AI'}" aria-haspopup="dialog">${icon('send',20)}</button>
    </div>
  </form>`
}

function openHomeChat(message = '', draft = '') {
  if (!portable) return coachChat(message, true, draft)
  askRally()
  sheet.querySelector('[name=request]').value = message || draft
  if (message) plannerResult(message)
}

function todayCard() {
  const { move, minutes, back } = today()
  const active = moves[move]
  const bonus = reward(room(), me()) === 2
  const done = state.history[0] && day(state.history[0].at) === day()
  return `<div class="section today-actions"><h2>${done ? 'Another move?' : back ? 'Welcome back' : 'Today’s move'}</h2>
    <button class="link" data-do="swap">${icon('swap',16)} Swap</button></div>
    <article class="card move-card">
      <button class="preview" data-do="preview" aria-label="Adjust ${active.name}, ${minutes} minutes">
        <span class="art">${object(move)}</span>
        <span class="move-title">${active.name} ${icon('next',17)}</span>
        ${details(move,minutes)}
        <span class="reward">${icon('bolt',15)} ${bonus ? 'Relay bonus · +2 steps' : solo() ? '+1 trail step' : '+1 squad step'}</span>
      </button>
      <button class="primary" data-do="start" aria-label="Start ${active.action}">${icon('play',17)}<span>Start <span class="start-name">${active.action}</span></span></button>
    </article>`
}

function feed(limit) {
  const list = room().events.slice(0, limit)
  if (!list.length) return `<div class="card inset muted">Your first move starts the climb. Friends can take the next turn for a bonus step.</div>`
  return `<div class="feed">${list.map(e => {
    const cheered = Object.hasOwn(e.cheers, me())
    const count = Object.keys(e.cheers).length
    const self = e.by === me()
    return `<div class="activity">
      ${avatar(person(e.by).face,40)}
      <div class="grow"><div class="activity-title"><b>${display(e.by)}</b> <span>·</span> ${moves[e.move].name}</div>
      <small>${e.minutes} min <span>·</span> ${ago(e.at)}${e.note ? `<button data-do="read-note" data-id="${e.id}" class="note-link">${icon('letter',13)} Trail note</button>` : ''}</small></div>
      ${self ? `<span class="points">${count ? '🔥 ' + count + ' · ' : ''}+${e.steps} ${icon('bolt',14)}</span>` :
        `<button class="cheer ${cheered ? 'cheered' : ''}" aria-pressed="${cheered}" data-do="cheer" data-id="${e.id}" aria-label="Cheer for ${display(e.by)}"><span>🔥</span> ${count || '+'}</button>`}
    </div>`
  }).join('')}</div>`
}

function home() {
  if (solo()) return `${mountain()}${homeChat()}${todayCard()}
    <button class="card team-entry" data-do="tab" data-n="2">
      <span>${icon('users',22)}</span><span class="grow">Climb with friends<small>Start a squad or join with a code</small></span>${icon('next',18)}
    </button>
    ${room().events.length ? `<div class="section"><h2>My activity</h2></div>${feed(3)}` : ''}`
  return `${mountain()}${homeChat()}${todayCard()}
    <div class="section"><h2>Squad activity</h2>
    <button class="link" data-do="tab" data-n="2">See all ${icon('next',15)}</button></div>${feed(3)}`
}

function times() {
  const options = durations.includes(selectedTime) ? durations : [...durations, selectedTime].sort((a,b) => a-b)
  return `<div class="times">${options.map(n => `<button data-do="time" data-n="${n}" aria-pressed="${selectedTime === n}">${n} min</button>`).join('')}</div>`
}

function choices() {
  return `<div class="list">${moves.map((m,i) => `<button class="card option" data-do="choose" data-n="${i}">
    ${object(i)}<span class="grow"><b>${m.name}</b><small>${m.summary}</small></span>${icon('next',18)}</button>`).join('')}</div>`
}

function library() {
  return `<div class="section library-head"><h1>Find a move</h1><button class="ask" data-do="ask">${icon('sparkle',16)} Ask Rally</button></div><p>How much time do you have?</p>${times()}${choices()}
    <button class="secondary" data-do="quick">${icon('plus',18)} Log a finished move</button>`
}

const partner = c => c.from === me() ? c.to : c.from
const myChallenges = () => (room().challenges || []).filter(c => [c.from,c.to].includes(me()))
const isOpen = c => ['pending','active'].includes(c.status)

function challengeCard(c) {
  const other = partner(c)
  const pending = c.status === 'pending'
  const received = c.to === me()
  const label = pending ? received ? 'Your invitation' : 'Waiting for a reply' :
    c.status === 'complete' ? 'Trail partners · Earned' : 'Challenge in progress'
  const button = (action, text, style = 'subtle') =>
    `<button class="${style}" data-do="pair-${action}" data-id="${c.id}">${text}</button>`
  return `<article class="card pair">
    <span class="eyebrow">${icon(c.status === 'complete' ? 'medal' : 'users',16)} ${label}</span>
    <div class="row">${avatar(person(other).face,42)}<div class="grow">
      <h3>${display(other)} &amp; you</h3><small>${moves[c.move].name} · ${c.minutes} min each</small></div>${object(c.move)}</div>
    ${pending ? `<p>After acceptance, each of you saves a matching move of at least ${c.minutes} min. Go at your own pace.</p>
      ${received ? `<div class="pair-actions">${button('decline','Decline','secondary')}${button('accept','Accept','primary')}</div>` :
        `${sample() ? button('demo-accept','Simulate acceptance','secondary') : ''}${button('cancel','Withdraw invite')}`}` :
      `<div class="pair-status">${[me(),other].map(id => `<div class="${c.done[id] ? 'finished' : ''}">${icon(c.done[id] ? 'check' : 'clock',15)}
        <span>${display(id)} · ${c.done[id] ? 'Done' : 'Ready'}</span></div>`).join('')}</div>
        ${!c.done[me()] ? button('start',`${icon('play',15)} Start ${c.minutes} min ${moves[c.move].action}`,'primary') + button('log','I already did this') : ''}
        ${sample() && !c.done[other] ? button('demo-log','Simulate friend’s move','secondary') : ''}
        ${c.status === 'active' ? button('end','End challenge') : '<p>You both showed up. Find your shared badge in Progress.</p>'}`}
    </article>`
}

function challengeList() {
  const all = myChallenges().sort((a,b) => b.updated - a.updated)
  const live = all.filter(isOpen)
  const last = all.find(c => !isOpen(c))
  const free = room().people.some(p => p.id !== me() && !live.some(c => partner(c) === p.id))
  return `<div class="section"><h2>Friend challenges</h2>${icon('users',18)}</div>
    ${live.map(challengeCard).join('')}
    ${!live.length && !last ? '<p>Pick one move for two. Complete it on your own schedules to earn a shared badge.</p>' : ''}
    ${last?.status === 'complete' ? challengeCard(last) : last ? `<small>Challenge with ${display(partner(last))} · ${last.status === 'declined' ? 'Declined' : 'Ended'}</small>` : ''}
    ${free ? `<button class="secondary pair-new" data-do="pair-new">${icon('plus',17)} Challenge a friend</button>` :
      room().people.length === 1 ? '<small>Invite a friend above to start your first challenge.</small>' : ''}
    ${sample() && !live.length ? '<button class="subtle" data-do="pair-demo-invite">Try a sample invite</button>' : ''}`
}

function challengeEditor(pick = today()) {
  const taken = myChallenges().filter(isOpen).map(partner)
  const people = room().people.filter(p => p.id !== me() && !taken.includes(p.id))
  if (!people.length) {
    return pop('Friend challenge', `<p>${taken.length ? 'Your squadmates already have open challenges with you.' : 'Invite a friend to your squad to start a challenge.'}</p>
      <button class="primary" data-do="tab" data-n="2">Open Squad</button>`)
  }
  pop('Challenge a friend', `<p>${sample() ? 'Practice with a fictional friend. Nothing leaves this device.' :
    'Your squad can see the challenge and its progress. Your friend can accept or decline.'}</p>
    <form data-form="challenge" data-id="${uid()}">
      <label>Squadmate<select name="to">${people.map(p => `<option value="${p.id}">${display(p.id)}</option>`).join('')}</select></label>
      <label>Shared move<select name="move">${moves.map((m,i) => `<option value="${i}" ${i === pick.move ? 'selected' : ''}>${m.name}</option>`).join('')}</select></label>
      <label>Time per person<select name="minutes">${Array.from({length:15},(_,i) => `<option value="${i+1}" ${i+1 === pick.minutes ? 'selected' : ''}>${i+1} min</option>`).join('')}</select></label>
      <p>Once accepted, save the move separately to unlock Trail partners. There’s no deadline.</p>
      <button class="primary">Send challenge</button>
    </form>`)
}

async function changeChallenge(data, actor = me()) {
  if (session()) {
    const current = session()
    const result = await api('challenge', data, current)
    current.room = result.room
  } else challenge(room(), actor, data)
  save()
  go(2)
  screen.querySelector('.pair')?.scrollIntoView({ block: 'center' })
}

function challengeAction(action, id) {
  if (action === 'new') return challengeEditor()
  if (sample() && action === 'demo-invite') {
    return changeChallenge({ id: uid(), decision: 'send', to: me(), move: 1, minutes: 1 }, 'a')
  }
  const c = myChallenges().find(item => item.id === id)
  if (!c) return
  if (sample() && action === 'demo-accept') return changeChallenge({ id, decision: 'accept' }, partner(c))
  if (sample() && action === 'demo-log' && c.status === 'active' && !c.done[partner(c)]) {
    addActivity(room(), partner(c), { id: uid(), move: c.move, minutes: c.minutes })
    save()
    return render()
  }
  if (action === 'start' || action === 'log') return start(c.move, c.minutes, action === 'log')
  if (action === 'end') return pop('End this challenge?', `<p>Both of you keep your saved moves and trail steps.</p>
    <button class="primary" data-do="pair-cancel" data-id="${id}">End for both</button>
    <button class="subtle" data-do="close">Keep challenge</button>`)
  return changeChallenge({ id, decision: action })
}

function squad() {
  if (solo()) return `<h1>Climb with friends</h1>
    <p>Move at your own pace. Each friend’s turn brings the whole squad closer to the peak.</p>
    <article class="card inset team-start"><span class="eyebrow">${icon('users',16)} Up to 6 friends</span>
    <h2>One trail, different schedules</h2>
    <div class="tips"><div><i>1</i>Share a private invite with your friends.</div>
      <div><i>2</i>Take turns to earn a bonus step.</div>
      <div><i>3</i>Reach ten steps to unlock the next peak.</div></div>
    <button class="primary" data-do="create">${icon('plus',17)} Start a squad</button>
    <button class="secondary" data-do="join">Join with a code</button>
    ${Object.keys(state.sessions).length ? '<button class="subtle" data-do="switch">My squads</button>' : ''}</article>
    <small class="privacy">Your solo activity stays on this device. Only moves you save in a squad appear on its trail.</small>`
  const r = room()
  return `<h1>${esc(r.name)}</h1>
    <p>${sample() ? 'These are sample friends. Start a squad to climb with yours.' : 'Share your invite with up to five friends. Take turns for bonus steps.'}</p>
    <div class="card inset">
    <div class="members">${r.people.map(p => `<div>${avatar(p.face,43)}<small>${display(p.id)}</small></div>`).join('')}</div>
    <button class="primary" data-do="invite">${icon('plus')} ${sample() ? 'Start a squad' : 'Invite friends'}</button>
    <button class="subtle" data-do="switch">${sample() && !Object.keys(state.sessions).length ? 'Join with a code' : 'Switch or join a squad'}</button>
    </div>
    ${challengeList()}
    <div class="section"><h2>Squad activity</h2><button data-do="trail" class="link">${icon('flag',15)} ${climb(r.total).current}/10 steps</button></div>
    ${feed()}
    ${session() ? '<button class="subtle" data-do="sync">Refresh squad</button><button class="subtle" data-do="leave">Leave this squad</button>' : ''}`
}

function progress() {
  const hist = state.history
  const days = new Set(hist.map(e => day(e.at)))
  const total = hist.reduce((sum,e) => sum + e.minutes, 0)
  const week = Array.from({ length: 7 }, (_,i) => day() + i - 6)
  const count = week.filter(d => days.has(d)).length
  const badges = [
    ['flag', 'First step', 'Finish a move', hist.length > 0],
    ['bolt', 'Team player', 'Take a relay bonus', hist.some(e => e.steps === 2)],
    ['medal', 'Regular', 'Move on 3 days', days.size >= 3],
    ['users', 'Trail partners', 'Finish a friend challenge', [{ id:'me', room:state.demo }, ...Object.values(state.sessions)]
      .some(s => s.room.challenges?.some(c => c.status === 'complete' && [c.from,c.to].includes(s.id)))],
    ['mountain', 'Summiteer', 'Land the last step', hist.some(e => climb(e.total).current < e.steps)]
  ]
  return `<h1>Your progress</h1><p>Your moves across all squads on this device.</p>
    <article class="card inset">
      <span class="eyebrow">${icon('sparkle',16)} Last 7 days</span>
      <h2>${count} active day${count === 1 ? '' : 's'}</h2>
      <div class="week">${week.map(d => `<div class="${days.has(d) ? 'hit' : ''}"><small>${new Date(d * 86400000).toLocaleDateString('en',{ weekday:'short',timeZone:'UTC' })}</small><span>${days.has(d) ? icon('check',16) : '·'}</span></div>`).join('')}</div>
      <div class="stats">${[[hist.length,'Moves'], [total,'Minutes'], [hist.reduce((s,e) => s + e.steps, 0),'Steps']].map(([n,label]) => `<div><b>${n}</b><small>${label}</small></div>`).join('')}</div>
    </article>
    <button class="report-entry card" data-do="report" aria-label="Weekly report">${icon('sparkle',23)}<span class="grow">Weekly report<small>${portable ? 'Your week on this device' : 'See patterns and plan with Gemini'}</small></span>${icon('next',18)}</button>
    ${hist.length ? `<button class="secondary story-link" data-do="story" data-n="0">${icon('share',17)} Share latest move</button>` : ''}
    <h2>Trail badges</h2>
    <div class="badges">${badges.map(([symbol,title,hint,won]) => `<div class="card ${won ? 'won' : ''}">${icon(symbol,23)}<b>${title}</b><small>${won ? 'Earned' : hint}</small></div>`).join('')}</div>
    <h2>Move history</h2>
    ${!hist.length ? `<p>Every minute counts. Try a short move to get started.</p><button class="primary" data-do="tab" data-n="1">Pick a move</button>` :
      hist.map((e,i) => `<div class="activity">${object(e.move)}<div class="grow"><b>${moves[e.move].name}</b>
        <small>${e.minutes} min · ${new Date(e.at).toLocaleDateString('en',{ month:'short', day:'numeric' })} · ${esc(e.squad)}</small></div>
        <span class="points">+${e.steps} ${icon('bolt',14)}</span><button class="round" data-do="story" data-n="${i}" aria-label="Share ${moves[e.move].name}">${icon('share',16)}</button></div>`).join('')}`
}

function keepWeek(plan) {
  if (plan.reminder && !validClock(plan.reminder)) return notify('Choose a valid reminder time.')
  state.weekPlan = plan
  save()
  render()
  coachReview()
}

function reminderBanner() {
  if (!reminderDue(state.weekPlan, state.history)) return ''
  const pick = state.weekPlan.days[day() - state.weekPlan.first]
  return `<aside class="due row" aria-label="Today's reminder">${icon('bell',18)}
    <div class="grow">Time for ${moves[pick.move].name.toLowerCase()}<small>My week · ${pick.minutes} min</small></div>
    <button class="link" data-do="week-start">Start</button>
    <button class="round" data-do="reminder-skip" aria-label="Dismiss for today">${icon('close',15)}</button></aside>`
}

function reminderEditor(time = state.weekPlan.reminder || '19:00') {
  const plan = state.weekPlan
  if (!activeWeek(plan)) return coachReview()
  pop('Move reminders', `<p>Choose a local time for the remaining move days in this plan. Rest days are skipped.</p>
    <form data-form="reminder">
      <label>Reminder time<input name="time" type="time" value="${time}" required></label>
      <p>Rally shows a reminder when it’s open or when you return that day. Finish the planned move or dismiss the reminder to clear it.</p>
      <button class="primary">${icon('bell',17)} Save reminder</button>
    </form>
    ${plan.reminder ? `<button class="subtle" data-do="reminder-off">Turn off in Rally</button>` : ''}
    <p>For alerts outside Rally, save your time and download the calendar file from My week. Import it into your calendar and check its alert settings. Manage imported events there.</p>`)
}

function downloadPlan() {
  const data = calendarFile(state.weekPlan)
  if (!data) return notify('No upcoming reminders left in this plan.')
  const url = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'Rally-week.ics'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  notify('Import the file into your calendar to get alerts outside Rally.')
}

function weeklyReport(example = false) {
  const stats = example ? { minutes: 16, days: 3, byMove: [2,1,1,0], byTime: [1,0,3] } : weekSummary(state.history)
  const count = stats.byTime.reduce((sum,n) => sum + n, 0)
  if (!count) return pop('Weekly report', `<div class="card inset report-overview">
      <span class="eyebrow">${icon('bars',15)} Last 7 days</span>
      <h2>Your week starts with one move</h2><p>Save a move to see when and how you made time for yourself.</p></div>
      <button class="primary" data-do="tab" data-n="1">Choose a move</button>
      <button class="subtle" data-do="report-example">Try a sample week</button>`)
  const period = ['Morning','Afternoon','Evening']
  const popular = Math.max(...stats.byTime)
  const trend = stats.byTime.filter(n => n === popular).length === 1 && count > 1
    ? `${period[stats.byTime.indexOf(popular)]} moves led your week.${popular > 1 ? ' Try that time again.' : ''}`
    : count === 1 ? 'One move is a start. Try a second day when it fits.' : 'You made time to move at different points in the day.'
  pop('Weekly report', `<article class="card inset report-overview">
    <span class="eyebrow">${icon('bars',16)} ${example ? 'Sample week · Fictional' : 'Last 7 days · On device'}</span>
    <h2>${stats.days} active day${stats.days === 1 ? '' : 's'} · ${stats.minutes} min</h2>
    <div class="dayparts">${stats.byTime.map((n,i) => `<div><span>${period[i]}</span>
      <div><i style="width:${n/count*100}%"></i></div><b>${n}</b></div>`).join('')}</div>
    <small class="report-counts"><span>${count} move${count === 1 ? '' : 's'}</span>${stats.byMove.map((n,i) => n ? `<span>${moves[i].name} × ${n}</span>` : '').join('')}</small>
    <p>${trend}</p></article>
    <div class="report-result" aria-live="polite">
      ${portable ? '<p>Open the live app to get Gemini’s analysis and a suggested week.</p>' :
        `<p>Share only these ${example ? 'sample ' : ''}totals and today’s weekday with Gemini for a tip and a seven-day plan. Names, ratings and individual entries stay private.</p>
        <button class="primary generate-report">${icon('sparkle',18)} Generate AI report</button>`}
    </div>`, 'report')
  const trigger = sheet.querySelector('.generate-report')
  if (trigger) trigger.addEventListener('click', () => generateReport(stats))
}

async function generateReport(stats) {
  const area = sheet.querySelector('.report-result')
  const first = day()
  const controller = new AbortController()
  reportRequest = controller
  area.innerHTML = `<p class="thinking">${icon('sparkle',17)} Reviewing your week…</p>`
  let error
  try {
    const response = await fetch('/api/coach', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report: stats, weekday: new Date().getDay() }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])
    })
    const result = await response.json()
    if (controller.signal.aborted) return
    if (response.ok && result.days?.length === 7 && result.nextStep) {
      proposedWeek = { first, days: result.days }
      area.innerHTML = `<div class="report-insight"><span class="eyebrow">${icon('sparkle',16)} Gemini reflection</span>
        <p>${esc(result.message)}</p><h3>One thing to try</h3><p>${esc(result.nextStep)}</p></div>
        <button class="primary" data-do="report-plan">Review suggested week ${icon('arrow',17)}</button>`
      return
    }
    error = Object.hasOwn(issues, result.error) ? issues[result.error] : issues.unusable
  } catch {
    if (controller.signal.aborted) return
    error = issues.unavailable
  }
  area.innerHTML = `<p>${error} Your local summary is still here.</p>
    <button class="secondary" type="button">Try again</button><button class="subtle" data-do="coach-tab" data-n="0">Use My plan</button>`
  area.querySelector('button').onclick = () => generateReport(stats)
}

// Coach is opt-in. Text and check-in controls live only while this sheet is open.
// Only completed, rated moves provide training examples.
let checkIn
let proposed

function coachTabs(tab) {
  return `<div class="coach-tabs">${['My plan','My week','AI chat'].map((name,i) =>
    `<button data-do="coach-tab" data-n="${i}" aria-pressed="${tab === i}">${i === 2 ? icon('sparkle',15) : ''}${name}</button>`).join('')}</div>`
}

function coachChat(initialMessage = '', direct = false, draft = '') {
  const title = `<span class="assistant-title">${assistantFace()}<span>Rally AI<small>${portable ? 'On this device' : 'Fitness assistant · Gemini'}</small></span></span>`
  pop(title, `<div class="coach-body chat-body">${direct ? '' : coachTabs(2)}<div class="chat"></div></div>`, 'chat')
  leaveChat = mountChat(sheet.querySelector('.chat'), {
    portable, esc, initialMessage, draft, replace: activeWeek(state.weekPlan),
    begin: pick => start(pick.move, pick.minutes, false, 1),
    keep: keepWeek, inviteFriend: challengeEditor, setReminder: reminderEditor
  })
}

function openCoach() {
  checkIn = { energy: 1, limit: null, swap: 0 }
  coachHome()
}

function coachHome() {
  pop('Rally Coach', `<div class="coach-body">
    ${coachTabs(0)}
    <form data-form="coach" class="check-in">
      <div class="coach-label"><h3>How’s your energy?</h3></div>
      <div class="energy">${energyNames.map((name,i) => `<button type="button" data-do="energy" data-n="${i}" aria-pressed="${checkIn.energy === i}"><i class="charge c${i}"></i>${name}</button>`).join('')}</div>
      <div class="coach-request"><input name="context" aria-label="Tell Coach about your day" placeholder="I missed 3 days and have 5 min" maxlength="150" autocomplete="off">
      <button aria-label="Update my plan">${icon('arrow',20)}</button></div>
      <div class="coach-examples"><button type="button" data-do="comeback">Back after a break</button>
        <button type="button" data-do="short-plan">2 min at my desk</button></div>
    </form>
    <div class="coach-result" aria-live="polite"></div>
    <div class="coach-about"><details><summary>How Coach learns</summary>
      <p>Coach compares your check-in with your goals and up to five similar moves you’ve rated. It estimates a duration, then applies your time limit. Low energy and comebacks are capped at three minutes. Short requests work best.</p>
      <p>My plan and your ratings stay on this device. Edit ratings under My week. AI chat is separate and sends messages to Gemini.</p></details></div>
    </div>`, 'coach')
  refreshCoach()
}

function refreshCoach() {
  const input = sheet.querySelector('[name=context]').value
  const area = sheet.querySelector('.coach-result')
  proposed = coachPlan({ ...checkIn, input, history: state.history, profile: state.profile })
  sheet.querySelectorAll('[data-do=energy]').forEach((b,i) => b.setAttribute('aria-pressed', String(i === checkIn.energy)))
  if (proposed.error) {
    area.innerHTML = `<div class="card inset coach-error">${icon('info',20)}<p>${esc(proposed.error)}</p></div>`
    return
  }
  const p = proposed
  const m = moves[p.move]
  const challenge = squadMission(room(), me())
  const peak = climb(room().total)
  const points = reward(room(), me())
  area.innerHTML = `<article class="card coach-pick">
    <div class="row"><div class="grow"><span class="eyebrow">${icon('sparkle',14)} ${p.heading}</span>
      <h2>${m.name}</h2>${details(p.move,p.minutes)}</div>${object(p.move)}</div>
    <p>${esc(p.reason)}</p>
    <div class="coach-route">${icon('flag',15)} ${peak.left} step${peak.left === 1 ? '' : 's'} to ${peak.name}<b>+${points} step${points > 1 ? 's' : ''} now</b></div>
    </article>
    <button class="primary" data-do="coach-start">${icon('play',16)} Start ${p.minutes} min ${m.action}</button>
    <div class="coach-links">
      ${p.options > 1 ? `<button data-do="coach-swap">${icon('swap',15)} Another move</button>` : ''}
      <button data-do="coach-timing">${icon('clock',15)} ${checkIn.limit ? checkIn.limit + ' min limit' : 'Set time limit'}</button></div>
    <div class="coach-quest"><span>${icon('users',19)}</span>
      <div class="grow"><small>Squad challenge</small><b>${challenge.title}</b><p>${challenge.text}</p>
      ${challenge.invite ? '<button class="link" data-do="invite">Invite a friend</button>' : ''}</div></div>`
}

function coachTiming() {
  const section = sheet.querySelector('.coach-links')
  section.innerHTML = `<div class="coach-cap"><small>Maximum time</small><div>
    ${[null,...durations].map(n => `<button data-do="coach-cap" data-n="${n || 0}" aria-pressed="${checkIn.limit === n}">${n ? n + 'm' : 'Auto'}</button>`).join('')}
  </div></div>`
}

function rateButtons(value, action, id = '') {
  return `<div class="effort-options">${effortNames.map((name,i) =>
    `<button data-do="${action}" data-id="${id}" data-n="${i}" aria-pressed="${value === i}">${name}</button>`).join('')}</div>`
}

function coachReview() {
  const week = coachWeek(state.history)
  const count = ratedMoves(state.history).length
  const max = Math.max(1,...week.bars)
  const last = state.history[0]
  const next = coachPlan({ profile: state.profile, history: state.history })
  pop('Rally Coach', `<div class="coach-body">${coachTabs(1)}
    ${activeWeek(state.weekPlan) ? weekCard(state.weekPlan, true) : ''}
    <article class="card inset coach-week">
      <span class="eyebrow">${icon('bars',15)} Last 7 days</span>
      <h2>${week.days} active day${week.days === 1 ? '' : 's'} · ${week.minutes} min</h2>
      <div class="coach-bars">${week.bars.map((min,i) =>
        `<div><b>${min || ''}</b><i style="height:${min ? Math.max(6, min / max * 49) : 3}px"></i><small>${new Date((day()-6+i)*86400000).toLocaleDateString('en',{weekday:'short',timeZone:'UTC'})}</small></div>`).join('')}</div>
      <p>${week.insight}${week.relays ? ` You earned ${week.relays} relay bonus${week.relays > 1 ? 'es' : ''}.` : ''}</p>
      <button class="link report-link" data-do="report">${icon('sparkle',15)} Weekly report ${icon('next',15)}</button>
    </article>
    ${last ? `<div class="coach-rating"><h3>How did your last move feel?</h3>
      <small>${moves[last.move].name} · ${last.minutes} min · Private</small>
      ${rateButtons(last.effort,'coach-rate',last.id)}</div>` : ''}
    <div class="next-coach" aria-live="polite"><small>Next suggestion · Steady energy</small>
      <h3>${moves[next.move].name} · ${next.minutes} min</h3><p>${esc(next.reason)}</p></div>
    <button class="${activeWeek(state.weekPlan) ? 'secondary' : 'primary'}" data-do="coach-tab" data-n="0">Review my plan ${icon('arrow',17)}</button>
    ${count ? `<button class="subtle forget" data-do="coach-reset">Clear ${count} private rating${count === 1 ? '' : 's'}</button>` : '<small class="privacy">Your personal ratings stay on this device.</small>'}
    </div>`, 'coach-week')
}

function changeEffort(event, value) {
  if (event.effort === value) delete event.effort
  else event.effort = value
  save()
}

function clearRatings() {
  for (const e of state.history) {
    delete e.effort
    delete e.energy
  }
  save()
  coachReview()
}

// The planner keeps the text in this sheet only. A chosen activity uses
// the same timer and scoring path as one picked from the library.
const prompts = ['2 min at my desk', 'Low energy today', 'I need fresh air', 'Something fun']
function askRally() {
  pop('Ask Rally', `<div class="planner">
    <div class="planner-intro"><span>${icon('sparkle',25)}</span><b>What fits your day?</b></div>
    <form data-form="plan">
      <label>Time, space or energy<input name="request" maxlength="150" autocomplete="off"
        placeholder="I have 4 min between meetings" required></label>
      <div class="examples">${prompts.map((p,i) =>
        `<button type="button" data-do="example" data-n="${i}">${p}</button>`).join('')}</div>
      <button class="primary">${icon('sparkle',17)} Find my move</button>
    </form>
    <div id="suggestion" aria-live="polite"></div>
    <small class="privacy">On-device matching · Your words stay here</small>
    <details><summary>How does Rally choose?</summary>
      <p>Rally compares your words with 40 example requests for four moves. It checks for time and movement limits. When there’s no close match, it uses your current goal and recent moves. Choose 1 to 15 minutes.</p>
    </details>
  </div>`, 'planner')
}

function plannerResult(input) {
  const result = planMove(input, state.profile, state.history)
  const form = sheet.querySelector('[data-form="plan"]')
  const area = sheet.querySelector('#suggestion')
  if (result.error) {
    area.innerHTML = `<p class="plan-error">${esc(result.error)}</p>`
    return
  }
  form.hidden = true
  sheet.querySelector('.planner-intro').hidden = true
  area.dataset.move = result.move
  area.dataset.minutes = result.minutes
  const m = moves[result.move]
  area.innerHTML = `<button class="prompt-edit" data-do="edit-plan">
      <span>“${esc(input.trim())}”</span><b>Edit</b></button>
    <div class="card inset match">
      <span class="eyebrow">${icon('sparkle',14)} ${result.matched ? 'Your match' : 'A suggested starting point'}</span>
      <div class="row">${object(result.move)}<div class="grow"><h2>${m.name}</h2>${details(result.move,result.minutes)}</div></div>
      <p>${result.reason} ${result.timing}</p>
    </div>
    <button class="primary" data-do="plan-start">${icon('play',16)} Start ${result.minutes} min ${m.action}</button>
    <button class="subtle" data-do="plan-details">See instructions & adjust time ${icon('next',15)}</button>`
  sheet.querySelector('.sheet-scroll').scrollTop = 0
  area.querySelector('.primary').focus({ preventScroll: true })
}

function editPlan() {
  sheet.querySelector('[data-form="plan"]').hidden = false
  sheet.querySelector('.planner-intro').hidden = false
  sheet.querySelector('#suggestion').replaceChildren()
  sheet.querySelector('[name=request]').focus()
}

function noteEditor() {
  const note = state.workout.note
  pop('Leave a trail note', `<p>Pick a message to appear during a friend’s next workout. They can be moving at any pace.</p>
    <form data-form="note">
      <div class="phrases">${phrases.map((p,i) =>
        `<label><input type="radio" name="phrase" value="${i}" ${i === (note?.phrase ?? 0) ? 'checked' : ''}><span>${p}</span></label>`).join('')}
      </div>
      <h3>When should it open?</h3>
      <div class="checkpoints">${checkpoints.map((s,i) =>
        `<label><input type="radio" name="stage" value="${i}" ${i === (note?.stage ?? 1) ? 'checked' : ''}><span>${s.name}</span></label>`).join('')}
      </div>
      <button class="primary">${icon('letter',17)} Attach note</button>
      ${note ? '<button type="button" class="subtle" data-do="remove-note">Remove note</button>' : ''}
    </form>`, 'write-note')
}

function attachNote(note) {
  state.workout.note = note
  save()
  dismiss()
  render()
}

function readNote(id) {
  const event = room().events.find(e => e.id === id)
  const note = event.note
  const mine = event.by === me()
  const waiting = nextNote(room(), me())?.id === id
  const when = checkpoints[note.stage].name
  pop('Trail note', `<div class="letter-preview card inset">
    ${avatar(person(event.by).face,56)}
    <small>${mine ? 'From you' : 'From ' + display(event.by)} · ${when}</small>
    <h2>“${phrases[note.phrase]}”</h2>
    </div><p>${waiting ? 'This note will open automatically during your next timed move.' :
      mine ? 'Your squad can read this note in the feed or during a timed move.' : 'This note is saved with your friend’s move.'}</p>
    <button class="primary" data-do="${waiting ? 'start' : 'close'}">${waiting ? 'Start ' + today().minutes + ' min ' + moves[today().move].action : 'Close note'}</button>`)
}

function updateNote(w, elapsed) {
  const note = w.incoming
  if (!note) return
  const slot = screen.querySelector('.incoming')
  const visible = noteVisible(note, elapsed)
  const reacted = Object.hasOwn(room().events.find(e => e.id === note.id)?.cheers || {}, me())
  const key = visible + '-' + reacted
  if (slot.dataset.key === key) return
  slot.dataset.key = key
  slot.classList.toggle('revealed', visible)
  slot.innerHTML = `${avatar(person(note.by).face,34)}
    <div class="grow"><small>${display(note.by)} · Trail note</small>
      <b>${visible ? phrases[note.phrase] : 'Opens ' + (note.stage === 1 ? 'halfway through' : 'in the last quarter')}</b>
    </div>
    ${visible ? `<button class="cheer ${reacted ? 'cheered' : ''}" aria-label="Cheer for ${display(note.by)}"
       aria-pressed="${reacted}" data-do="cheer" data-id="${note.id}">🔥 ${reacted ? icon('check',14) : '+'}</button>` : icon('letter',18)}`
}

// Duration is measured from a deadline, so background tabs do not lose seconds.
const remaining = w => Math.max(0, w.end ? w.end - Date.now() : w.left)
function start(move, minutes, logged = false, energy = null) {
  const left = minutes * 60000
  state.pick = null
  state.workout = { id: uid(), move, minutes, left, end: logged ? 0 : Date.now() + left, logged }
  if (energy !== null) state.workout.energy = energy
  if (!logged) state.workout.incoming = nextNote(room(), me())
  save()
  go()
}

function timer() {
  const w = state.workout
  const m = moves[w.move]
  const complete = w.logged || remaining(w) === 0
  if (complete) {
    return `<div class="workout complete ${w.energy != null ? 'coached' : ''}">
      <span class="eyebrow">${icon('check',18)} ${w.logged ? 'Log a move' : 'Time’s up'}</span>
      <h1>${w.logged ? 'Finished this move?' : 'You did it!'}</h1>
      <div class="finish-art">${object(w.move)}</div>
      <h2>${m.name}</h2><p>${w.minutes} min · ${esc(room().name)}</p>
      ${w.energy != null ? `<div class="coach-rating"><h3>How did that feel?</h3>
        <small>Optional · Only Coach uses this rating</small>
        ${rateButtons(w.effort,'workout-rate')}</div>` : ''}
      ${solo() ? '' : `<button class="card attach" data-do="write-note" aria-label="${w.note ? 'Edit trail note' : 'Leave a trail note'}">${icon('letter',21)}
        <span class="grow"><b>${w.note ? phrases[w.note.phrase] : 'Leave a trail note'}</b>
          <small>${w.note ? checkpoints[w.note.stage].name + ' · Edit note' : 'Encourage a friend mid-workout'}</small></span>
        ${icon(w.note ? 'check' : 'plus',18)}</button>`}
      <p class="explain">${!session() ? 'This adds your move to the climb and your history on this device.' : 'Your squad will see this activity, its duration and your nickname.'}</p>
      <button class="primary" data-do="finish">${icon('flag')} Save to climb</button>
      <button class="subtle" data-do="cancel">${w.logged ? 'Cancel' : 'Discard move'}</button>
    </div>`
  }
  return `<div class="workout">
    <span class="eyebrow">${w.minutes} min · ${m.level}</span>
    <h1>${m.name}</h1>
    <div class="dial">
      <svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="113"/><circle id="ring" pathLength="100" cx="120" cy="120" r="113"/></svg>
      ${object(w.move)}
      <b id="counter"></b><small>${w.end ? 'remaining' : 'Paused'}</small>
    </div>
    <article class="card inset"><span id="phase" class="eyebrow"></span><p id="cue"></p>
      ${w.incoming ? '<div class="incoming" aria-live="polite"></div>' : ''}</article>
    <small>Go at your own pace. Rest whenever you need.</small>
    <button class="primary" data-do="pause">${icon(w.end ? 'pause' : 'play',16)} ${w.end ? 'Pause' : 'Resume'}</button>
    <button class="subtle" data-do="cancel">End early</button>
  </div>`
}

function tick() {
  const w = state.workout
  const counter = screen.querySelector('#counter')
  if (!w || !counter) return
  const left = remaining(w)
  if (!left) {
    dismiss()
    render()
    return
  }
  const secs = Math.ceil(left / 1000)
  const fraction = left / (w.minutes * 60000)
  const step = Math.min(3, Math.floor(4 * (1 - fraction)))
  counter.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2,'0')}`
  screen.querySelector('#ring').style.strokeDasharray = `${fraction * 100} 101`
  screen.querySelector('#phase').textContent = ['Ease in', 'Find your rhythm', 'Keep it easy', 'Wind down'][step]
  screen.querySelector('#cue').textContent = moves[w.move].cues[step]
  updateNote(w, 1 - fraction)
}

function pause() {
  const w = state.workout
  if (w.end) {
    w.left = remaining(w)
    w.end = 0
  } else w.end = Date.now() + w.left
  dismiss()
  save()
  render()
}

function endEarly() {
  const w = state.workout
  if (w.logged) {
    state.workout = null
    save()
    go(1)
    return
  }
  if (w.end) pause()
  const elapsed = w.minutes - w.left / 60000
  const credit = w.left ? Math.floor(elapsed) : 0
  pop('End this move?', `<p>${credit ? 'Save a shorter move. It still counts toward the climb.' : 'Your other moves are safe. Discarding this one won’t change the climb.'}</p>
    ${credit ? `<button class="primary" data-do="shorter" data-n="${credit}">Save as a ${credit} min move</button>` : ''}
    ${w.left ? '<button class="secondary" data-do="pause">Keep going</button>' : ''}
    <button class="subtle" data-do="discard">Discard this move</button>`)
}

async function finish() {
  const w = state.workout
  const data = { id: w.id, move: w.move, minutes: w.minutes, note: w.note }
  let event
  if (session()) {
    const result = await api('log', data)
    session().room = result.room
    disconnected = false
    event = result.event
  } else {
    event = addActivity(room(), me(), data)
  }
  const entry = { ...event, squad: room().name, demo: !state.active, solo: solo() }
  if (w.effort != null) {
    entry.effort = w.effort
    entry.energy = w.energy
  }
  state.history.unshift(entry)
  state.workout = null
  save()
  go()
  const before = climb(event.total - event.steps)
  const after = climb(event.total)
  const summit = after.index !== before.index
  const partners = myChallenges().filter(c => c.done[me()] === event.id && c.status === 'complete')
  pop(summit ? 'Summit reached!' : solo() ? 'You moved up the trail!' : 'You moved the squad!', `<div class="celebrate">
    ${mountain({ ...before, current: summit ? goal : after.current }, true)}
    <div class="win-score">
      ${summit ? summitBadge() : ''}
      <h1>+${event.steps} step${event.steps > 1 ? 's' : ''}</h1>
      <span class="burst" aria-hidden="true">${Array.from({length: 12}, (_,i) => `<i style="--i:${i}"></i>`).join('')}</span>
    </div>
    <p>${event.minutes} min · ${moves[event.move].name}${event.steps === 2 ? ' · Relay bonus' : ''}</p>
    <div class="card inset">${summit ? `${solo() ? 'You' : 'Your squad'} conquered ${before.name}! ${after.current ? 'One extra step carried over to ' : 'Next up, '}${after.name}.` : `${after.left} more step${after.left === 1 ? '' : 's'} to ${after.name}. ${solo() ? 'Come back whenever you’re ready.' : 'A friend can follow you for a bonus step.'}`}</div>
    ${partners.length ? `<h3 class="pair-win">${icon('medal')} Trail partners earned!</h3>` : ''}
    <button class="primary" data-do="close">Back to the trail</button>
    <div class="win-actions">${w.energy != null ? '<button class="subtle" data-do="coach-tab" data-n="1">See next plan</button>' : '<button class="subtle" data-do="tab" data-n="3">View progress</button>'}
    <button class="subtle" data-do="story" data-n="0">${icon('share',16)} Story card</button></div></div>`)
  animateClimb(before.current, summit ? goal : after.current)
}

let storyFile
let storyUrl

function clearStory() {
  if (storyUrl) URL.revokeObjectURL(storyUrl)
  storyUrl = storyFile = null
}

async function showStory(index) {
  const event = state.history[index]
  const canvas = await makeStory(event)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('Couldn’t create a card. Try again.')
  clearStory()
  storyFile = new File([blob], 'Rally-' + event.at + '.png', { type: 'image/png' })
  storyUrl = URL.createObjectURL(storyFile)
  const canShare = navigator.share && navigator.canShare?.({ files: [storyFile] })
  pop('Your story card', `<div class="story-canvas"></div>
    <small class="privacy">No names or invite codes · 1080 × 1920 PNG</small>
    ${canShare ? `<button class="primary" data-do="share-story">${icon('share',18)} Share image</button>` : ''}
    <button class="${canShare ? 'subtle' : 'primary'}" data-do="download">${icon('download',18)} Download PNG</button>
    <button class="subtle" data-do="tab" data-n="3">View progress</button>`, 'story')
  sheet.querySelector('.story-canvas').append(canvas)
}

function downloadStory() {
  const link = document.createElement('a')
  link.href = storyUrl
  link.download = storyFile.name
  document.body.append(link)
  link.click()
  link.remove()
}

function render() {
  screen.classList.toggle('touring', tourPage >= 0)
  if (tourPage >= 0) {
    nav.hidden = true
    screen.innerHTML = tour()
    return
  }
  const y = screen.scrollTop
  const draft = screen.querySelector('.home-chat input')
  const editing = draft && document.activeElement === draft
  nav.hidden = Boolean(state.workout)
  if (state.workout) {
    screen.innerHTML = timer()
    tick()
  } else {
    screen.innerHTML = header() + [home,library,squad,progress][tab]()
    // A squad update can redraw Today while someone is typing.
    if (tab === 0 && draft) {
      screen.querySelector('.home-chat input').replaceWith(draft)
      if (editing) draft.focus({ preventScroll: true })
    }
    nav.innerHTML = tabs.map(([label,symbol],i) =>
      `<button data-do="tab" data-n="${i}" ${i === tab ? 'aria-current="page"' : ''}>${icon(symbol,22)}${label}</button>`).join('')
    drawRoute()
  }
  screen.scrollTop = y
}

function trail() {
  const { index, name, current } = climb(room().total)
  const bonus = reward(room(), me()) === 2
  pop(name, `<p>${esc(room().name)} · Climb ${index + 1}</p>
    <div class="card inset">
      <div class="section"><h2>${current} of 10 steps</h2>${icon('mountain',25)}</div>
      <div class="progress"><i style="width:${current * 10}%"></i></div>
    </div>
    <div class="explanation">
      <h3>${icon('flag')} Every move counts</h3><p>Log any move for one step, even if it’s just a minute. Reach 10 together to unlock another peak. Extra steps carry over.</p>
      <h3>${icon('bolt')} Pass the relay</h3><p>Take a turn after someone else to earn one extra step. There’s no time limit and nothing resets if you take a break.</p>
      <strong>${bonus ? `${display(room().events[0].by)} went last. Take the next turn for +2 steps.` : 'Your next move is worth one step.'}</strong>
    </div><button class="primary" data-do="tab" data-n="1">Choose a move</button>`)
}

function preview(logged = false) {
  const m = moves[selectedMove]
  pop(m.name, `<p>${logged ? 'How many minutes did you finish?' : m.summary}</p>${times()}
    ${logged ? '' : `<div class="tips">${m.cues.map((cue,i) => `<div><i>${i+1}</i>${cue}</div>`).join('')}</div>`}
    <button class="primary" data-do="${logged ? 'manual' : 'custom'}">${icon(logged ? 'check' : 'play',16)} ${logged ? 'Review move' : 'Start ' + selectedTime + ' min ' + m.action}</button>
    <button class="subtle" data-do="${logged ? 'quick' : 'manual'}">${logged ? 'Choose another move' : 'I already did this'}</button>`, logged ? 'manual' : 'preview')
}

function swap() {
  pop('Swap your move', `<p>${today().reason} Pick a time and a move.</p>${times()}${choices()}`, 'swap')
}

function profileFields() {
  const p = person(me())
  return `<div class="av-picker">${[0,1,2,3].map(n => `<label><input type="radio" name="face" value="${n}" aria-label="Avatar ${n+1}" ${p.face === n ? 'checked' : ''}>${avatar(n,52)}</label>`).join('')}</div>
    <label>Nickname<input name="nickname" required maxlength="16" autocomplete="nickname" placeholder="Choose a nickname" value="${esc(p.name)}"></label>`
}

function profile() {
  const p = state.profile
  pop('Your profile', `<p>Personalize the next move on your trail.</p>
    <form data-form="profile">${profileFields()}
      <label>My goal<select name="focus">
        <option value="-1">Mix it up</option>
        ${moves.map((m,i) => `<option value="${i}" ${p.focus === i ? 'selected' : ''}>${m.focus}</option>`).join('')}
      </select></label>
      <label>Usual time<select name="minutes">${durations.map(n => `<option ${p.minutes === n ? 'selected' : ''} value="${n}">${n} min</option>`).join('')}</select></label>
      <p>Time and goal stay on this device. ${solo() ? 'Your personal trail is private.' : 'Your current squad sees your nickname, avatar, cheers and moves.'}</p>
      <button class="primary">Save profile</button>
    </form><button class="subtle" data-do="tour-replay">${icon('play',15)} Replay introduction</button>
    <button class="subtle" data-do="privacy">Privacy &amp; data</button>`)
}

function privacyInfo() {
  pop('Privacy &amp; data', `<div class="explanation">
    <h3>On this device</h3><p>Personal history, ratings, plans, reminders and squad access stay in this browser. Anyone using this browser profile can see them. Clearing site data loses your access.</p>
    <h3>When you join a squad</h3><p>Members see your nickname, avatar, saved moves, times, cheers, challenges and preset notes. Keep the invite private. To remove your membership and activity from the shared feed, open Squad and choose Leave this squad. The climb total stays.</p>
    <h3>When you use AI</h3><p>Gemini receives the weekday and your chat, including up to three recent exchanges. Weekly reports share totals only when you choose Generate AI report. Avoid personal details. AI can make mistakes.</p>
    <p>Rally limits AI use with daily counters and a daily pseudonymous network identifier. The app does not store your chat transcript on the server.</p></div>
    <button class="secondary" data-do="clear-device">Clear this device</button>`)
}

function setup(join = false, code = '') {
  if (portable) {
    pop('Shared squads', '<p>Open the live Rally app to create a squad, join by code and sync with friends.</p><button class="primary" data-do="close">Continue offline</button>')
    return
  }
  pop(join ? 'Join a squad' : 'Start a squad', `<p>${join ? 'Enter the invite from your friend.' : 'Start at base camp and invite up to five friends.'} Use a nickname.</p>
    <form data-form="${join ? 'join' : 'create'}">
      ${join ? `<label>Invite code<input required autocomplete="off" name="code" maxlength="10" minlength="10" value="${esc(code)}" placeholder="10 characters" autocapitalize="characters"></label>` :
        '<label>Squad name<input required maxlength="24" autocomplete="off" name="title" placeholder="e.g. The Trail Mix"></label>'}
      ${profileFields()}
      <p>Anyone with the code can join and see your nickname, moves, notes and challenges. Keep this browser’s data to stay connected.</p>
      <button class="primary">${join ? 'Join squad' : 'Create squad'}</button>
    </form>
    <button class="subtle" data-do="${join ? 'create' : 'join'}">${join ? 'Start a new squad' : 'Join with a code'}</button>`)
}

const inviteUrl = () => location.origin + location.pathname + '#join=' + state.active
function invite() {
  if (!session()) return setup()
  pop('Invite friends', `<p>Send the link or code to friends you trust. They’ll join ${esc(room().name)} and see its activity.</p>
    <div class="card inset invite"><small>Squad code</small><b>${state.active}</b></div>
    <input readonly aria-label="Invite link" value="${esc(inviteUrl())}">
    ${['localhost','127.0.0.1','[::1]'].includes(location.hostname) ? '<p>Local preview. Open this link in a private window on this computer. For other devices, host the server first.</p>' : ''}
    <button class="primary" data-do="copy">${icon('copy',18)} Copy invite link</button>
    ${navigator.share ? `<button class="secondary" data-do="share">${icon('share',18)} Share invite</button>` : ''}`)
}

function switcher() {
  pop('Your squads', `<p>Choose a climb saved in this browser.</p>
    ${['',...Object.keys(state.sessions)].map(code => `<button class="card option" data-do="switch-to" data-code="${code}">
      ${icon('mountain')}<span class="grow">${code ? esc(state.sessions[code].room.name) : esc(state.demo.name)}</span>
      ${icon(state.active === code ? 'check':'next')}</button>`).join('')}
    <button class="primary" data-do="join">Join with a code</button>
    <button class="secondary" data-do="create">Start a squad</button>`)
}

function activate(code) {
  state.active = code
  disconnected = false
  lastRead = 0
  save()
  go(2)
}

async function submit(form) {
  const body = Object.fromEntries(new FormData(form))
  const action = form.dataset.form
  if (action === 'reminder') {
    if (!validClock(body.time) || !activeWeek(state.weekPlan)) return notify('Check the time and your saved week.')
    return keepWeek({ first: state.weekPlan.first, days: state.weekPlan.days, reminder: body.time })
  }
  if (action === 'challenge') return changeChallenge({
    id: form.dataset.id, decision: 'send', to: body.to, move: Number(body.move), minutes: Number(body.minutes)
  })
  if (action === 'coach') {
    checkIn.swap = 0
    sheet.querySelector('[name=context]').blur()
    return refreshCoach()
  }
  if (action === 'plan') return plannerResult(body.request)
  if (action === 'note') return attachNote({ phrase: Number(body.phrase), stage: Number(body.stage) })
  const identity = { name: body.nickname.trim(), face: Number(body.face) }
  if (!identity.name) return notify('Enter a nickname first.')
  if (action === 'profile') {
    if (session()) session().room = (await api(action, identity)).room
    else Object.assign(person(me()), identity)
    state.profile = { ...identity, focus: Number(body.focus), minutes: Number(body.minutes) }
    state.pick = null
    save()
    go()
    notify('Your next move is ready.')
  } else {
    const code = body.code?.trim().toUpperCase()
    if (code && state.sessions[code]) return activate(code)
    if (!code && !body.title?.trim()) return notify('Enter a squad name.')
    const result = await api(action, { ...identity, code, title: body.title }, null)
    const key = result.session.code
    if (!state.profile.name) {
      Object.assign(state.profile, identity)
      Object.assign(state.demo.people.find(p => p.id === 'me'), identity)
    }
    state.sessions[key] = { ...result.session, room: result.room }
    activate(key)
    if (action === 'create') invite()
    else notify('You joined ' + result.room.name + '!')
  }
}

async function react(id) {
  const event = room().events.find(e => e.id === id)
  const active = !Object.hasOwn(event.cheers, me())
  if (session()) session().room = (await api('cheer', { id, active })).room
  else cheer(room(), me(), id, active)
  save()
  render()
  if (active) notify(sample() ? 'Cheer added!' : 'Cheer sent to ' + person(event.by).name + '!')
}

function notifications() {
  const list = notices()
  state.seen[state.active] = list[0]?.at || Date.now()
  save()
  render()
  pop('Notifications', list.length ? list.slice(0,20).map(n =>
    `<div class="activity">${avatar(person(n.by).face)}<div class="grow"><b>${display(n.by)}</b> ${n.text}<small>${ago(n.at)}</small></div>
      ${n.challenge ? '<button class="link" data-do="tab" data-n="2">Squad</button>' : ''}</div>`).join('') : '<p>When your friends move or cheer you on, it’ll show up here.</p>')
}

// One delegated event handler keeps sheet controls working after a re-render.
async function act({ do: action, n, id, code }) {
  const value = Number(n)
  if (action.startsWith('pair-')) return challengeAction(action.slice(5), id)
  switch (action) {
    case 'report': return weeklyReport()
    case 'report-example': return weeklyReport(true)
    case 'report-plan': {
      const area = sheet.querySelector('.report-result')
      area.querySelector('button').remove()
      area.insertAdjacentHTML('beforeend', weekCard(proposedWeek, false, activeWeek(state.weekPlan), true))
      area.querySelector('.chat-week').scrollIntoView({ block: 'start' })
      return
    }
    case 'report-save':
      return keepWeek({ ...proposedWeek, reminder: sheet.querySelector('input[type=time]').value })
    case 'reminder': return reminderEditor()
    case 'reminder-off': return keepWeek({ first: state.weekPlan.first, days: state.weekPlan.days })
    case 'reminder-skip':
      state.weekPlan.dismissed = day()
      save()
      return render()
    case 'calendar': return downloadPlan()
    case 'coach': return openCoach()
    case 'quick-chat': return openHomeChat(quickChats[value][2])
    case 'open-chat': {
      const input = screen.querySelector('.home-chat input')
      const draft = input.value
      input.value = ''
      return openHomeChat('', draft)
    }
    case 'coach-tab':
      if (value === 2 && opened === 'chat' && sheet.querySelector('.chat-log')) return
      if (value === 2) return coachChat()
      return value ? coachReview() : openCoach()
    case 'week-start': {
      const pick = state.weekPlan.days[day() - state.weekPlan.first]
      if (pick) return start(pick.move, pick.minutes, false, 1)
      return coachReview()
    }
    case 'week-remove':
      delete state.weekPlan
      save()
      render()
      return coachReview()
    case 'energy':
      checkIn.energy = value
      checkIn.swap = 0
      return refreshCoach()
    case 'comeback':
    case 'short-plan':
      checkIn.swap = 0
      sheet.querySelector('[name=context]').value = action === 'comeback' ? 'Back after a break' : '2 min at my desk'
      return refreshCoach()
    case 'coach-start':
      if (proposed && !proposed.error) return start(proposed.move, proposed.minutes, false, proposed.energy)
      return
    case 'coach-swap':
      checkIn.swap++
      return refreshCoach()
    case 'coach-timing': return coachTiming()
    case 'coach-cap':
      checkIn.limit = value || null
      return refreshCoach()
    case 'workout-rate':
      changeEffort(state.workout, value)
      screen.querySelectorAll('[data-do=workout-rate]').forEach((b,i) =>
        b.setAttribute('aria-pressed', String(i === state.workout.effort)))
      return
    case 'coach-rate':
      changeEffort(state.history.find(e => e.id === id), value)
      return coachReview()
    case 'coach-reset':
      return pop('Clear Coach ratings?', '<p>Your moves, squad steps and profile will stay. Coach will forget your effort ratings.</p><button class="primary" data-do="coach-clear">Clear ratings</button><button class="subtle" data-do="coach-tab" data-n="1">Cancel</button>')
    case 'coach-clear': return clearRatings()
    case 'ask': return askRally()
    case 'example':
      sheet.querySelector('[name=request]').value = prompts[value]
      return plannerResult(prompts[value])
    case 'edit-plan': return editPlan()
    case 'plan-start':
    case 'plan-details': {
      const result = sheet.querySelector('#suggestion').dataset
      if (action === 'plan-start') return start(Number(result.move), Number(result.minutes))
      selectedMove = Number(result.move)
      selectedTime = Number(result.minutes)
      if (tab === 1) render()
      return preview()
    }
    case 'read-note': return readNote(id)
    case 'write-note': return noteEditor()
    case 'remove-note': return attachNote(null)
    case 'story': return showStory(value)
    case 'download': return downloadStory()
    case 'share-story': return navigator.share({ files: [storyFile], title: 'My Rally move' })
    case 'tab': return go(value)
    case 'tour-replay':
      friendNext = true
      return showTour(0)
    case 'tour-next': return showTour(tourPage + 1)
    case 'tour-back': return showTour(tourPage - 1)
    case 'tour-end': return showTour(-1)
    case 'tour-person': {
      if (friendNext === Boolean(value)) return
      friendNext = Boolean(value)
      screen.querySelectorAll('.tour-switch button').forEach(button => {
        button.setAttribute('aria-pressed', Number(button.dataset.n) === value)
      })
      screen.querySelector('.tour-art').innerHTML = relayExample()
      return
    }
    case 'close': return dismiss()
    case 'trail': return trail()
    case 'notifications': return notifications()
    case 'profile': return profile()
    case 'privacy': return privacyInfo()
    case 'clear-device':
      return pop('Clear this device?', `<p>This removes your local history, reminders, plans and all access to your squads on this browser. Shared records remain until you leave each squad. This cannot be undone.</p>
        <button class="primary" data-do="clear-confirm">Clear local data</button><button class="subtle" data-do="close">Cancel</button>`)
    case 'clear-confirm':
      localStorage.removeItem(storageKey)
      return location.reload()
    case 'leave':
      return pop('Leave this squad?', `<p>This removes your membership, moves, challenges and cheers from ${esc(room().name)}. The squad keeps its steps. Your private history stays on this device. Rejoining creates a new membership.</p>
        <button class="primary" data-do="leave-confirm">Leave squad</button><button class="subtle" data-do="close">Cancel</button>`)
    case 'leave-confirm': {
      const current = session()
      await api('leave', {}, current)
      delete state.sessions[current.code]
      delete state.seen[current.code]
      activate('')
      return notify('You left the squad.')
    }
    case 'invite': return invite()
    case 'create': return setup()
    case 'join': return setup(true)
    case 'switch': return sample() && !Object.keys(state.sessions).length ? setup(true) : switcher()
    case 'switch-to': return activate(code)
    case 'sync': return setTimeout(() => synchronize(true))
    case 'copy':
      try {
        await navigator.clipboard.writeText(inviteUrl())
        notify('Invite link copied')
      } catch {
        sheet.querySelector('input').select()
        notify('Link selected. Copy it to share.')
      }
      return
    case 'share': return navigator.share({ title: 'Rally', text: 'Climb with me on Rally!', url: inviteUrl() })
    case 'cheer': return react(id)
    case 'time':
      selectedTime = value
      if (opened === 'swap') return swap()
      if (opened === 'preview' || opened === 'manual') return preview(opened === 'manual')
      return render()
    case 'quick': return pop('Log a finished move', choices(), 'quick')
    case 'choose':
      selectedMove = value
      if (opened !== 'swap') return preview(opened === 'quick')
      state.pick = { day: day(), move: value, minutes: selectedTime, reason: 'You picked this move.' }
      save()
      return go()
    case 'swap':
      selectedTime = today().minutes
      return swap()
    case 'preview':
      selectedTime = today().minutes
      selectedMove = today().move
      return preview()
    case 'start': return start(today().move, today().minutes)
    case 'custom': return start(selectedMove, selectedTime)
    case 'manual': return start(selectedMove, selectedTime, true)
    case 'pause': return pause()
    case 'cancel': return endEarly()
    case 'discard':
      state.workout = null
      save()
      return go()
    case 'shorter':
      state.workout.minutes = value
      state.workout.left = 0
      save()
      go()
      return finish()
    case 'finish': return finish()
  }
}

async function run(task) {
  if (busy) return
  busy = true
  const spinner = setTimeout(() => document.body.classList.add('busy'), 300)
  try { await task() }
  catch (e) { if (e.name !== 'AbortError') notify(e.message) }
  finally {
    clearTimeout(spinner)
    document.body.classList.remove('busy')
    busy = false
  }
}

document.addEventListener('click', e => {
  const button = e.target.closest('button[data-do]')
  if (button) run(() => act(button.dataset))
  else if (e.target === sheet && !busy) dismiss()
})
sheet.addEventListener('cancel', e => {
  if (busy) e.preventDefault()
  else leaveSheet()
})
sheet.addEventListener('close', () => {
  if (!sheet.open) sheet.replaceChildren()
})
sheet.addEventListener('input', e => {
  if (e.target.name === 'context') {
    checkIn.swap = 0
    refreshCoach()
  }
})
screen.addEventListener('submit', e => {
  e.preventDefault()
  if (!e.target.matches('.home-chat')) return
  run(() => {
    const input = e.target.elements.question
    const message = input.value.trim()
    input.value = ''
    openHomeChat(message)
  })
})
sheet.addEventListener('submit', e => {
  e.preventDefault()
  run(() => submit(e.target))
})

function readInvite() {
  const code = location.hash.match(invitePattern)?.[1].toUpperCase()
  if (!code) return
  if (tourPage >= 0) showTour(-1)
  if (state.workout) return notify('Finish your move, then open the invite again.')
  history.replaceState(null, '', location.pathname)
  if (state.sessions[code]) activate(code)
  else setup(true, code)
}

render()
save()
readInvite()
synchronize()
setInterval(tick, 250)
setInterval(synchronize, 5000)
window.addEventListener('hashchange', readInvite)
document.addEventListener('keydown', e => {
  if (tourPage >= 0 && e.key === 'Escape') showTour(-1)
})
function interacted() {
  lastInteraction = Date.now()
}
document.addEventListener('click', interacted)
document.addEventListener('keydown', interacted)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    interacted()
    synchronize()
  }
})
