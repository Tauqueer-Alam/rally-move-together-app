import { moves, goal, climb } from './core.js'

// The exported image contains only the activity, time, date and climb progress.
// Never draw names, codes, membership tokens, messages or the original prompt.
export function storyFacts(event) {
  const before = climb(event.total - event.steps)
  const after = climb(event.total)
  const reached = before.index !== after.index
  return {
    solo: event.solo === true,
    mountain: before.name,
    position: reached ? goal : after.current,
    caption: reached ? 'SUMMIT REACHED' : event.steps === 2 ? 'RELAY BONUS' : 'TRAIL UPDATE',
    steps: '+' + event.steps + (event.steps > 1 ? ' steps' : ' step'),
    move: moves[event.move].name,
    minutes: event.minutes + ' MIN',
    day: new Date(event.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase(),
    demo: event.demo === true
  }
}

async function storyImage(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

export async function makeStory(event) {
  const [alpine, objects] = await Promise.all([
    storyImage('assets/alpine.webp'), storyImage('assets/moves.webp'),
    document.fonts.load('800 48px Manrope')
  ])
  const f = storyFacts(event)
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  canvas.setAttribute('aria-label', `${f.mountain} · ${f.move} · ${f.minutes} · ${f.steps}`)
  canvas.setAttribute('role','img')
  const ctx = canvas.getContext('2d')
  const lime = '#B7FF00'
  const paper = '#F4F7F2'
  const ink = '#050706'
  const muted = '#BDC9BE'

  function type(value, x, y, size, color = paper, align = 'left', maxWidth = 920) {
    ctx.font = `800 ${size}px Manrope, sans-serif`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(value, x, y, maxWidth)
  }
  function rect(x,y,w,h,r,fill) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(x,y,w,h,r)
    ctx.fill()
  }
  rect(0,0,1080,1920,0,ink)
  ctx.drawImage(alpine,0,245,1080,720)
  const fade = ctx.createLinearGradient(0,0,0,965)
  fade.addColorStop(0,'#101A10')
  fade.addColorStop(.27,'#0B1710')
  fade.addColorStop(.51,'#05110900')
  fade.addColorStop(.77,'#05110900')
  fade.addColorStop(1,ink)
  rect(0,0,1080,965,0,fade)

  ctx.save()
  ctx.translate(76,99)
  ctx.scale(2.2,2.2)
  ctx.fillStyle = lime
  ctx.fill(new Path2D('M0 32 17 4h8L8 32zM13 32 30 4h6l8 28h-9l-4.6-16L21 32zM25 32l4.4-7.4L31.5 32z'))
  ctx.restore()
  type('Rally',190,169,78)
  type(f.day,1004,159,41,muted,'right')
  type(f.solo ? 'M Y   C L I M B' : 'S Q U A D   C L I M B',76,306,31,lime)
  type(f.mountain,70,417,107,paper,'left',710)

  // A ten-step strip is intentionally independent of the squad invitation.
  type(f.demo ? 'Your climb' : 'Together',76,922,40)
  type(f.position + ' / 10',1004,922,46,lime,'right')
  for (let i = 0; i < goal; i++) rect(76 + i * 94,968,81,19,9,i < f.position ? lime : '#314134')

  rect(74,1086,932,466,54,'#152018')
  type(f.caption,126,1186,33,lime)
  type(f.steps,116,1342,137,paper,'left',560)
  type(f.move,126,1454,56,paper,'left',550)
  type(f.minutes,126,1512,35,muted)
  const s = objects.width / 2
  ctx.drawImage(objects, event.move % 2 * s, Math.floor(event.move / 2) * s, s, s, 685,1173,282,282)
  type('Every rep moves',76,1690,75)
  type('us forward.',76,1783,75,lime)
  return canvas
}
