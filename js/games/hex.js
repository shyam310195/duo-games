// Hex on a 9×9 board of hexagons. Take turns placing a stone on any empty
// cell. You join your two sides of the board: the coral player top to
// bottom, the blue player left to right. Someone always wins: there are no
// draws. To keep it fair, the second player may swap: take over the first
// stone instead of playing their own.
import { VERSUS } from '../ai/setups.js';
import { thinkMs } from '../ai/search.js';
import { el } from './cards.js';

const N = 9, CELLS = N * N;
const NB = Array.from({ length: CELLS }, (_, i) => {
  const r = Math.floor(i / N), c = i % N;
  return [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0]]
    .map(([dr, dc]) => [r + dr, c + dc]).filter(([y, x]) => y >= 0 && y < N && x >= 0 && x < N).map(([y, x]) => y * N + x);
});

// Seat that goes top-bottom is the one who moved first ("first"); the other goes left-right.
// board: string, '.' empty, '0'/'1' by seat.
function connected(board, seat, vertical) {
  const ch = String(seat);
  const seen = new Uint8Array(CELLS);
  const stack = [];
  for (let k = 0; k < N; k++) {
    const i = vertical ? k : k * N;
    if (board[i] === ch) { seen[i] = 1; stack.push(i); }
  }
  const path = new Int16Array(CELLS).fill(-1);
  while (stack.length) {
    const i = stack.pop();
    const r = Math.floor(i / N), c = i % N;
    if (vertical ? r === N - 1 : c === N - 1) {
      const line = [];
      for (let x = i; x !== -1; x = path[x]) line.push(x);
      return line;
    }
    for (const j of NB[i]) if (!seen[j] && board[j] === ch) { seen[j] = 1; path[j] = i; stack.push(j); }
  }
  return null;
}

// ---------- computer: random fill-in playouts with RAVE ----------
// In Hex a full board always has exactly one winner, so a playout just fills
// every empty cell at random and checks who connects.
function fillWinner(cells, vertSeat) {
  // cells: Int8Array of 0/1 owners. Does vertSeat connect top-bottom?
  const seen = new Uint8Array(CELLS);
  const stack = [];
  for (let c = 0; c < N; c++) if (cells[c] === vertSeat) { seen[c] = 1; stack.push(c); }
  while (stack.length) {
    const i = stack.pop();
    if (i >= CELLS - N) return vertSeat;
    for (const j of NB[i]) if (!seen[j] && cells[j] === vertSeat) { seen[j] = 1; stack.push(j); }
  }
  return 1 - vertSeat;
}

function think(s, seat, rng, { playouts, ms }) {
  const empties = [];
  for (let i = 0; i < CELLS; i++) if (s.board[i] === '.') empties.push(i);
  if (!empties.length) return null;
  const base = new Int8Array(CELLS);
  for (let i = 0; i < CELLS; i++) base[i] = s.board[i] === '.' ? -1 : Number(s.board[i]);
  const vert = s.first;
  const st = new Map(empties.map((i) => [i, { i, n: 0, w: 0, an: 0, aw: 0 }]));
  const list = [...st.values()];
  const t0 = Date.now();
  const cells = new Int8Array(CELLS);
  const order = empties.slice();
  for (let k = 0; k < playouts; k++) {
    if ((k & 31) === 0 && Date.now() - t0 > ms) break;
    let pick = null, pv = -Infinity;
    for (const x of list) {
      const mc = x.n ? x.w / x.n : 0.5, am = x.an ? x.aw / x.an : 0.5;
      const beta = Math.sqrt(500 / (3 * x.n + 500));
      const v = beta * am + (1 - beta) * mc + 0.5 * Math.sqrt(Math.log(k + 2) / (x.n + 1));
      if (v > pv) { pv = v; pick = x; }
    }
    cells.set(base);
    cells[pick.i] = seat;
    // shuffle the rest and alternate colours, opponent first
    for (let a = order.length - 1; a > 0; a--) { const b = Math.floor(rng() * (a + 1)); [order[a], order[b]] = [order[b], order[a]]; }
    let who = 1 - seat;
    for (const i of order) { if (i === pick.i) continue; cells[i] = who; who = 1 - who; }
    const win = fillWinner(cells, vert) === seat ? 1 : 0;
    pick.n++; pick.w += win;
    for (const x of list) if (cells[x.i] === seat) { x.an++; x.aw += win; }
  }
  let best = list[0], bv = -1;
  for (const x of list) {
    const mc = x.n ? x.w / x.n : 0, am = x.an ? x.aw / x.an : 0;
    const beta = Math.sqrt(500 / (3 * x.n + 500));
    const v = beta * am + (1 - beta) * mc + x.n * 1e-6;
    if (v > bv) { bv = v; best = x; }
  }
  return { cell: best.i, rate: bv };
}

