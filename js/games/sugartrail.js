// Sugar Trail: a race along a winding path of coloured squares to the sweet
// shop. An original take on the classic colour-card race: our own board, art,
// names and numbers.
//
// Classic: turn over the top card and go where it says. Pure luck.
// Pick a card: hold three cards, face up, and choose which one to play.
import { el } from './cards.js';

export const COLOURS = [
  { id: 'red', label: 'red', fill: '#e8443f', sign: '♥' },
  { id: 'yellow', label: 'yellow', fill: '#f6c327', sign: '★' },
  { id: 'blue', label: 'blue', fill: '#2f80e8', sign: '●' },
  { id: 'orange', label: 'orange', fill: '#f58a2a', sign: '▲' },
  { id: 'green', label: 'green', fill: '#35a853', sign: '♣' },
  { id: 'purple', label: 'purple', fill: '#8d55d8', sign: '◆' },
];
// Treat squares: one card each, and it takes you there from anywhere.
export const TREATS = [
  { id: 'cookie', label: 'cookie', icon: '🍪', at: 7 },
  { id: 'doughnut', label: 'doughnut', icon: '🍩', at: 17 },
  { id: 'icecream', label: 'ice cream', icon: '🍦', at: 28 },
  { id: 'cupcake', label: 'cupcake', icon: '🧁', at: 38 },
  { id: 'chocolate', label: 'chocolate', icon: '🍫', at: 49 },
  { id: 'cake', label: 'cake', icon: '🍰', at: 58 },
];
export const SHOP = 68; // squares are 0..67; START is before the first one
export const START = -1;
// Land exactly on `from` and you are carried to `to`.
export const SHORTCUTS = [
  { from: 4, to: 13, name: 'caramel slide' },
  { from: 33, to: 43, name: 'wafer bridge' },
];
// Land here and you miss your next turn.
export const HONEY = [22, 46, 62];

const treatAt = new Map(TREATS.map((t) => [t.at, t]));
// What is on each square: a colour id, or a treat id. Colours repeat in order.
export const SQUARES = (() => {
  const out = [];
  let c = 0;
  for (let i = 0; i < SHOP; i++) out.push(treatAt.has(i) ? treatAt.get(i).id : COLOURS[c++ % COLOURS.length].id);
  return out;
})();

const HAND = 3;
const SINGLES = 6, DOUBLES = 3;
// A card is { id, kind: 'one' | 'two' | 'treat', what }.
export function makeDeck() {
  const d = [];
  for (const c of COLOURS) {
    for (let i = 0; i < SINGLES; i++) d.push({ id: `${c.id}1${i}`, kind: 'one', what: c.id });
    for (let i = 0; i < DOUBLES; i++) d.push({ id: `${c.id}2${i}`, kind: 'two', what: c.id });
  }
  for (const t of TREATS) d.push({ id: t.id, kind: 'treat', what: t.id });
  return d;
}
function shuffled(cards, rng) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Where a card takes you: { land, to, event }. `land` is the square the card
// names; `to` differs only when a shortcut carries you on.
export function travel(pos, card) {
  let land;
  if (card.kind === 'treat') land = SQUARES.indexOf(card.what);
  else {
    land = pos;
    // No matching square left ahead: that's far enough to reach the shop.
    for (let n = card.kind === 'two' ? 2 : 1; n > 0 && land < SHOP; n--) {
      land = SQUARES.indexOf(card.what, land + 1);
      if (land < 0) land = SHOP;
    }
  }
  const cut = SHORTCUTS.find((x) => x.from === land);
  if (cut) return { land, to: cut.to, event: 'shortcut' };
  return { land, to: land, event: land === SHOP ? 'shop' : HONEY.includes(land) ? 'honey' : null };
}

// ---------- computer (Pick a card) ----------
// It knows its own cards and which cards are out of the deck: all face up.
const MISSED = 5; // a missed turn costs about one average move

