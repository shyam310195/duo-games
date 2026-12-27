// Go on a 9×9 board. Take turns placing a stone on an empty point. A group of
// stones with no empty point next to it is captured. You may not fill a
// group's last liberty of your own (suicide) or repeat an earlier position
// (ko). Both players pass in a row to end the game. Area scoring: your stones
// plus empty areas only you surround; White gets 6.5 for moving second.
// Play until dead stones are captured, then both pass.
import { VERSUS } from '../ai/setups.js';
import { thinkMs } from '../ai/search.js';
import { el } from './cards.js';

const N = 9, W = N + 2, SZ = W * W, KOMI = 6.5, MAX_MOVES = 220;
const EMPTY = 0, BLACK = 1, WHITE = 2, EDGE = 3;
const DIRS = [1, -1, W, -W];
const POINTS = [];
for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) POINTS.push((r + 1) * W + c + 1);
const toIdx = (p) => POINTS[p]; // 0..80 -> padded
const toPt = (i) => (Math.floor(i / W) - 1) * N + (i % W) - 1;

// ---------- a mutable board for fast play ----------
class Board {
  constructor(str) {
    this.c = new Int8Array(SZ).fill(EDGE);
    for (let p = 0; p < N * N; p++) this.c[toIdx(p)] = str ? '.bw'.indexOf(str[p]) : EMPTY;
    this.mark = new Int32Array(SZ);
    this.stamp = 0;
    this.stack = new Int32Array(SZ);
  }
  toString() { let s = ''; for (let p = 0; p < N * N; p++) s += '.bw'[this.c[toIdx(p)]]; return s; }
  // Does the group at i have a liberty? (flood fill)
  hasLib(i) {
    const col = this.c[i];
    const st = ++this.stamp;
    let sp = 0;
    this.stack[sp++] = i; this.mark[i] = st;
    while (sp) {
      const x = this.stack[--sp];
      for (const d of DIRS) {
        const y = x + d, v = this.c[y];
        if (v === EMPTY) return true;
        if (v === col && this.mark[y] !== st) { this.mark[y] = st; this.stack[sp++] = y; }
      }
    }
    return false;
  }
  remove(i) {
    const col = this.c[i];
    let n = 0, sp = 0;
    this.stack[sp++] = i; this.c[i] = EMPTY;
    while (sp) {
      const x = this.stack[--sp]; n++;
      for (const d of DIRS) { const y = x + d; if (this.c[y] === col) { this.c[y] = EMPTY; this.stack[sp++] = y; } }
    }
    return n;
  }
  // Place a stone; returns captured count, or -1 if suicide (board unchanged).
  play(i, col) {
    if (this.c[i] !== EMPTY) return -1;
    this.c[i] = col;
    const opp = 3 - col;
    let cap = 0;
    for (const d of DIRS) { const y = i + d; if (this.c[y] === opp && !this.hasLib(y)) cap += this.remove(y); }
    if (!cap && !this.hasLib(i)) { this.c[i] = EMPTY; return -1; }
    return cap;
  }
  // An empty point all of whose neighbours are `col` (or the edge): an eye-like point.
  eyeish(i, col) {
    for (const d of DIRS) { const v = this.c[i + d]; if (v !== col && v !== EDGE) return false; }
    // Diagonals: at most one enemy (none on the edge) or it's a false eye.
    let bad = 0, edge = false;
    for (const d of [W + 1, W - 1, -W + 1, -W - 1]) { const v = this.c[i + d]; if (v === EDGE) edge = true; else if (v === 3 - col) bad++; }
    return edge ? bad === 0 : bad < 2;
  }
  // Area score: black minus white (no komi).
  area() {
    let b = 0, w = 0;
    const st = ++this.stamp;
    for (const i of POINTS) {
      const v = this.c[i];
      if (v === BLACK) b++; else if (v === WHITE) w++;
      else if (this.mark[i] !== st) {
        // flood the empty region, see who borders it
        let sp = 0, size = 0, touch = 0;
        this.stack[sp++] = i; this.mark[i] = st;
        while (sp) {
          const x = this.stack[--sp]; size++;
          for (const d of DIRS) {
            const y = x + d, u = this.c[y];
            if (u === EMPTY && this.mark[y] !== st) { this.mark[y] = st; this.stack[sp++] = y; }
            else if (u === BLACK) touch |= 1; else if (u === WHITE) touch |= 2;
          }
        }
        if (touch === 1) b += size; else if (touch === 2) w += size;
      }
    }
    return { b, w };
  }
}

export function scoreOf(str) {
  const { b, w } = new Board(str).area();
  return { black: b, white: w + KOMI };
}