// Hard and Super hard grow a search tree (UCT with RAVE) on top of the playouts.
function mcts(s, seat, rng, { playouts, ms }) {
  const base = new Int8Array(CELLS);
  for (let i = 0; i < CELLS; i++) base[i] = s.board[i] === '.' ? -1 : Number(s.board[i]);
  const vert = s.first;
  const kidsOf = (cells, p) => {
    const out = [];
    for (let i = 0; i < CELLS; i++) if (cells[i] === -1) out.push({ i, p: 1 - p, n: 0, w: 0, an: 0, aw: 0, kids: null });
    return out;
  };
  const root = { p: seat, n: 0, kids: kidsOf(base, seat) };
  if (!root.kids.length) return null;
  const cells = new Int8Array(CELLS);
  const empt = new Int16Array(CELLS);
  const t0 = Date.now();
  const pickKid = (node) => {
    let best = null, bv = -Infinity;
    const logn = Math.log(node.n + 1);
    for (const k of node.kids) {
      if (cells[k.i] !== -1) continue;
      const mc = k.n ? k.w / k.n : 0.5, am = k.an ? k.aw / k.an : 0.5;
      const beta = Math.sqrt(400 / (3 * k.n + 400));
      const v = beta * am + (1 - beta) * mc + 0.25 * Math.sqrt(logn / (k.n + 1));
      if (v > bv) { bv = v; best = k; }
    }
    return best;
  };
  for (let n = 0; n < playouts; n++) {
    if ((n & 63) === 0 && Date.now() - t0 > ms) break;
    cells.set(base);
    const path = [root];
    let node = root;
    for (;;) {
      if (!node.kids) {
        if (node.n < 6) break;
        node.kids = kidsOf(cells, node.p);
        if (!node.kids.length) break;
      }
      const k = pickKid(node);
      if (!k) break;
      cells[k.i] = node.p;
      path.push(k);
      node = k;
      if (k.n === 0) break;
    }
    // random fill, player to move first
    let m = 0;
    for (let i = 0; i < CELLS; i++) if (cells[i] === -1) empt[m++] = i;
    let who = node.p;
    for (let a = m - 1; a >= 0; a--) {
      const b = Math.floor(rng() * (a + 1));
      const x = empt[b]; empt[b] = empt[a]; empt[a] = x;
      cells[x] = who; who = 1 - who;
    }
    const winner = fillWinner(cells, vert);
    for (let d = 0; d < path.length; d++) {
      const nd = path[d];
      nd.n++;
      if (d > 0) nd.w += winner === path[d - 1].p ? 1 : 0;
      if (nd.kids) {
        const won = winner === nd.p ? 1 : 0;
        for (const k of nd.kids) if (cells[k.i] === nd.p) { k.an++; k.aw += won; }
      }
    }
  }
  let best = root.kids[0];
  for (const k of root.kids) if (k.n > best.n) best = k;
  return { cell: best.i, rate: best.n ? best.w / best.n : 0 };
}

const BUDGET = {
  easy: { playouts: 150, ms: 120, flat: true },
  normal: { playouts: 3000, ms: 400, flat: true },
  hard: { playouts: 25000, ms: 900 },
  superhard: { playouts: 60000, ms: 1800 },
};

