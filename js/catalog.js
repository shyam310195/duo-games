// Menu details for each game: which shelf it sits on, its tile colour, a small
// drawing of the board or cards, and a short "How to play". Kept apart from the
// game modules so the rules code stays about rules.
//
//   cat:   'board' | 'cards' | 'words'     quick: true for games that take a few minutes
//   tint:  two colours for the tile background
//   art:   SVG markup (viewBox 0 0 120 80) drawn on the tile and setup page
//   rules: short sentences, shown under "How to play"

const P0 = '#ff6f61';
const P1 = '#2ec4b6';
const INK = '#1b1830';
const CREAM = '#fff8ec';

const svg = (body) => `<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
const disc = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;

// A playing card. suit: '♠♥♦♣'; tilt in degrees.
function card(x, y, rank, suit, tilt = 0, w = 30, h = 42) {
  const red = suit === '♥' || suit === '♦';
  return `<g transform="rotate(${tilt} ${x + w / 2} ${y + h})">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#fff" stroke="rgba(0,0,0,.18)"/>
    <text x="${x + 4}" y="${y + 12}" font-size="11" font-weight="800" fill="${red ? '#d23b3b' : INK}" font-family="system-ui">${rank}</text>
    <text x="${x + w / 2}" y="${y + h / 2 + 8}" font-size="18" text-anchor="middle" fill="${red ? '#d23b3b' : INK}">${suit}</text>
  </g>`;
}
const cardBack = (x, y, tilt = 0, w = 30, h = 42) => `<g transform="rotate(${tilt} ${x + w / 2} ${y + h})">
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#3b2f8f" stroke="#fff" stroke-width="2"/>
  <circle cx="${x + w / 2}" cy="${y + h / 2}" r="4" fill="#ffd36b"/></g>`;
const fan = (cards) => cards.map(([r, s], i) => card(26 + i * 16, 22 + Math.abs(i - (cards.length - 1) / 2) * 3, r, s, (i - (cards.length - 1) / 2) * 9)).join('');

// Spectra cards in the app's four colours.
const spCard = (x, y, fill, label, tilt) => `<g transform="rotate(${tilt} ${x + 15} ${y + 42})">
  <rect x="${x}" y="${y}" width="30" height="42" rx="5" fill="${fill}" stroke="#fff" stroke-width="2"/>
  <ellipse cx="${x + 15}" cy="${y + 21}" rx="10" ry="14" fill="rgba(255,255,255,.25)"/>
  <text x="${x + 15}" y="${y + 27}" font-size="15" font-weight="900" text-anchor="middle" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width=".6" font-family="system-ui">${label}</text></g>`;

const ART = {
  sugartrail: svg(`${[['#e8443f', 14, 62], ['#f6c327', 30, 62], ['#2f80e8', 46, 62], ['#f58a2a', 62, 62], ['#35a853', 78, 60], ['#8d55d8', 88, 48], ['#e8443f', 78, 36], ['#f6c327', 62, 34], ['#2f80e8', 46, 34], ['#f58a2a', 32, 26], ['#35a853', 36, 13], ['#8d55d8', 52, 10]].map(([f, x, y]) => `<rect x="${x - 7.5}" y="${y - 7.5}" width="15" height="15" rx="4" fill="${f}" stroke="#fff" stroke-width="2"/>`).join('')}
    <path d="M92 34V16" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>${disc(92, 14, 11, '#ff7fa8', 'stroke="#fff" stroke-width="2.5"')}<path d="M92 14m0-6a6 6 0 1 1-6 6a3.5 3.5 0 1 1 6 2" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
    ${disc(46, 50, 4.5, P0, 'stroke="#fff" stroke-width="1.5"')}<path d="M40 63c0-6 3-8 6-8s6 2 6 8z" fill="${P0}" stroke="#fff" stroke-width="1.5"/>`),
  yacht: svg(`${[[22, 30, 5, -12], [46, 22, 5, 6], [70, 34, 5, -4], [92, 24, 2, 14]].map(([x, y, f, t]) => `<g transform="rotate(${t} ${x + 11} ${y + 11})"><rect x="${x}" y="${y}" width="22" height="22" rx="5" fill="#fff" stroke="rgba(0,0,0,.15)"/>${({ 5: [[5, 5], [17, 5], [11, 11], [5, 17], [17, 17]], 2: [[6, 6], [16, 16]] })[f].map(([a, b]) => `<circle cx="${x + a}" cy="${y + b}" r="2.4" fill="${INK}"/>`).join('')}</g>`).join('')}
    <rect x="30" y="58" width="60" height="14" rx="4" fill="${CREAM}" opacity=".9"/><text x="60" y="69" font-size="9" font-weight="800" text-anchor="middle" fill="${INK}" font-family="system-ui">YACHT · 50</text>`),
  backgammon: svg(`<rect x="12" y="8" width="96" height="64" rx="6" fill="#e9d4a8" stroke="#6b3f1f" stroke-width="4"/><rect x="57" y="8" width="6" height="64" fill="#6b3f1f"/>
    ${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const x = 16 + k * 10.5 + (k > 3 ? 7 : 0); return `<path d="M${x} 10l4.5 26l4.5-26z" fill="${k % 2 ? '#2d4b6e' : '#a6472e'}"/><path d="M${x} 70l4.5-26l4.5 26z" fill="${k % 2 ? '#a6472e' : '#2d4b6e'}"/>`; }).join('')}
    ${[[20.5, 14], [20.5, 22], [94, 66], [94, 58], [83.5, 66]].map(([x, y]) => disc(x, y, 4.2, P0)).join('')}${[[31, 14], [73, 66], [73, 58]].map(([x, y]) => disc(x, y, 4.2, P1)).join('')}
    <rect x="44" y="34" width="12" height="12" rx="3" fill="#fff"/><rect x="64" y="36" width="12" height="12" rx="3" fill="#fff"/>${disc(50, 40, 1.6, INK)}${disc(67, 39, 1.4, INK)}${disc(73, 45, 1.4, INK)}`),
  dominoes: svg(`${[[18, 34, 6, 3, -4], [48, 34, 3, 3, 0], [78, 34, 3, 5, 4]].map(([x, y, a, b, t]) => `<g transform="rotate(${t} ${x + 13} ${y + 7})"><rect x="${x}" y="${y}" width="28" height="15" rx="3" fill="${CREAM}" stroke="rgba(0,0,0,.15)"/><line x1="${x + 14}" y1="${y + 2}" x2="${x + 14}" y2="${y + 13}" stroke="rgba(0,0,0,.3)"/>${[[a, x], [b, x + 14]].map(([n, ox]) => ({ 3: [[3, 3], [7, 7.5], [11, 12]], 5: [[3, 3], [11, 3], [7, 7.5], [3, 12], [11, 12]], 6: [[3, 3], [11, 3], [3, 7.5], [11, 7.5], [3, 12], [11, 12]] })[n].map(([px, py]) => `<circle cx="${ox + px}" cy="${y + py}" r="1.3" fill="${INK}"/>`).join('')).join('')}</g>`).join('')}
    <g transform="rotate(-70 50 22)"><rect x="40" y="10" width="15" height="28" rx="3" fill="#3b2f8f" stroke="#fff"/></g>`),
  go: svg(`<rect x="22" y="6" width="76" height="68" rx="5" fill="#e2b265"/>
    <g stroke="rgba(70,40,10,.6)" stroke-width="1">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<line x1="28" y1="${12 + i * 9.33}" x2="92" y2="${12 + i * 9.33}"/><line x1="${28 + i * 10.67}" y1="12" x2="${28 + i * 10.67}" y2="68"/>`).join('')}</g>
    ${[[2, 2], [3, 2], [2, 3], [4, 4], [1, 4]].map(([c, r]) => disc(28 + c * 10.67, 12 + r * 9.33, 4.4, '#111')).join('')}
    ${[[3, 3], [4, 3], [3, 4], [5, 2], [4, 5]].map(([c, r]) => disc(28 + c * 10.67, 12 + r * 9.33, 4.4, '#f6f3ec', 'stroke="rgba(0,0,0,.25)"')).join('')}`),
  morris: svg(`<g fill="none" stroke="${CREAM}" stroke-width="2" opacity=".85"><rect x="26" y="6" width="68" height="68"/><rect x="38" y="18" width="44" height="44"/><rect x="50" y="30" width="20" height="20"/><path d="M60 6v24M60 50v24M26 40h24M70 40h24"/></g>
    ${[[26, 6], [60, 6], [38, 62], [82, 40]].map(([x, y]) => disc(x, y, 5.5, P0, 'stroke="#fff" stroke-width="1.5"')).join('')}${[[94, 74], [50, 30], [70, 50], [26, 40]].map(([x, y]) => disc(x, y, 5.5, '#1fa3c9', 'stroke="#fff" stroke-width="1.5"')).join('')}`),
  hex: svg(`${Array.from({ length: 5 }, (_, r) => Array.from({ length: 5 }, (_, c) => {
      const x = 26 + c * 13 + r * 6.5, y = 12 + r * 11.5;
      const own = { '1,1': 0, '2,1': 0, '2,2': 0, '3,2': 0, '1,3': 1, '2,3': 1, '0,2': 1, '4,1': 1 }[`${c},${r}`];
      const fill = own === 0 ? P0 : own === 1 ? '#1fa3c9' : 'rgba(255,255,255,.2)';
      return `<path d="M${x} ${y - 7}l6 3.5v7l-6 3.5l-6-3.5v-7z" fill="${fill}"/>`;
    }).join('')).join('')}
    <path d="M20 4h66" stroke="${P0}" stroke-width="3"/><path d="M46 74h66" stroke="${P0}" stroke-width="3"/>`),
  tictactoe: svg(`
    <g stroke="rgba(255,255,255,.55)" stroke-width="3" stroke-linecap="round">
      <line x1="50" y1="10" x2="50" y2="70"/><line x1="70" y1="10" x2="70" y2="70"/>
      <line x1="30" y1="30" x2="90" y2="30"/><line x1="30" y1="50" x2="90" y2="50"/></g>
    <g stroke="${P0}" stroke-width="5" stroke-linecap="round"><path d="M34 14l12 12M46 14l-12 12M54 34l12 12M66 34l-12 12M74 54l12 12M86 54l-12 12"/></g>
    <g fill="none" stroke="#fff" stroke-width="5"><circle cx="80" cy="20" r="6"/><circle cx="40" cy="60" r="6"/></g>
    <line x1="34" y1="14" x2="86" y2="66" stroke="#ffd36b" stroke-width="3" stroke-linecap="round" opacity=".9"/>`),
  ultimate: svg(`
    ${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${33 + c * 19}" y="${12 + r * 19}" width="16" height="16" rx="3" fill="rgba(255,255,255,${(r + c) % 2 ? .18 : .3})"/>`).join('')).join('')}
    <path d="M37 16l8 8M45 16l-8 8M75 54l8 8M83 54l-8 8" stroke="${P0}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="60" cy="40" r="5" fill="none" stroke="#fff" stroke-width="3"/>
    <rect x="52" y="31" width="16" height="16" rx="3" fill="none" stroke="#ffd36b" stroke-width="2"/>`),
  gomoku: svg(`
    <rect x="20" y="6" width="80" height="68" rx="6" fill="#e8b866"/>
    <g stroke="rgba(90,55,10,.45)" stroke-width="1">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<line x1="26" y1="${12 + i * 9.4}" x2="94" y2="${12 + i * 9.4}"/><line x1="${28 + i * 10.6}" y1="10" x2="${28 + i * 10.6}" y2="70"/>`).join('')}</g>
    ${[0, 1, 2, 3, 4].map((i) => disc(38.6 + i * 10.6, 21.4 + i * 9.4, 4.4, INK)).join('')}
    ${[[49.2, 49.6], [70.4, 21.4], [81, 40.2], [38.6, 59]].map(([x, y]) => disc(x, y, 4.4, '#fff', 'stroke="rgba(0,0,0,.25)"')).join('')}`),
  connect4: svg(`
    <rect x="22" y="8" width="76" height="64" rx="8" fill="#2f5fd0"/>
    ${[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4, 5].map((c) => {
      const pat = ['......', '...0..', '..01..', '.010..', '0101.1'][r][c];
      return disc(31 + c * 11.6, 17 + r * 11.6, 4.4, pat === '0' ? P0 : pat === '1' ? '#ffd23f' : 'rgba(0,0,0,.35)');
    }).join('')).join('')}`),
  reversi: svg(`
    <rect x="24" y="6" width="72" height="68" rx="6" fill="#1f7a5a"/>
    <g stroke="rgba(0,0,0,.25)">${[1, 2, 3, 4, 5].map((i) => `<line x1="${24 + i * 12}" y1="6" x2="${24 + i * 12}" y2="74"/><line x1="24" y1="${6 + i * 11.33}" x2="96" y2="${6 + i * 11.33}"/>`).join('')}</g>
    ${[[2, 2, 1], [3, 2, 0], [2, 3, 0], [3, 3, 1], [4, 3, 0], [3, 4, 1], [1, 2, 0], [4, 2, 1]].map(([c, r, w]) => disc(30 + c * 12, 11.7 + r * 11.33, 4.6, w ? '#fff' : INK)).join('')}`),
  dots: svg(`
    <rect x="36" y="14" width="16" height="16" fill="${P0}" opacity=".75"/><rect x="52" y="30" width="16" height="16" fill="${P1}" opacity=".85"/>
    <g stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M36 14h16v16h-16zM52 30h16v16h-16zM68 14v16M68 46h16M36 46v16"/></g>
    ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => disc(36 + c * 16, 14 + r * 16, 2.6, '#fff')).join('')).join('')}`),
  mancala: svg(`
    <rect x="10" y="16" width="100" height="48" rx="24" fill="#8a5a2b"/>
    <rect x="15" y="22" width="14" height="36" rx="7" fill="#5e3b18"/><rect x="91" y="22" width="14" height="36" rx="7" fill="#5e3b18"/>
    ${[0, 1, 2, 3].map((c) => [0, 1].map((r) => disc(42 + c * 12.5, 31 + r * 18, 5, '#5e3b18')).join('')).join('')}
    ${[[42, 31], [44, 29], [54.5, 49], [67, 31], [69, 33], [79.5, 49], [98, 36], [97, 42], [99, 47], [18, 40]].map(([x, y], i) => disc(x, y, 1.9, ['#ffd36b', '#7fd3ff', '#ff8f80', '#b9f28c'][i % 4])).join('')}`),
  battleship: svg(`
    <rect x="18" y="6" width="84" height="68" rx="6" fill="#0f4d7a"/>
    <g stroke="rgba(255,255,255,.15)">${[1, 2, 3, 4, 5, 6].map((i) => `<line x1="${18 + i * 12}" y1="6" x2="${18 + i * 12}" y2="74"/><line x1="18" y1="${6 + i * 9.7}" x2="102" y2="${6 + i * 9.7}"/>`).join('')}</g>
    <rect x="32" y="18" width="34" height="8" rx="4" fill="#9fb3c8"/><rect x="74" y="35" width="8" height="26" rx="4" fill="#9fb3c8"/>
    ${disc(37, 22, 3.4, P0)}${disc(49, 22, 3.4, P0)}${disc(78, 50, 3.4, P0)}
    ${[[30, 55], [56, 45], [90, 16]].map(([x, y]) => disc(x, y, 2.6, '#fff', 'opacity=".8"')).join('')}`),
  holdem: svg(`${card(30, 18, 'A', '♠', -8)}${card(52, 18, 'A', '♥', 8)}
    ${[0, 1, 2, 3].map((i) => `<ellipse cx="92" cy="${62 - i * 4}" rx="11" ry="4" fill="${i % 2 ? '#fff' : '#e53935'}" stroke="rgba(0,0,0,.25)"/>`).join('')}
    ${[0, 1, 2].map((i) => `<ellipse cx="20" cy="${64 - i * 4}" rx="9" ry="3.4" fill="${i % 2 ? '#fff' : '#1e6fe0'}" stroke="rgba(0,0,0,.25)"/>`).join('')}`),
  blackjack: svg(`${card(28, 20, 'A', '♣', -10)}${card(52, 20, 'K', '♦', 8)}
    <circle cx="96" cy="26" r="13" fill="#ffd36b"/><text x="96" y="31" font-size="13" font-weight="900" text-anchor="middle" fill="${INK}" font-family="system-ui">21</text>`),
  wordduel: svg(`${[['C', 0], ['R', 1], ['A', 2], ['N', 0], ['E', 1]].map(([l, k], i) => `<rect x="${12 + i * 20}" y="16" width="17" height="17" rx="3" fill="${['#6aaa64', '#c9b458', 'rgba(255,255,255,.25)'][k]}"/><text x="${20.5 + i * 20}" y="29" font-size="11" font-weight="900" text-anchor="middle" fill="#fff" font-family="system-ui">${l}</text>`).join('')}
    ${[0, 1, 2, 3, 4].map((i) => `<rect x="${12 + i * 20}" y="40" width="17" height="17" rx="3" fill="#6aaa64"/>`).join('')}
    ${['S', 'L', 'A', 'T', 'E'].map((l, i) => `<text x="${20.5 + i * 20}" y="53" font-size="11" font-weight="900" text-anchor="middle" fill="#fff" font-family="system-ui">${l}</text>`).join('')}`),
  hangman: svg(`<path d="M22 70h36M32 70V10h30v8" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    <circle cx="62" cy="24" r="6" fill="none" stroke="#fff" stroke-width="3"/><path d="M62 30v16M62 36l-7 5M62 36l7 5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    ${['W', '', 'R', 'D'].map((l, i) => `<text x="${82 + i * 9}" y="62" font-size="11" font-weight="900" text-anchor="middle" fill="#ffd36b" font-family="system-ui">${l}</text><path d="M${78 + i * 9} 66h7" stroke="#fff" stroke-width="2"/>`).join('')}`),
  gofish: svg(`${card(20, 22, '7', '♥', -10)}${card(40, 22, '7', '♠', 4)}
    <path d="M80 40c8-10 22-10 28 0c-6 10-20 10-28 0zM80 40l-8-7v14z" fill="#ffd36b"/><circle cx="100" cy="38" r="2" fill="${INK}"/>`),
  cheat: svg(`${cardBack(24, 26, -12)}${cardBack(42, 22, 0)}${cardBack(60, 26, 12)}
    <rect x="66" y="6" width="46" height="20" rx="10" fill="#fff"/><path d="M74 24l-4 8 10-6z" fill="#fff"/>
    <text x="89" y="20" font-size="10" font-weight="900" text-anchor="middle" fill="#d23b3b" font-family="system-ui">CHEAT!</text>`),
  spectra: svg(`${spCard(22, 22, '#e53935', '7', -16)}${spCard(40, 16, '#f7c51e', '+2', -5)}${spCard(58, 16, '#2e9e44', '⊘', 6)}${spCard(74, 22, '#1e6fe0', '3', 16)}`),
  spades: svg(fan([['A', '♠'], ['K', '♠'], ['Q', '♠'], ['J', '♠']])),
  hearts: svg(`${card(30, 22, 'Q', '♠', -12)}${card(56, 18, 'A', '♥', 8)}<text x="94" y="30" font-size="20" fill="#ff8f9e">♥</text><text x="18" y="70" font-size="14" fill="#ff8f9e">♥</text>`),
  rummy: svg(`${card(14, 20, '7', '♣', 0, 26, 38)}${card(32, 20, '7', '♦', 0, 26, 38)}${card(50, 20, '7', '♠', 0, 26, 38)}
    <rect x="12" y="16" width="66" height="46" rx="7" fill="none" stroke="#ffd36b" stroke-width="2" stroke-dasharray="4 3"/>${cardBack(84, 22, 8, 26, 38)}`),
  gin: svg(fan([['4', '♥'], ['5', '♥'], ['6', '♥'], ['9', '♣'], ['9', '♠']])),
  crazy8: svg(`${card(30, 20, '8', '♣', -10)}${card(60, 20, '8', '♥', 10)}<text x="60" y="16" font-size="12" font-weight="900" fill="#ffd36b" text-anchor="middle" font-family="system-ui">WILD</text>`),
  cribbage: svg(`
    <rect x="10" y="44" width="100" height="24" rx="12" fill="#a8743f"/>
    ${[0, 1].map((r) => Array.from({ length: 14 }, (_, i) => disc(19 + i * 6.3, 51 + r * 10, 1.4, '#5e3b18')).join('')).join('')}
    ${disc(44.2, 51, 2.6, P0)}${disc(69.4, 61, 2.6, P1)}
    ${card(34, 4, '5', '♦', -8, 24, 34)}${card(60, 4, 'J', '♣', 8, 24, 34)}`),
  war: svg(`${card(18, 22, 'K', '♠', -10)}${card(72, 22, '9', '♥', 10)}<text x="60" y="50" font-size="16" text-anchor="middle" fill="#ffd36b" font-weight="900" font-family="system-ui">VS</text>`),
  speed: svg(`${card(22, 22, '6', '♦', -6)}${card(68, 22, '7', '♣', 6)}<path d="M58 18l-6 14h7l-5 14 13-18h-7l5-10z" fill="#ffd36b"/>`),
};

