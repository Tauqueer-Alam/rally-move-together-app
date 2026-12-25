// Build a single-file copy for offline judging. Live squads require server.mjs.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const read = name => readFileSync('public/' + name, 'utf8')
const types = { woff2: 'font/woff2', svg: 'image/svg+xml', webp: 'image/webp' }
const code = ['core.js','icons.js','planner.js','coach.js','insights.js','chat.js','story.js','app.js'].map(file =>
  read(file).replace(/^import .+$/gm, '').replace(/^export /gm, '')
).join('\n')
const html = read('index.html')
  .replace('<html lang="en">','<html lang="en" data-portable>')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + read('style.css') + '</style>')
  .replace('<script type="module" src="app.js"></script>', () => '<script type="module">' + code + '</script>')
  .replace(/assets\/[a-z]+\.(woff2|webp|svg)/g, (file,ext) =>
    'data:' + types[ext] + ';base64,' + readFileSync('public/' + file).toString('base64'))
  .replace('</head>', () => '<!-- ' + read('assets/OFL.txt') + ' -->\n</head>')
mkdirSync('submission', { recursive: true })
writeFileSync('submission/Rally-Offline.html', html)