// ---------- rules on immutable state ----------
const colorOf = (s, seat) => (seat === s.black ? BLACK : WHITE);

function tryPlay(s, p) {
  const bd = new Board(s.board);
  const cap = bd.play(toIdx(p), colorOf(s, s.turn));
  if (cap < 0) return { error: 'That would leave your stones with no liberties.' };
  const board = bd.toString();
  if (s.seen.includes(board)) return { error: 'Ko: that would repeat an earlier position. Play elsewhere first.' };
  return { board, cap };
}

function finish(s) {
  const sc = scoreOf(s.board);
  const blackWins = sc.black > sc.white;
  return { ...s, winner: blackWins ? s.black : 1 - s.black, score: sc };
}

export function legalPoints(s) {
  const out = [];
  for (let p = 0; p < N * N; p++) if (s.board[p] === '.' && !tryPlay(s, p).error) out.push(p);
  return out;
}

// ---------- computer: Monte Carlo with RAVE ----------
function playout(bd, toMove, rng, moves, maxLen) {
  const empties = [];
  for (const i of POINTS) if (bd.c[i] === EMPTY) empties.push(i);
  let passes = 0, col = toMove;
  for (let n = 0; n < maxLen && passes < 2; n++) {
    let played = false;
    let k = empties.length;
    while (k > 0) {
      const j = Math.floor(rng() * k);
      const i = empties[j];
      // move the candidate out of the way for this turn
      empties[j] = empties[k - 1]; empties[k - 1] = i; k--;
      if (bd.c[i] !== EMPTY || bd.eyeish(i, col)) continue;
      if (bd.play(i, col) < 0) continue;
      moves.push(i * 4 + col);
      played = true;
      break;
    }
    if (played) {
      passes = 0;
      // refresh empties (captures may have freed points)
      empties.length = 0;
      for (const i of POINTS) if (bd.c[i] === EMPTY) empties.push(i);
    } else passes++;
    col = 3 - col;
  }
  const { b, w } = bd.area();
  return b - w - KOMI;
}

function think(s, seat, rng, { playouts, ms }) {
  const me = colorOf(s, seat);
  const root = new Board(s.board);
  const cands = legalPoints(s).filter((p) => !root.eyeish(toIdx(p), me));
  if (!cands.length) return null;
  const st = cands.map((p) => ({ p, i: toIdx(p), n: 0, w: 0, an: 0, aw: 0 }));
  const byIdx = new Map(st.map((x) => [x.i, x]));
  const t0 = Date.now();
  const moves = [];
  for (let k = 0; k < playouts; k++) {
    if ((k & 15) === 0 && Date.now() - t0 > ms) break;
    // pick a candidate: UCB over the blended value
    let pick = null, pv = -Infinity;
    for (const x of st) {
      const mc = x.n ? x.w / x.n : 0.5, am = x.an ? x.aw / x.an : 0.5;
      const beta = Math.sqrt(600 / (3 * x.n + 600));
      const v = beta * am + (1 - beta) * mc + 0.6 * Math.sqrt(Math.log(k + 2) / (x.n + 1));
      if (v > pv) { pv = v; pick = x; }
    }
    const bd = new Board(null);
    bd.c.set(root.c);
    if (bd.play(pick.i, me) < 0) { pick.n++; continue; }
    moves.length = 0;
    const res = playout(bd, 3 - me, rng, moves, 160);
    const win = (me === BLACK ? res > 0 : res < 0) ? 1 : 0;
    pick.n++; pick.w += win;
    // AMAF: every point I played first in this playout
    const seen = new Set();
    for (const m of moves) {
      const i = m >> 2, c = m & 3;
      if (seen.has(i)) continue;
      seen.add(i);
      if (c !== me) continue;
      const x = byIdx.get(i);
      if (x) { x.an++; x.aw += win; }
    }
  }
  let best = st[0], bv = -1;
  for (const x of st) {
    const mc = x.n ? x.w / x.n : 0, am = x.an ? x.aw / x.an : 0;
    const beta = Math.sqrt(600 / (3 * x.n + 600));
    const v = beta * am + (1 - beta) * mc + x.n * 1e-6;
    if (v > bv) { bv = v; best = x; }
  }
  return { p: best.p, rate: bv };
}