const TINT = {
  sugartrail: ['#ff8fb8', '#b8437f'],
  yacht: ['#e8564a', '#a82d26'], backgammon: ['#8c5a2e', '#53321a'], dominoes: ['#34495e', '#1b2836'],
  go: ['#b8894a', '#7a5524'], morris: ['#a0703e', '#64421f'], hex: ['#475fd1', '#26338a'],
  tictactoe: ['#7b5cff', '#4b33c7'], ultimate: ['#5f6bff', '#3440b8'], gomoku: ['#c98a3c', '#8d5a1e'],
  connect4: ['#3f7cf0', '#2448a6'], reversi: ['#2a9c74', '#13664a'], dots: ['#ff8a5c', '#d0533a'],
  mancala: ['#c27b43', '#7c4a22'], battleship: ['#1f78b4', '#0d3f66'], spectra: ['#ff6b8a', '#b3366a'],
  spades: ['#3a4266', '#1d2238'], hearts: ['#e84d6a', '#9e2440'], rummy: ['#2b8a6e', '#155744'],
  gin: ['#3c9d8f', '#1b5f56'], crazy8: ['#8e5bd6', '#5a2f9e'], cribbage: ['#b98149', '#6f4720'],
  war: ['#d94848', '#8e2323'], speed: ['#f0a020', '#b86a00'],
  holdem: ['#1d8a4e', '#0f5530'], blackjack: ['#26734d', '#12422b'], wordduel: ['#4f9a56', '#2c6332'],
  hangman: ['#5b6b8a', '#323d55'], gofish: ['#2a8fc9', '#165c87'], cheat: ['#9b3fb5', '#5f1f73'],
};

