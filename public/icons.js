// Original 24 px line icons, inheriting foreground color and selected state.
const paths = {
  send: '<path d="m21 3-6.8 18-3.7-7.5L3 9.8 21 3Zm0 0L10.5 13.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m-7 3h2"/>',
  expand: '<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',
  chat: '<path d="M8 20 3 22l1.3-5A9.1 9.1 0 0 1 3 12C3 6.5 7 3 12 3s9 3.5 9 9-4 9-9 9a10 10 0 0 1-4-1Z"/><path fill="currentColor" stroke-width="1.1" d="M12 6q.7 5 5.5 6-4.8.9-5.5 6-.7-5.1-5.5-6Q11.3 11 12 6Z"/>',
  coach: '<path d="M12 4v3m-2-4h4M2 12v4m20-4v4"/><rect x="5" y="7" width="14" height="13" rx="4"/><path d="M9 12v1m6-1v1m-5 3q2 1.6 4 0"/>',
  letter: '<rect x="2" y="4" width="20" height="16" rx="4"/><path d="m3 7 7 5q2 1.6 4 0l7-5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-7h-5v7H4a1 1 0 0 1-1-1Z"/>',
  moves: '<path d="m5 8 11 11m-8-14 11 11M3 10l7-7M14 21l7-7M2 7l5-5m10 20 5-5M10 6l1 1M6 10l1 1m10 2 1 1m-5 3 1 1" transform="rotate(90 12 12)"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-2q0-5 7-5t7 5v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 5v1"/>',
  bars: '<rect x="3" y="13" width="4" height="8" rx="1.5"/><rect x="10" y="8" width="4" height="13" rx="1.5"/><rect x="17" y="3" width="4" height="18" rx="1.5"/>',
  bell: '<path d="M5 10a7 7 0 0 1 14 0c0 4 2 4.5 2 6.5q0 1.5-2 1.5H5q-2 0-2-1.5C3 14.5 5 14 5 10ZM10 21q2 2 4 0"/>',
  flag: '<path d="M5 22V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/>',
  mountain: '<path d="M2 20 10 4l4 8 2-4 6 12zM7 11l3 2 3-2"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  swap: '<path d="M3 7h3q3 0 6 5t6 5h3M17 13l4 4-4 4M3 17h3q2 0 3-2m6-6q1-2 3-2h3m-4-4 4 4-4 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  bolt: '<path fill="currentColor" d="M14 2 4 14h7l-1 8 10-12h-7Z"/>',
  play: '<path fill="currentColor" d="M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1Z"/>',
  pause: '<path stroke-width="5" d="M8 5v14m8-14v14"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
  sparkle: '<path d="M10 4Q11 12 19 13 11 14 10 22 9 14 1 13 9 12 10 4Zm9-2v6m-3-3h6"/>',
  medal: '<circle cx="12" cy="9" r="7"/><path d="m7 14-2 8 7-3 7 3-2-8m-8-5 2 2 4-4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  level: '<path stroke-width="3" d="M5 19v-4m7 4V9m7 10V4"/>'
}

export function icon(name, size = 20) {
  return `<svg aria-hidden="true" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}

// Shared identity for the greeting, conversation and typing indicator.
export function assistantFace() {
  return `<svg class="assistant-face" viewBox="0 0 64 64" aria-hidden="true">
    <path stroke="#caf467" stroke-width="3.5" d="M32 18V8"/>
    <circle cx="32" cy="7" r="4.4" fill="#b7ff00"/><circle cx="31" cy="5.6" r="1.5" fill="white"/>
    <rect x="1" y="27" width="62" height="16" rx="6" fill="#a1d221"/>
    <path fill="#b7ff00" d="M14 60q0-13 18-13t18 13q-17 7-36 0"/>
    <path fill="#203514" d="m27 60 4-7h2l-4 7zm4 0 4-7 2 7h-2l-.5-3-1.5 3z"/>
    <rect x="6" y="14" width="52" height="38" rx="17" fill="#a8c5a5"/>
    <rect x="6" y="12" width="52" height="37" rx="17" fill="#f2f8e9"/>
    <rect x="11" y="18" width="42" height="27" rx="12" fill="#0a1710"/>
    <path fill="#273c31" d="M13 32q0-12 11-12h16q-19 3-27 12"/>
    <g class="bot-eyes" fill="#bdff33">
      <rect x="20" y="25" width="5" height="8" rx="2.5"/><rect x="39" y="25" width="5" height="8" rx="2.5"/>
    </g>
    <path d="M28 35q4 5 8 0" fill="none" stroke="#bdff33" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`
}

// A summit pin with a cut-out ridge and a moving reflection.
export function summitBadge() {
  return `<svg class="summit-pin" viewBox="0 0 190 190" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="pin-metal" x1="0" y1="0" x2=".6" y2="1">
        <stop stop-color="#fffbd4"/><stop offset=".34" stop-color="#ffe586"/>
        <stop offset=".55" stop-color="#e99c27"/><stop offset=".81" stop-color="#fff496"/><stop offset="1" stop-color="#ea9221"/>
      </linearGradient>
      <clipPath id="pin-cut"><circle cx="95" cy="80" r="61"/></clipPath>
    </defs>
    <path d="M59 101 30 174 59 165 72 187 98 113M131 101 160 174 131 165 118 187 92 113" fill="#abf000" stroke="#193c10" stroke-width="3"/>
    <path d="m73 109-20 52m64-52 20 52" stroke="#547809" stroke-width="7"/>
    <circle cx="95" cy="84" r="65" fill="#ad5c12" stroke="#492f0e" stroke-width="2"/>
    <circle cx="95" cy="80" r="64" fill="url(#pin-metal)" stroke="#fff7b1" stroke-width="2"/>
    <circle cx="95" cy="80" r="53" fill="#102919" stroke="#8a5318" stroke-width="3"/>
    <circle cx="95" cy="80" r="48" stroke="#ffe88b" stroke-dasharray="1 6" stroke-width="2" stroke-linecap="round"/>
    <path d="m57 100 27-49 12 22 13-16 25 43H57Z" fill="url(#pin-metal)"/>
    <path d="m84 51 4 31 6-5-7 23H70l12-25-7-3Z" fill="#fffdcc"/>
    <path d="M84 51V40l16 3-16 4" stroke="#ffed89" stroke-width="2.6" fill="#ffee91"/>
    <path d="m95 105 2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1Z" fill="#ffe584"/>
    <g clip-path="url(#pin-cut)"><path class="pin-glint" d="M80 0h28L55 150H27Z" fill="white" opacity=".36"/></g>
    <path d="M21 27q0 14 13 14-13 0-13 14 0-14-13-14 13 0 13-14M158 3q0 16 16 16-16 0-16 16 0-16-16-16 16 0 16-16M173 73q0 9 10 9-10 0-10 9 0-9-10-9 10 0 10-9" fill="#fff6b4"/>
  </svg>`
}