const BUDGET = {
  easy: { playouts: 120, ms: 150 },
  normal: { playouts: 1200, ms: 450 },
  hard: { playouts: 5000, ms: 1000 },
  superhard: { playouts: 12000, ms: 2200 },
};

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const me = colorOf(s, seat);
  // If the other player just passed and we're ahead, pass too and end it.
  if (s.passes === 1) {
    const sc = scoreOf(s.board);
    const lead = me === BLACK ? sc.black - sc.white : sc.white - sc.black;
    if (lead > 0) return { type: 'pass' };
  }
  const b = BUDGET[level] || BUDGET.normal;
  const res = think(s, seat, rng, { playouts: b.playouts, ms: thinkMs(b.ms) });
  if (!res) return { type: 'pass' };
  // Hopeless or completely won with nothing left to do: pass.
  if (res.rate < 0.02 && s.moves > 60) return { type: 'pass' };
  return { type: 'play', p: res.p };
}

// ---------- view ----------
export default {
  id: 'go',
  name: 'Go',
  icon: '⚫',
  blurb: 'Surround territory and capture stones on a small 9×9 board.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 300,

  setup(starter) {
    const board = '.'.repeat(N * N);
    return { board, black: starter, turn: starter, passes: 0, moves: 0, caps: [0, 0], seen: [board], last: null, winner: null, score: null };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type === 'pass') {
      const n = { ...s, passes: s.passes + 1, turn: 1 - player, last: { pass: player }, moves: s.moves + 1 };
      return { state: n.passes >= 2 ? finish(n) : n };
    }
    if (a.type === 'play') {
      const p = a.p;
      if (!Number.isInteger(p) || p < 0 || p >= N * N) return { error: 'Bad move.' };
      if (s.board[p] !== '.') return { error: 'That point is taken.' };
      const r = tryPlay(s, p);
      if (r.error) return r;
      const caps = s.caps.slice(); caps[player] += r.cap;
      const n = { ...s, board: r.board, caps, passes: 0, turn: 1 - player, last: { p, seat: player }, moves: s.moves + 1, seen: [...s.seen, r.board] };
      return { state: n.moves >= MAX_MOVES ? finish(n) : n };
    }
    return { error: 'Bad move.' };
  },

  bot,
  view: (s) => ({ ...s, seen: undefined, ko: null }),

  status(v, me, names) {
    if (v.winner !== null) {
      const sc = v.score;
      const text = `Black ${sc.black} – White ${sc.white}`;
      return v.winner === me ? `You win · ${text} 🎉` : `${names[v.winner]} wins · ${text}`;
    }
    const color = (seat) => (seat === v.black ? 'Black' : 'White');
    const passed = v.last && v.last.pass !== undefined && v.last.pass !== me ? `${names[v.last.pass]} passed. ` : '';
    if (v.turn !== me) return `${names[v.turn]} (${color(v.turn)}) is thinking…`;
    return `${passed}Your turn (${color(me)}): place a stone or pass`;
  },

  render(root, v, ctx) {
    const me = ctx.me;
    const wrap = el('div', 'dx-wrap gx');
    const tally = el('div', 'dx-tally gx-tally');
    const sc = scoreOf(v.board);
    const tag = (seat) => {
      const black = seat === v.black;
      const t = el('span', `gx-side${v.turn === seat && v.winner === null ? ' active' : ''}`);
      t.append(el('i', `gx-stone ${black ? 'b' : 'w'}`), el('b', null, seat === me ? 'You' : ctx.names[seat]),
        el('small', null, `${black ? sc.black : sc.white} pts`));
      return t;
    };
    tally.append(tag(me), tag(1 - me));
    const grid = el('div', 'gx-board');
    for (let p = 0; p < N * N; p++) {
      const r = Math.floor(p / N), c = p % N;
      const b = el('button', 'gx-pt');
      if (r === 0) b.classList.add('t'); if (r === N - 1) b.classList.add('bm');
      if (c === 0) b.classList.add('l'); if (c === N - 1) b.classList.add('rt');
      if ([20, 24, 40, 56, 60].includes(p)) b.classList.add('star');
      const x = v.board[p];
      if (x !== '.') {
        const st = el('i', `gx-stone ${x}${v.last && v.last.p === p ? ' last' : ''}`);
        st.dataset.k = `go${p}`;
        b.append(st);
      }
      b.disabled = !(ctx.canAct && x === '.');
      b.setAttribute('aria-label', `${'ABCDEFGHJ'[c]}${N - r}${x === 'b' ? ', black' : x === 'w' ? ', white' : ''}`);
      b.addEventListener('click', () => ctx.send({ type: 'play', p }));
      grid.append(b);
    }
    wrap.append(tally, grid);
    if (ctx.canAct) {
      const pass = el('button', 'spx-go alt gx-pass', 'Pass');
      pass.addEventListener('click', () => ctx.send({ type: 'pass' }));
      wrap.append(pass);
    }
    root.append(wrap);
  },
};