function plan(pos, hand, depth, draws) {
  let best = -Infinity;
  for (let i = 0; i < hand.length; i++) {
    const v = worth(pos, hand, i, depth, draws);
    if (v > best) best = v;
  }
  return best;
}
function worth(pos, hand, i, depth, draws) {
  const t = travel(pos, hand[i]);
  if (t.to === SHOP) return SHOP + 12 * depth; // sooner is better
  const cost = t.event === 'honey' ? MISSED : 0;
  if (depth <= 1) return t.to - cost;
  const rest = hand.filter((_, j) => j !== i);
  if (!draws) return (rest.length ? plan(t.to, rest, depth - 1, null) : t.to) - cost;
  let sum = 0, n = 0;
  for (const [card, count] of draws) { sum += count * plan(t.to, [...rest, card], depth - 1, depth > 2 ? draws : null); n += count; }
  return sum / n - cost;
}
// The kinds of card that could still be drawn, and how many of each.
function unseen(s) {
  const out = new Set([...s.hands.flat(), ...s.discard].map((c) => c.id));
  let left = makeDeck().filter((c) => !out.has(c.id));
  if (!left.length) left = makeDeck();
  const kinds = new Map();
  for (const c of left) { const k = c.kind + c.what; const e = kinds.get(k); if (e) e[1]++; else kinds.set(k, [c, 1]); }
  return [...kinds.values()];
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.mode === 'classic') return { type: 'draw' };
  const hand = s.hands[seat], pos = s.pos[seat];
  if (level === 'easy' && rng() < 0.6) return { type: 'play', card: hand[Math.floor(rng() * hand.length)].id };
  const depth = { easy: 1, normal: 1, hard: 2, superhard: 3 }[level] || 1;
  const draws = level === 'superhard' ? unseen(s) : null;
  let best = 0, bestV = -Infinity;
  hand.forEach((_, i) => {
    const v = worth(pos, hand, i, depth, draws);
    if (v > bestV) { bestV = v; best = i; }
  });
  return { type: 'play', card: hand[best].id };
}

// ---------- board drawing ----------
// The path is a line that winds up the board; squares are cut from it at equal
// lengths. Everything is in the SVG's own units (360 wide).
const W = 360, H = 452, ROWS = 7, GAP = 61, R = GAP / 2, BASE = 418, L = 62, RIGHT = 298, TW = 36;
const TOP_END = 262; // the last row stops short, leaving room for the shop
const LINE = (() => {
  const pts = [];
  const push = (x, y) => pts.push([x, y]);
  for (let r = 0; r < ROWS; r++) {
    const y = BASE - r * GAP, right = r % 2 === 0;
    const a = right ? L : RIGHT, b = r === ROWS - 1 ? TOP_END : right ? RIGHT : L;
    for (let k = 0; k <= 60; k++) push(a + ((b - a) * k) / 60, y);
    if (r < ROWS - 1) for (let k = 1; k < 40; k++) {
      const t = (Math.PI * k) / 40;
      push(b + (right ? 1 : -1) * Math.sin(t) * R, y - R + Math.cos(t) * R);
    }
  }
  // A gentle wave, so the rows don't look ruled.
  return pts.map(([x, y]) => [x, y + Math.sin(x / 38) * 3.5]);
})();
const LEN = [0];
for (let i = 1; i < LINE.length; i++) LEN.push(LEN[i - 1] + Math.hypot(LINE[i][0] - LINE[i - 1][0], LINE[i][1] - LINE[i - 1][1]));
const STEP = LEN[LEN.length - 1] / SHOP;
function along(d) {
  let i = LEN.findIndex((x) => x >= d);
  if (i < 0) i = LEN.length - 1;
  i = Math.max(1, i);
  const [x0, y0] = LINE[i - 1], [x1, y1] = LINE[i];
  const seg = LEN[i] - LEN[i - 1] || 1, t = Math.min(1, Math.max(0, (d - LEN[i - 1]) / seg));
  return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, nx: -(y1 - y0) / seg, ny: (x1 - x0) / seg };
}
const SPOT_START = { x: 27, y: BASE + 1 }, SPOT_SHOP = { x: 316, y: BASE - 6 * GAP + 13 };
const spot = (p) => (p <= START ? SPOT_START : p >= SHOP ? SPOT_SHOP : along((p + 0.5) * STEP));
const f1 = (n) => n.toFixed(1);

function squarePath(i) {
  const up = [], down = [];
  for (let k = 0; k <= 4; k++) {
    const p = along((i + k / 4) * STEP), h = TW / 2;
    up.push(`${f1(p.x + p.nx * h)} ${f1(p.y + p.ny * h)}`);
    down.unshift(`${f1(p.x - p.nx * h)} ${f1(p.y - p.ny * h)}`);
  }
  return `M${up.join('L')}L${down.join('L')}Z`;
}