const CAT = {
  sugartrail: 'board',
  yacht: 'board', backgammon: 'board', dominoes: 'board', go: 'board', morris: 'board', hex: 'board',
  tictactoe: 'board', ultimate: 'board', gomoku: 'board', connect4: 'board', reversi: 'board', dots: 'board',
  mancala: 'board', battleship: 'board',
  spectra: 'cards', spades: 'cards', hearts: 'cards', rummy: 'cards', gin: 'cards', crazy8: 'cards',
  cribbage: 'cards', war: 'cards', speed: 'cards',
  holdem: 'cards', blackjack: 'cards', gofish: 'cards', cheat: 'cards',
  wordduel: 'words', hangman: 'words',
};
const QUICK = new Set(['sugartrail', 'hex', 'dominoes', 'tictactoe', 'connect4', 'dots', 'crazy8', 'war', 'speed', 'spectra', 'hangman', 'wordduel', 'gofish', 'blackjack']);

// Typical length of one game, shown on the setup page.
const TIME = {
  sugartrail: '5 min',
  yacht: '15 min', backgammon: '15 min', dominoes: '5 min', go: '15 min', morris: '10 min', hex: '5 min',
  tictactoe: '1 min', ultimate: '10 min', gomoku: '5 min', connect4: '3 min', reversi: '10 min', dots: '5 min',
  mancala: '8 min', battleship: '10 min', spectra: '5 min', spades: '25 min', hearts: '20 min', rummy: '10 min',
  gin: '20 min', crazy8: '5 min', cribbage: '25 min', war: '5 min', speed: '3 min',
  holdem: '20 min', blackjack: '5 min', wordduel: '5 min', hangman: '3 min', gofish: '8 min', cheat: '10 min',
};

