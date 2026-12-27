// Nine Men's Morris. Each player has nine pieces. First take turns placing
// them on the 24 points; then take turns sliding one along a line to a free
// neighbouring point. Three in a row along a line is a mill: when you make
// one, take an opponent's piece (not one in a mill, unless they all are).
// With only three pieces left you may jump anywhere. A player left with two
// pieces, or with no move, loses. 50 moves in a row with no mill is a draw.
import { VERSUS } from '../ai/setups.js';
import { search, sloppy, pickWithBook } from '../ai/search.js';
import { Book, resultFor } from '../ai/book.js';
import { el } from './cards.js';

const book = new Book('morris');
const ADJ = Array.from({ length: 24 }, () => []);
const link = (a, b) => { ADJ[a].push(b); ADJ[b].push(a); };
for (let r = 0; r < 3; r++) for (let j = 0; j < 8; j++) link(r * 8 + j, r * 8 + ((j + 1) % 8));
for (let r = 0; r < 2; r++) for (const j of [1, 3, 5, 7]) link(r * 8 + j, (r + 1) * 8 + j);
const MILLS = [];
for (let r = 0; r < 3; r++) for (const j of [0, 2, 4, 6]) MILLS.push([r * 8 + j, r * 8 + j + 1, r * 8 + ((j + 2) % 8)]);
for (const j of [1, 3, 5, 7]) MILLS.push([j, 8 + j, 16 + j]);
const MILLS_AT = Array.from({ length: 24 }, (_, i) => MILLS.filter((m) => m.includes(i)));
// Grid position (0–6) of each point for drawing.
export const XY = [];
for (let r = 0; r < 3; r++) {
  const a = r, b = 6 - r;
  XY.push([a, a], [3, a], [b, a], [b, 3], [b, b], [3, b], [a, b], [a, 3]);
}

const inMill = (b, i) => b[i] !== '.' && MILLS_AT[i].some((m) => m.every((x) => b[x] === b[i]));
const count = (b, p) => { let n = 0; for (const x of b) if (x === String(p)) n++; return n; };
const set = (b, i, x) => b.slice(0, i) + x + b.slice(i + 1);

function removable(b, foe) {
  const theirs = [];
  for (let i = 0; i < 24; i++) if (b[i] === String(foe)) theirs.push(i);
  const free = theirs.filter((i) => !inMill(b, i));
  return free.length ? free : theirs;
}

// Moves for the player to move, before any removal: [{ from?, to }].
function baseMoves(s) {
  const p = s.turn, me = String(p), b = s.board;
  const out = [];
  if (s.hand[p] > 0) { for (let i = 0; i < 24; i++) if (b[i] === '.') out.push({ to: i }); return out; }
  const fly = count(b, p) === 3;
  for (let i = 0; i < 24; i++) {
    if (b[i] !== me) continue;
    if (fly) { for (let j = 0; j < 24; j++) if (b[j] === '.') out.push({ from: i, to: j }); }
    else for (const j of ADJ[i]) if (b[j] === '.') out.push({ from: i, to: j });
  }
  return out;
}

// Check for a win at the start of `s.turn`'s move.
function judge(s) {
  const p = s.turn;
  if (s.hand[0] === 0 && s.hand[1] === 0 || s.hand[p] === 0) {
    if (count(s.board, p) + s.hand[p] < 3) return { ...s, winner: 1 - p, reason: 'pieces' };
  }
  if (count(s.board, p) + s.hand[p] < 3) return { ...s, winner: 1 - p, reason: 'pieces' };
  if (!baseMoves(s).length) return { ...s, winner: 1 - p, reason: 'blocked' };
  if (s.quiet >= 100) return { ...s, winner: 'draw', reason: 'quiet' };
  return s;
}

function doMove(s, m) {
  const p = s.turn;
  let b = s.board;
  if (m.from !== undefined) b = set(b, m.from, '.');
  b = set(b, m.to, String(p));
  const hand = s.hand.slice();
  if (m.from === undefined) hand[p]--;
  const mill = MILLS_AT[m.to].some((ml) => ml.every((x) => b[x] === String(p)));
  const n = { ...s, board: b, hand, last: { from: m.from ?? null, to: m.to, seat: p }, history: [...s.history, m] };
  if (mill) return { ...n, remove: true };
  return judge({ ...n, turn: 1 - p, quiet: s.quiet + 1 });
}
function doRemove(s, at) {
  const p = s.turn;
  const b = set(s.board, at, '.');
  return judge({ ...s, board: b, remove: false, turn: 1 - p, quiet: 0, taken: { at, seat: 1 - p }, history: [...s.history, { rm: at }] });
}