const colour = (id) => COLOURS.find((c) => c.id === id);
const treat = (id) => TREATS.find((t) => t.id === id);

// The part that never changes, built once.
let art = null;
function boardArt() {
  if (art) return art;
  let out = `<defs>
    <linearGradient id="stSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--st-top)"/><stop offset="1" stop-color="var(--st-low)"/></linearGradient>
    <pattern id="stCane" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#fff"/><rect width="5" height="10" fill="#ff7fa8"/></pattern>
  </defs><rect width="${W}" height="${H}" rx="22" fill="url(#stSky)"/>`;
  // Sprinkles in the background.
  for (let i = 0; i < 70; i++) {
    const x = (i * 97.3) % W, y = (i * 61.7) % H;
    out += `<rect x="${f1(x)}" y="${f1(y)}" width="8" height="3" rx="1.5" transform="rotate(${(i * 47) % 180} ${f1(x)} ${f1(y)})" fill="${COLOURS[i % 6].fill}" opacity=".28"/>`;
  }
  const line = LINE.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L');
  out += `<path d="M${line}" fill="none" stroke="rgba(60,20,60,.22)" stroke-width="${TW + 8}" transform="translate(0 4)"/>
    <path d="M${line}" fill="none" stroke="#fff" stroke-width="${TW + 7}" stroke-linecap="round"/>`;
  for (let i = 0; i < SHOP; i++) {
    const p = spot(i), c = colour(SQUARES[i]), t = treat(SQUARES[i]);
    out += `<path d="${squarePath(i)}" fill="${c ? c.fill : '#fff4dc'}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`;
    if (t) out += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="15" fill="#fff" stroke="#ff7fa8" stroke-width="2.5"/><text x="${f1(p.x)}" y="${f1(p.y + 6.5)}" font-size="18" text-anchor="middle">${t.icon}</text>`;
    else if (HONEY.includes(i)) out += `<path d="M${f1(p.x - 13)} ${f1(p.y + 2)}c-2-10 7-14 13-11c7-4 15 2 12 10c4 7-5 12-11 9c-6 5-16 1-14-8z" fill="#c9780c" stroke="#fff" stroke-width="1.5"/><text x="${f1(p.x)}" y="${f1(p.y + 5)}" font-size="13" text-anchor="middle">🍯</text>`;
    else out += `<text x="${f1(p.x)}" y="${f1(p.y + 5)}" font-size="13" text-anchor="middle" fill="#fff" opacity=".85">${c.sign}\uFE0E</text>`;
  }
  // Shortcuts are drawn over the path, from one square to the other.
  SHORTCUTS.forEach((x, i) => {
    const a = spot(x.from), b = spot(x.to), d = `M${f1(a.x)} ${f1(a.y)}L${f1(b.x)} ${f1(b.y)}`;
    out += `<path d="${d}" stroke="${i ? '#a8622a' : '#8a4a12'}" stroke-width="13" stroke-linecap="round"/>
      <path d="${d}" stroke="${i ? '#f0c68a' : '#e79a3c'}" stroke-width="9" stroke-linecap="round"/>
      <path d="${d}" stroke="${i ? '#a8622a' : '#ffd99a'}" stroke-width="${i ? 9 : 2.5}" ${i ? 'stroke-dasharray="2 6"' : 'stroke-linecap="round"'}/>
      <circle cx="${f1(b.x)}" cy="${f1(b.y)}" r="5" fill="#fff" stroke="#8a4a12" stroke-width="2"/>`;
  });
  // Start mat and the sweet shop.
  out += `<circle cx="${SPOT_START.x}" cy="${SPOT_START.y}" r="21" fill="url(#stCane)" stroke="#fff" stroke-width="3"/>
    <text x="${SPOT_START.x}" y="${H - 5}" font-size="10" font-weight="900" text-anchor="middle" fill="var(--st-ink)">START</text>
    <g transform="translate(${SPOT_SHOP.x - 38} 6)">
      <rect x="6" y="28" width="64" height="50" rx="5" fill="#ffe3c2" stroke="#8a4a12" stroke-width="2"/>
      <rect x="29" y="47" width="18" height="31" rx="3" fill="#8a4a12"/><circle cx="43" cy="63" r="1.6" fill="#ffd36b"/>
      <rect x="11" y="48" width="14" height="14" rx="3" fill="#aee3ff" stroke="#fff" stroke-width="2"/><rect x="51" y="48" width="14" height="14" rx="3" fill="#aee3ff" stroke="#fff" stroke-width="2"/>
      ${[0, 1, 2, 3, 4, 5].map((k) => `<path d="M${2 + k * 12} 26h12v12a6 6 0 0 1-12 0z" fill="${k % 2 ? '#fff' : '#ff5f8f'}" stroke="#8a4a12" stroke-width="1"/>`).join('')}
      <rect x="9" y="6" width="58" height="18" rx="9" fill="#8d55d8" stroke="#fff" stroke-width="2"/><text x="38" y="19" font-size="10" font-weight="900" text-anchor="middle" fill="#fff">SWEETS</text>
    </g>`;
  art = out;
  return out;
}

// A gummy playing piece, standing on (0, 0).
const PAWN = [['#ff7a6b', '#b5281a'], ['#2fd0c0', '#0b6a62']];
const pawnArt = (seat) => `<ellipse cx="0" cy="3" rx="10" ry="4" fill="rgba(0,0,0,.3)"/>
  <path d="M-9 2c0-8 3-10 4.5-14h9c1.5 4 4.5 6 4.5 14c0 3-18 3-18 0z" fill="${PAWN[seat][0]}" stroke="${PAWN[seat][1]}" stroke-width="2"/>
  <circle cx="0" cy="-17" r="8" fill="${PAWN[seat][0]}" stroke="${PAWN[seat][1]}" stroke-width="2"/>
  <circle cx="-2.8" cy="-18" r="1.3" fill="${PAWN[seat][1]}"/><circle cx="2.8" cy="-18" r="1.3" fill="${PAWN[seat][1]}"/>
  <path d="M-3-14.5q3 2.5 6 0" stroke="${PAWN[seat][1]}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;

// Pieces that share a square stand side by side.
function stand(seat, pos, shared) {
  const p = spot(pos);
  return { x: p.x + (shared ? (seat ? 8 : -8) : 0), y: p.y + 7 };
}

// ---------- moving a piece ----------
const HOP = 130, SLIDE = 650, FLY = 900, LEAD = 250;
// The stops of the last move, each { x, y, lift, ms }.
function route(last, end) {
  const out = [], treatCard = last.card.kind === 'treat';
  const at = (p) => (p === last.to ? end : stand(last.seat, p, false));
  if (treatCard) out.push({ ...at(last.land), lift: 46, ms: FLY });
  else for (let p = last.from + 1; p <= last.land; p++) out.push({ ...at(p), lift: 9, ms: HOP });
  if (last.to !== last.land) out.push({ ...end, lift: 0, ms: SLIDE });
  return out;
}
export const moveMs = (last) => (last ? LEAD + route(last, { x: 0, y: 0 }).reduce((a, r) => a + r.ms, 0) : 0);

let moving = { key: '', t0: 0 };
function animate(pawn, v, end) {
  const last = v.last;
  const key = `${v.moveNo}:${last.card.id}:${last.seat}:${last.from}`;
  if (moving.key !== key) moving = { key, t0: performance.now() };
  const stops = route(last, end), total = moveMs(last), gone = performance.now() - moving.t0;
  if (gone >= total || !pawn.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const put = (x, y) => `translate(${f1(x)}px, ${f1(y)}px)`;
  let from = stand(last.seat, last.from, last.shared), t = LEAD;
  const frames = [{ transform: put(from.x, from.y), offset: 0 }, { transform: put(from.x, from.y), offset: t / total }];
  for (const r of stops) {
    if (r.lift) frames.push({ transform: put((from.x + r.x) / 2, Math.min(from.y, r.y) - r.lift), offset: (t + r.ms / 2) / total });
    t += r.ms;
    frames.push({ transform: put(r.x, r.y), offset: Math.min(1, t / total) });
    from = r;
  }
  // The screen may be redrawn halfway: carry on from where the piece was.
  pawn.animate(frames, { duration: total }).currentTime = gone;
}

// ---------- cards ----------
const cardName = (c) => (c.kind === 'treat' ? treat(c.what).label : `${c.kind === 'two' ? 'double ' : ''}${c.what}`);
function cardFace(c, tag = 'div', cls = '') {
  const e = el(tag, `st-card ${c.kind} ${cls}`);
  const face = el('span', 'st-face');
  if (c.kind === 'treat') face.append(el('span', 'st-treat', treat(c.what).icon));
  else for (let i = 0; i < (c.kind === 'two' ? 2 : 1); i++) {
    const b = el('i', 'st-block', `${colour(c.what).sign}\uFE0E`);
    b.style.background = colour(c.what).fill;
    face.append(b);
  }
  e.append(face);
  return e;
}

function tale(v, me, names) {
  const l = v.last;
  if (!l) return v.mode === 'classic' ? 'First to the sweet shop wins.' : 'Pick any of your three cards to play.';
  const who = names[l.seat];
  let s = `${who}: ${cardName(l.card)}.`;
  if (l.event === 'shortcut') s += ` A ride on the ${SHORTCUTS.find((x) => x.from === l.land).name}!`;
  else if (l.event === 'honey') s += ' Stuck in honey, so they miss a turn.';
  else if (l.event === 'shop') s += ' Into the sweet shop!';
  else if (l.to < l.from) s += ` Back ${l.from - l.to} squares.`;
  else s += ` Forward ${l.to - l.from} ${l.to - l.from === 1 ? 'square' : 'squares'}.`;
  if (l.freed.length) s += ` ${l.freed.map((x) => names[x]).join(' and ')} sat out a turn.`;
  return s;
}

const setups = [
  { id: 'duo', label: 'Classic: us two', detail: 'Turn a card and go. Pure luck', seats: 2, humans: [0, 1], mode: 'classic' },
  { id: 'pick', label: 'Pick a card: us two', detail: 'Hold three cards and choose one each turn', seats: 2, humans: [0, 1], mode: 'pick' },
  { id: 'team', label: 'Classic: us vs the computer', detail: 'Share a piece and race the computer', seats: 2, humans: [0, 0], mode: 'classic', fixedBot: 'Classic is all luck, so there is no skill to set.' },
  { id: 'pickteam', label: 'Pick a card: us vs the computer', detail: 'Share a hand of three against the computer', seats: 2, humans: [0, 0], mode: 'pick' },
];

export default {
  id: 'sugartrail',
  name: 'Sugar Trail',
  icon: '🍭',
  blurb: 'Turn over colour cards and race along the candy path to the sweet shop.',
  secret: false,
  setups,
  // Wait for the last piece to finish moving, then a beat to read the card.
  botDelay: (s) => moveMs(s.last) + 700,
  settleMs: (v) => moveMs(v.last),

  setup(starter, rng = Math.random, setup = setups[0]) {
    const deck = shuffled(makeDeck(), rng);
    const mode = setup?.mode || 'classic';
    const hands = mode === 'pick' ? [deck.splice(-HAND), deck.splice(-HAND)] : [[], []];
    return { mode, turn: starter, pos: [START, START], stuck: [false, false], deck, discard: [], hands, moveNo: 0, last: null, winner: null };
  },

  act(s, player, a, rng = Math.random) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    let deck = s.deck.slice(), discard = s.discard.slice();
    const draw = () => {
      if (!deck.length) { deck = shuffled(discard, rng); discard = []; }
      return deck.pop();
    };
    const hands = s.hands.map((h) => h.slice());
    let card;
    if (s.mode === 'classic') {
      if (a.type !== 'draw') return { error: 'Tap the deck to turn over a card.' };
      card = draw();
    } else {
      const i = a.type === 'play' ? hands[player].findIndex((c) => c.id === a.card) : -1;
      if (i < 0) return { error: 'Pick one of your cards.' };
      card = hands[player][i];
      hands[player][i] = draw(); // the new card takes the empty place
    }
    discard.push(card);

    const from = s.pos[player], t = travel(from, card);
    const pos = s.pos.slice(), stuck = s.stuck.slice(), freed = [];
    pos[player] = t.to;
    if (t.event === 'honey') stuck[player] = true;
    const winner = t.to === SHOP ? player : null;
    let turn = player;
    if (winner === null) {
      turn = 1 - player;
      while (stuck[turn]) { stuck[turn] = false; freed.push(turn); turn = 1 - turn; }
    }
    const last = { seat: player, card, from, ...t, freed, shared: from === s.pos[1 - player] };
    return { state: { ...s, deck, discard, hands, pos, stuck, turn, winner, moveNo: s.moveNo + 1, last } };
  },

  bot,
  // Hands are face up; only the order of the deck is secret.
  view: (s) => ({ ...s, deck: s.deck.length, discard: s.discard.length }),

  status(v, me, names) {
    if (v.winner !== null) return v.winner === me ? 'You reached the sweet shop! 🎉' : `${names[v.winner]} got to the sweet shop first`;
    if (v.turn !== me) return `${names[v.turn]}’s turn…`;
    return v.mode === 'classic' ? 'Your turn: tap the deck' : 'Your turn: pick a card to play';
  },

  render(root, v, ctx) {
    const { me, names } = ctx, foe = 1 - me;
    const mine = v.turn === me && ctx.canAct;
    const wrap = el('div', 'st');

    const box = el('div', 'st-board');
    const shared = v.pos[0] === v.pos[1];
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img">${boardArt()}</svg>`;
    const svg = box.firstChild;
    const where = (p) => (p === START ? 'at the start' : p === SHOP ? 'at the sweet shop' : `on square ${p + 1} of ${SHOP}`);
    svg.setAttribute('aria-label', `${names[0]} is ${where(v.pos[0])}, ${names[1]} is ${where(v.pos[1])}`);
    // The piece lower on the board is drawn last, in front.
    const order = [0, 1].sort((a, b) => spot(v.pos[a]).y - spot(v.pos[b]).y);
    for (const seat of order) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const at = stand(seat, v.pos[seat], shared);
      g.setAttribute('class', `st-pawn p${seat}`);
      g.style.transform = `translate(${f1(at.x)}px, ${f1(at.y)}px)`;
      g.innerHTML = pawnArt(seat);
      svg.append(g);
      if (v.last && v.last.seat === seat) animate(g, v, at);
    }
    wrap.append(box);

    const say = el('p', 'st-say', tale(v, me, names));
    if (v.mode === 'classic') {
      const row = el('div', 'st-draw');
      const deck = el(mine ? 'button' : 'div', `st-card back${mine ? ' go' : ''}`);
      deck.append(el('span', null, '🍭'), el('small', null, mine ? 'Tap' : `${v.deck} left`));
      if (mine) {
        deck.setAttribute('aria-label', 'Turn over a card');
        deck.addEventListener('click', () => ctx.send({ type: 'draw' }));
      }
      row.append(deck);
      const up = v.last ? cardFace(v.last.card, 'div', 'up') : el('div', 'st-card empty');
      if (v.last && performance.now() - moving.t0 < 60) up.classList.add('fresh');
      row.append(up, say);
      wrap.append(row);
    } else {
      const theirs = el('div', 'st-theirs');
      theirs.append(el('small', null, `${names[foe]}’s cards`));
      v.hands[foe].forEach((c) => theirs.append(cardFace(c, 'div', 'mini')));
      if (v.last) theirs.append(el('small', 'st-played', 'Played'), cardFace(v.last.card, 'div', 'mini'));
      wrap.append(say);
      const hand = el('div', 'st-hand');
      for (const c of v.hands[me]) {
        const t = travel(v.pos[me], c), n = t.to - v.pos[me];
        const b = cardFace(c, 'button', mine ? 'go' : '');
        const hint = t.event === 'shop' ? 'Shop! 🎉' : t.event === 'honey' ? `+${n} 🍯` : n < 0 ? `Back ${-n}` : `+${n}`;
        b.append(el('small', n < 0 ? 'bad' : null, hint));
        b.setAttribute('aria-label', `Play ${cardName(c)}: ${hint}`);
        b.dataset.k = c.id;
        b.dataset.enter = '';
        b.disabled = !mine;
        b.addEventListener('click', () => ctx.send({ type: 'play', card: c.id }));
        hand.append(b);
      }
      wrap.append(hand, theirs);
    }
    root.append(wrap);
  },
};