export function bot(s, seat, rng = Math.random, level = 'normal') {
  // Swap when the first stone is strong (near the middle).
  if (s.canSwap && level !== 'easy') {
    const i = s.board.indexOf(String(s.first));
    const r = Math.floor(i / N), c = i % N;
    if (Math.abs(r - 4) + Math.abs(c - 4) <= (level === 'normal' ? 2 : 3)) return { type: 'swap' };
  }
  // First move: not the very centre (it would just get swapped).
  if (s.moves === 0 && level !== 'easy') {
    const opts = [2 * N + 6, 6 * N + 2, 3 * N + 5, 5 * N + 3];
    return { type: 'play', cell: opts[Math.floor(rng() * opts.length)] };
  }
  const b = BUDGET[level] || BUDGET.normal;
  const opts = { playouts: b.playouts, ms: thinkMs(b.ms) };
  const res = b.flat ? think(s, seat, rng, opts) : mcts(s, seat, rng, opts);
  return { type: 'play', cell: res.cell };
}

export default {
  id: 'hex',
  name: 'Hex',
  icon: '⬢',
  blurb: 'Link your two sides of the board before they link theirs.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 350,

  setup(starter) {
    return { board: '.'.repeat(CELLS), turn: starter, first: starter, moves: 0, canSwap: false, last: null, line: null, winner: null };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type === 'swap') {
      if (!s.canSwap) return { error: 'You can only swap right after the first stone.' };
      // The first stone changes owner; the swapper now goes top to bottom.
      const i = s.board.indexOf(String(s.first));
      const board = s.board.slice(0, i) + String(player) + s.board.slice(i + 1);
      return { state: { ...s, board, first: player, canSwap: false, turn: 1 - player, moves: s.moves + 1, last: i, swapped: true } };
    }
    const i = a.cell;
    if (!Number.isInteger(i) || i < 0 || i >= CELLS || s.board[i] !== '.') return { error: 'Pick an empty cell.' };
    const board = s.board.slice(0, i) + String(player) + s.board.slice(i + 1);
    const line = connected(board, player, player === s.first);
    return { state: { ...s, board, last: i, moves: s.moves + 1, canSwap: s.moves === 0, swapped: false, line, winner: line ? player : null, turn: line ? player : 1 - player } };
  },

  bot,
  view: (s) => s,

  status(v, me, names) {
    if (v.winner !== null) return v.winner === me ? 'Connected! You win 🎉' : `${names[v.winner]} connects and wins`;
    const dir = (seat) => (seat === v.first ? 'top to bottom' : 'left to right');
    if (v.turn !== me) return `${names[v.turn]}'s turn${v.swapped ? ' (they swapped)' : ''}`;
    return v.canSwap ? `Your turn: link ${dir(me)}, or swap for their stone` : `Your turn: link ${dir(me)}`;
  },

  render(root, v, ctx) {
    const me = ctx.me;
    const wrap = el('div', 'dx-wrap hx');
    const legend = el('div', 'hx-legend');
    for (const seat of [me, 1 - me]) {
      const t = el('span', `hx-side ${seat === me ? 'us' : 'them'}${v.turn === seat && v.winner === null ? ' active' : ''}`);
      t.append(el('i', `hx-dot ${seat === me ? 'us' : 'them'}`), el('b', null, seat === me ? 'You' : ctx.names[seat]),
        el('small', null, seat === v.first ? '↕ top–bottom' : '↔ left–right'));
      legend.append(t);
    }
    const board = el('div', 'hx-board');
    board.classList.add(v.first === me ? 'us-vert' : 'us-horiz');
    const line = new Set(v.line || []);
    for (let r = 0; r < N; r++) {
      const row = el('div', 'hx-row');
      row.style.setProperty('--r', r);
      for (let c = 0; c < N; c++) {
        const i = r * N + c;
        const x = v.board[i];
        const b = el('button', 'hx-cell');
        if (x !== '.') {
          b.classList.add(Number(x) === me ? 'us' : 'them');
          if (i === v.last) b.classList.add('just');
          if (line.has(i)) b.classList.add('win');
        }
        b.disabled = !(ctx.canAct && x === '.');
        b.setAttribute('aria-label', `Row ${r + 1}, column ${c + 1}${x === '.' ? '' : Number(x) === me ? ', yours' : ', theirs'}`);
        b.addEventListener('click', () => ctx.send({ type: 'play', cell: i }));
        row.append(b);
      }
      board.append(row);
    }
    wrap.append(legend, board);
    if (ctx.canAct && v.canSwap) {
      const sw = el('button', 'spx-go alt', 'Swap: take their stone');
      sw.addEventListener('click', () => ctx.send({ type: 'swap' }));
      wrap.append(sw);
    }
    root.append(wrap);
  },
};