// For search: whole turns (move plus removal).
function fullMoves(s) {
  if (s.winner !== null) return [];
  if (s.remove) return removable(s.board, 1 - s.turn).map((rm) => ({ rm }));
  const out = [];
  for (const m of baseMoves(s)) {
    const n = doMove(s, m);
    if (n.remove) for (const rm of removable(n.board, 1 - s.turn)) out.push({ ...m, rm });
    else out.push(m);
  }
  return out;
}
function playFull(s, m) {
  if (s.remove) return doRemove(s, m.rm);
  const n = doMove(s, m);
  return n.remove ? doRemove(n, m.rm) : n;
}

function evaluate(s, seat) {
  const me = String(seat), them = String(1 - seat), b = s.board;
  let v = 30 * ((count(b, seat) + s.hand[seat]) - (count(b, 1 - seat) + s.hand[1 - seat]));
  for (const m of MILLS) {
    let a = 0, t = 0, e = 0;
    for (const x of m) { if (b[x] === me) a++; else if (b[x] === them) t++; else e++; }
    if (a === 3) v += 6; if (t === 3) v -= 6;
    if (a === 2 && e === 1) v += 5; if (t === 2 && e === 1) v -= 5;
  }
  // Mobility: room to move matters most once everything is placed, but
  // getting boxed in during placing loses the game outright.
  const mob = (p) => { let n = 0; for (let i = 0; i < 24; i++) if (b[i] === String(p)) for (const j of ADJ[i]) if (b[j] === '.') n++; return n; };
  const placing = s.hand[0] + s.hand[1] > 0;
  const mMe = mob(seat), mThem = mob(1 - seat);
  v += (placing ? 1 : 2) * (mMe - mThem);
  if (!placing && count(b, seat) > 3 && mMe <= 2) v -= 15;
  if (!placing && count(b, 1 - seat) > 3 && mThem <= 2) v += 15;
  // Junction points (four neighbours) are strong while placing.
  for (const i of [9, 11, 13, 15]) { if (b[i] === me) v += 2; else if (b[i] === them) v -= 2; }
  return v;
}

const G = {
  moves: fullMoves,
  play: playFull,
  mover: (s) => s.turn,
  over: (s) => s.winner,
  evaluate,
  key: (s) => s.board + s.hand + s.turn + (s.remove ? 'r' : ''),
};

function pickFull(s, rng, level) {
  const ms = fullMoves(s);
  if (level === 'easy') return sloppy(ms, search(G, s, { depth: 1 }).move, rng, 0.45);
  if (level === 'normal') return search(G, s, { depth: 2 }).move;
  if (level === 'hard') return search(G, s, { depth: 5, timeMs: 700 }).move;
  const res = search(G, s, { depth: 9, timeMs: 1200, rootScores: true });
  const key = G.key(s);
  return pickWithBook(res, (m) => book.value(key, JSON.stringify(m)), 25);
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const m = pickFull(s, rng, level);
  if (!m) return null;
  if (s.remove) return { type: 'remove', at: m.rm };
  return m.from === undefined ? { type: 'place', to: m.to, rm: m.rm } : { type: 'move', from: m.from, to: m.to, rm: m.rm };
}

let pick = { key: '', from: null };