const RULES = {
  sugartrail: [
    'Race along the candy path from the start mat to the sweet shop. First one there wins.',
    'A colour card takes you to the next square of that colour. Two blocks take you to the second one.',
    'A treat card takes you straight to that treat, even if it is behind you.',
    'Land exactly on the start of the caramel slide or the wafer bridge and you ride it ahead.',
    'Land on honey 🍯 and you miss your next turn.',
    'Classic is pure luck: tap the deck and go. In Pick a card you hold three cards and choose which to play.',
  ],
  holdem: [
    'Heads-up Texas Hold\'em with play chips. You each start with 200.',
    'Each hand you get 2 private cards. Five shared cards come out in stages: 3, then 1, then 1.',
    'Bet, call, check, raise or fold between stages. Blinds double every 8 hands.',
    'Best five-card hand wins the pot. Take all the chips to win.',
  ],
  blackjack: [
    'Both of you play against a computer dealer, with 100 chips each.',
    'Bet, then try to get closer to 21 than the dealer without going over.',
    'Hit for another card, stand to stop, or double your bet for one more card.',
    'After 8 hands, whoever has more chips wins.',
  ],
  wordduel: [
    'Each of you picks a secret five-letter word for the other to guess.',
    'Take turns guessing. Green means right letter, right spot; yellow means the letter is elsewhere.',
    'Fewest guesses wins. If the first player solves it, the second gets one last try to tie.',
  ],
  hangman: [
    'One player sets a word; the other guesses letters.',
    'Each wrong letter adds a piece to the drawing. Six wrong and you are out.',
    'You can try to solve the whole word at any time, but a wrong guess costs a life.',
    'Play together against the computer if you like: it sets the word.',
  ],
  gofish: [
    'Ask the other player for a rank you hold. If they have any, they hand them all over and you go again.',
    'If not, "Go fish!": draw a card. If it is the rank you asked for, go again.',
    'Four of a kind makes a book. Most books when the cards run out wins.',
  ],
  cheat: [
    'All the cards are dealt. Take turns playing 1 to 4 cards face down: aces, then 2s, up to kings and round again.',
    'You can lie about what you played. The next player believes you or calls "Cheat!".',
    'Caught lying? You take the pile. Called wrongly? The caller takes it.',
    'First with no cards wins. A very long game ends with the fewest cards winning.',
  ],
  yacht: [
    'On your turn, roll all five dice. Tap dice to keep them, then roll the rest again. You get three rolls in all.',
    'Then score the dice in one empty box on your card. If they don\'t fit anywhere well, take a zero somewhere.',
    'Ones to Sixes add up that number. Full house and Choice score the total. Four of a kind scores the four dice.',
    'A straight scores 30, and five of a kind (a Yacht) scores 50.',
    'After twelve turns each, the higher total wins.',
  ],
  backgammon: [
    'Each of you moves 15 checkers round the board to your home (points 1 to 6), then bears them off.',
    'Roll two dice and move one checker per die. A double lets you move four times.',
    'You can\'t land on a point with two or more of their checkers. Land on a lone one to hit it to the bar.',
    'A checker on the bar must come back in on their home side before you move anything else.',
    'Use both dice if you can. If only one can be used, it must be the larger. First to bear off all 15 wins.',
  ],
  dominoes: [
    'You each start with 7 tiles from a double-six set. The rest are the boneyard.',
    'Play a tile that matches the number on either open end of the line.',
    'Nothing fits? Draw from the boneyard until something does. If it\'s empty, pass.',
    'The first to play their last tile wins. If nobody can play, the lighter hand (fewest pips) wins.',
  ],
  go: [
    'Take turns placing a stone on any empty point. Black goes first.',
    'Stones joined along the lines form a group. A group with no empty points next to it is captured.',
    'You can\'t fill your own group\'s last liberty, or repeat an earlier position (ko).',
    'Pass when there\'s nothing useful left. Two passes in a row end the game.',
    'Score your stones plus the empty areas only you surround. White gets 6.5 extra. Capture dead stones before passing.',
  ],
  morris: [
    'Each of you has nine pieces. First, take turns placing them on empty points.',
    'Then take turns sliding a piece along a line to a free neighbouring point.',
    'Three in a row along a line is a mill. Each new mill lets you take one of their pieces (not one in a mill, unless they all are).',
    'With only three pieces left, you can jump to any free point.',
    'Leave them with two pieces, or with no move, to win.',
  ],
  hex: [
    'Take turns placing a stone on any empty hexagon.',
    'The first player links top to bottom, the other left to right. Matching coloured edges show your sides.',
    'Hex never ends in a draw: someone always gets through.',
    'Going first is a big advantage, so after the first stone the second player may swap and take it over.',
  ],
  tictactoe: [
    'Take turns putting your mark in an empty square.',
    'Three of your marks in a row, across, down or diagonal, wins.',
    'A full board with no line is a draw.',
  ],
  ultimate: [
    'Nine small tic-tac-toe boards make one big board.',
    'Where you play inside a small board sends your opponent to the matching small board.',
    'Win a small board with three in a row. Win three small boards in a row to win the game.',
    'If you are sent to a board that is already decided, you may play anywhere.',
  ],
  gomoku: [
    'Take turns placing a stone on any empty point of the 11×11 board.',
    'Five or more of your stones in a line, in any direction, wins.',
    'Block your opponent when they have four, or an open three.',
  ],
  connect4: [
    'Take turns dropping a disc into one of the seven columns. It falls to the lowest free spot.',
    'Four of your discs in a row, across, down or diagonal, wins.',
    'The middle column is the strongest place to start.',
  ],
  reversi: [
    'Place a disc so that it traps a straight line of your opponent\'s discs between it and one of yours.',
    'Every trapped disc flips to your colour.',
    'If you can\'t make a move, you pass. When neither of you can move, the most discs wins.',
    'Corners can never be flipped, so they are worth a lot.',
  ],
  dots: [
    'Take turns drawing a line between two neighbouring dots.',
    'Close the fourth side of a box to claim it, then draw again.',
    'When every box is taken, the most boxes wins.',
  ],
  mancala: [
    'Pick up all the seeds in one pit on your side and sow them one at a time, anticlockwise.',
    'Seeds go into your own store but skip your opponent\'s.',
    'If your last seed lands in your store, you go again.',
    'If your last seed lands in an empty pit on your side, you capture it and the seeds opposite.',
    'When one side runs out, the game ends. The fuller store wins.',
  ],
  battleship: [
    'Hide your five ships on your grid. Your opponent can\'t see them.',
    'Take turns firing at a square on your opponent\'s grid: it\'s a hit or a miss.',
    'A ship sinks when all of its squares are hit. Sink the whole fleet to win.',
  ],
  spectra: [
    'Everyone starts with 7 cards. Match the top card by colour or by symbol.',
    'Block makes your opponent miss a turn, and +2 makes them draw two.',
    'Prism cards are wild: pick the next colour. Prism +4 also makes them draw four.',
    'Can\'t play? Draw a card, and play it if it fits. The first to empty their hand wins.',
  ],
  spades: [
    'Four seats in two partnerships. Spades are always trump.',
    'Each hand, everyone bids how many tricks they expect to take.',
    'Follow the suit that was led if you can. The highest card of that suit, or the highest spade, takes the trick.',
    'Make your team\'s bid to score 10 a trick. Extra tricks are bags, and too many bags cost points.',
    'The first team to 300 wins.',
  ],
  hearts: [
    'Four players, everyone for themselves. Before most hands you pass three cards.',
    'Follow suit if you can. The highest card of the suit led takes the trick.',
    'Each heart you take is 1 point and the Queen of spades is 13. Points are bad.',
    'Take every heart and the Queen to shoot the moon: everyone else gets 26.',
    'When someone reaches 50, the lowest score wins.',
  ],
  rummy: [
    'On your turn, draw from the deck or take the top discard.',
    'Lay down sets (three or four of a rank) and runs (three or more in a row in one suit).',
    'You may add cards to any meld on the table, then discard one card.',
    'The first to get rid of every card wins the hand.',
  ],
  gin: [
    'You each get 10 cards. Draw from the deck or the discard pile, then discard one.',
    'Make melds: sets of a rank and runs in one suit. Leftover cards are deadwood.',
    'Knock when your deadwood is 10 or less. Gin means zero deadwood and scores a bonus.',
    'If your opponent ends with as little deadwood as you, they undercut you.',
    'The first to 100 points wins.',
  ],
  crazy8: [
    'You each start with 7 cards. Play a card that matches the top card\'s suit or rank.',
    'Eights are wild: play one any time and choose the next suit.',
    'Can\'t play? Draw until you can. The first to empty their hand wins.',
  ],
  cribbage: [
    'You each get 6 cards and put 2 into the dealer\'s crib. Then a starter card is cut.',
    'Pegging: take turns playing cards, keeping a running count up to 31. Score for 15, 31, pairs and runs.',
    'Then count your hand with the starter: fifteens, pairs, runs, flushes and his nobs.',
    'The dealer also counts the crib. The first to 121 wins.',
  ],
  war: [
    'Classic: both flip the top card of their pile. The higher card takes both. A tie means war.',
    'Tactical: you hold 5 cards and secretly pick one each battle. The higher card captures both.',
    'In Tactical War, ties carry over to the next battle. After 26 battles, whoever captured more wins.',
  ],
  speed: [
    'There are no turns. Play as fast as you can.',
    'Play a card one rank above or below either centre card. Aces link kings and 2s.',
    'Your hand refills to 5 from your pile. When nobody can play, two new centre cards are turned.',
    'The first to get rid of all their cards wins.',
  ],
};

export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'board', label: 'Board' },
  { id: 'cards', label: 'Cards' },
  { id: 'words', label: 'Words' },
  { id: 'quick', label: 'Quick' },
];

export function info(game) {
  const id = game.id;
  return {
    cat: CAT[id] || 'board',
    quick: QUICK.has(id),
    tint: TINT[id] || ['#7b5cff', '#4b33c7'],
    art: ART[id] || svg(`<text x="60" y="52" font-size="34" text-anchor="middle">${game.icon || '🎲'}</text>`),
    rules: RULES[id] || [],
    time: TIME[id] || '',
  };
}

export function inCategory(game, cat) {
  if (cat === 'all') return true;
  if (cat === 'quick') return QUICK.has(game.id);
  return (CAT[game.id] || 'board') === cat;
}