export default {
  id: 'morris',
  name: "Nine Men's Morris",
  icon: '◎',
  blurb: 'Place and slide your pieces to make mills and take theirs.',
  secret: false,
  setups: VERSUS,
  botDelay: (s) => (s.remove ? 500 : 650),

  setup(starter) {
    return { board: '.'.repeat(24), hand: [9, 9], turn: starter, first: starter, remove: false, quiet: 0, winner: null, reason: null, last: null, taken: null, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type === 'remove') {
      if (!s.remove) return { error: 'You have nothing to take.' };
      if (!removable(s.board, 1 - player).includes(a.at)) return { error: 'You can\'t take that piece: it\'s in a mill.' };
      return { state: doRemove(s, a.at) };
    }
    if (s.remove) return { error: 'You made a mill: take one of their pieces first.' };
    const m = a.type === 'place' ? { to: a.to } : { from: a.from, to: a.to };
    const ok = baseMoves(s).some((x) => x.to === m.to && x.from === m.from);
    if (!ok) return { error: s.hand[player] > 0 ? 'Place on an empty point.' : 'Move along a line to a free neighbouring point.' };
    let n = doMove(s, m);
    // A computer sends its removal with its move.
    if (n.remove && Number.isInteger(a.rm) && removable(n.board, 1 - player).includes(a.rm)) n = doRemove(n, a.rm);
    return { state: n };
  },

  bot,
  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    const h = s.history;
    for (let i = 0; i < h.length; i++) {
      const m = h[i];
      if (m.rm !== undefined && m.to === undefined) continue;
      const next = h[i + 1];
      const full = next && next.rm !== undefined && next.to === undefined ? { ...m, rm: next.rm } : m;
      steps.push({ key: G.key(x), move: JSON.stringify(full), mover: x.turn });
      x = playFull(x, full);
      if (x.winner !== null) break;
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => ({ ...s, history: undefined }),

  status(v, me, names) {
    if (v.winner === 'draw') return '50 moves without a mill: a draw';
    if (v.winner !== null) {
      const why = v.reason === 'blocked' ? ' (no moves left)' : '';
      return v.winner === me ? `You win${why} 🎉` : `${names[v.winner]} wins${why}`;
    }
    if (v.turn !== me) return v.remove ? `${names[v.turn]} made a mill!` : `${names[v.turn]}'s turn`;
    if (v.remove) return 'Mill! Tap one of their pieces to take it';
    if (v.hand[me] > 0) return `Place a piece (${v.hand[me]} left)`;
    return count(v.board, me) === 3 ? 'Three left: you can jump anywhere' : 'Tap a piece, then a free point next to it';
  },

  render(root, v, ctx) {
    const me = ctx.me;
    const mine = ctx.canAct && v.turn === me;
    const key = `${v.turn}:${v.board}:${v.remove}`;
    if (pick.key !== key) pick = { key, from: null };
    const placing = v.hand[me] > 0;
    const fly = !placing && count(v.board, me) === 3;
    const redraw = () => { root.replaceChildren(); this.render(root, v, ctx); };
    const removeSet = mine && v.remove ? new Set(removable(v.board, 1 - me)) : new Set();
    const movable = mine && !v.remove && !placing ? new Set(baseMoves(v).map((m) => m.from)) : new Set();
    const targets = mine && !v.remove ? new Set(baseMoves(v).filter((m) => (placing ? true : m.from === pick.from)).map((m) => m.to)) : new Set();

    const wrap = el('div', 'dx-wrap nm');
    const side = (seat) => {
      const d = el('div', `nm-side ${seat === me ? 'us' : 'them'}${v.turn === seat && v.winner === null ? ' active' : ''}`);
      d.append(el('b', null, seat === me ? 'You' : ctx.names[seat]));
      const row = el('span', 'nm-left');
      for (let k = 0; k < v.hand[seat]; k++) row.append(el('i', `nm-piece p${seat === me ? 'us' : 'them'}`));
      d.append(row, el('small', null, `${count(v.board, seat)} on board`));
      return d;
    };

    const board = el('div', 'nm-board');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '-0.5 -0.5 7 7');
    svg.classList.add('nm-lines');
    let d = '';
    for (let r = 0; r < 3; r++) d += `M${r} ${r}H${6 - r}V${6 - r}H${r}Z`;
    d += 'M3 0V2M3 4V6M0 3H2M4 3H6';
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
    board.append(svg);
    for (let i = 0; i < 24; i++) {
      const [x, y] = XY[i];
      const b = el('button', 'nm-pt');
      b.style.left = `${((x + 0.5) / 7) * 100}%`;
      b.style.top = `${((y + 0.5) / 7) * 100}%`;
      const c = v.board[i];
      if (c !== '.') {
        const pc = el('i', `nm-piece p${Number(c) === me ? 'us' : 'them'}`);
        if (inMill(v.board, i)) pc.classList.add('mill');
        if (v.last && v.last.to === i) pc.classList.add('just');
        b.append(pc);
      }
      let can = false;
      if (removeSet.has(i)) { b.classList.add('takeable'); can = true; b.addEventListener('click', () => ctx.send({ type: 'remove', at: i })); }
      else if (movable.has(i)) {
        b.classList.add('can'); can = true;
        if (pick.from === i) b.classList.add('picked');
        b.addEventListener('click', () => { pick.from = pick.from === i ? null : i; redraw(); });
      } else if (targets.has(i)) {
        b.classList.add('target'); can = true;
        b.addEventListener('click', () => ctx.send(placing ? { type: 'place', to: i } : { type: 'move', from: pick.from, to: i }));
      }
      if (fly && targets.has(i)) b.classList.add('fly');
      b.disabled = !can;
      b.setAttribute('aria-label', `Point ${i + 1}${c === '.' ? '' : Number(c) === me ? ', yours' : ', theirs'}`);
      board.append(b);
    }
    wrap.append(side(1 - me), board, side(me));
    root.append(wrap);
  },
};
