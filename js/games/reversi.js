// Reversi: place a disc so it traps a line of the other colour between your
// new disc and one of yours; the trapped discs flip. If you can't move you
// pass. Most discs when neither player can move wins.
import { search, pickWithBook, sloppy, WIN } from '../ai/search.js';
import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const N = 8;
const book = new Book('reversi');
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

// Classic square weights: corners are gold, the squares next to them are poison
// until the corner is taken.
const WEIGHTS = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5,
  5, -2, 1, 0, 0, 1, -2, 5,
  10, -2, 1, 1, 1, 1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];
const CORNERS = [0, 7, 56, 63];
const X_SQUARES = { 9: 0, 14: 7, 49: 56, 54: 63 };
const C_SQUARES = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };

function flips(b, i, p) {
  if (b[i] !== '.') return null;
  const r0 = Math.floor(i / N), c0 = i % N;
  const out = [];
  for (const [dr, dc] of DIRS) {
    const run = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < N && c >= 0 && c < N && b[r * N + c] === String(1 - p)) { run.push(r * N + c); r += dr; c += dc; }
    if (run.length && r >= 0 && r < N && c >= 0 && c < N && b[r * N + c] === String(p)) out.push(...run);
  }
  return out.length ? out : null;
}

const movesFor = (b, p) => {
  const ms = [];
  for (let i = 0; i < 64; i++) if (b[i] === '.' && flips(b, i, p)) ms.push(i);
  return ms;
};

const count = (b, p) => { let n = 0; for (const x of b) if (x === String(p)) n++; return n; };

function settle(s) {
  // After a move: whose turn is next, or is the game over?
  const next = 1 - s.turn;
  if (movesFor(s.board, next).length) return { ...s, turn: next, passed: false };
  if (movesFor(s.board, s.turn).length) return { ...s, passed: next };
  const a = count(s.board, 0), b = count(s.board, 1);
  return { ...s, winner: a === b ? 'draw' : a > b ? 0 : 1, passed: false };
}

function place(s, i) {
  const f = flips(s.board, i, s.turn);
  const arr = s.board.split('');
  arr[i] = String(s.turn);
  for (const j of f) arr[j] = String(s.turn);
  return settle({ ...s, board: arr.join(''), last: i, flipped: f, history: [...s.history, i] });
}

const legal = (s) => (s.winner !== null ? [] : movesFor(s.board, s.turn));

// ----- evaluation -----
// Hard: square weights, mobility and corners.
// Super hard adds: frontier discs (discs next to empty squares give the
// opponent moves), stable edge discs, and switches to pure disc count when
// solving the last moves exactly.
function evaluate(s, seat, smart) {
  const b = s.board, me = String(seat), them = String(1 - seat);
  let pos = 0;
  for (let i = 0; i < 64; i++) {
    let w = WEIGHTS[i];
    // An X or C square is fine once its corner is taken.
    const corner = X_SQUARES[i] ?? C_SQUARES[i];
    if (corner !== undefined && b[corner] !== '.') w = 4;
    if (b[i] === me) pos += w; else if (b[i] === them) pos -= w;
  }
  const myMoves = movesFor(b, seat).length, theirMoves = movesFor(b, 1 - seat).length;
  const mob = (100 * (myMoves - theirMoves)) / (myMoves + theirMoves + 1);
  let corners = 0;
  for (const c of CORNERS) { if (b[c] === me) corners++; else if (b[c] === them) corners--; }
  let v = pos + 2 * mob + 25 * corners;
  if (smart) {
    let front = 0;
    for (let i = 0; i < 64; i++) {
      if (b[i] === '.') continue;
      const r = Math.floor(i / N), c = i % N;
      const open = DIRS.some(([dr, dc]) => { const y = r + dr, x = c + dc; return y >= 0 && y < N && x >= 0 && x < N && b[y * N + x] === '.'; });
      if (open) front += b[i] === me ? -1 : 1;
    }
    v += 6 * front + 12 * (stableEdges(b, me) - stableEdges(b, them));
  }
  return v;
}

// Discs on an edge that run unbroken from a taken corner can never flip.
function stableEdges(b, p) {
  let n = 0;
  const walk = (start, step) => { for (let k = 0, i = start; k < N && b[i] === p; k++, i += step) n++; };
  if (b[0] === p) { walk(0, 1); walk(0, N); }
  if (b[7] === p) { walk(7, -1); walk(7, N); }
  if (b[56] === p) { walk(56, 1); walk(56, -N); }
  if (b[63] === p) { walk(63, -1); walk(63, -N); }
  return n;
}

const rules = (smart) => ({
  moves: legal,
  play: place,
  mover: (s) => s.turn,
  over: (s) => s.winner,
  evaluate: (s, seat) => evaluate(s, seat, smart),
  key: (s) => s.board + s.turn,
  order: (s, ms) => ms.slice().sort((a, b) => WEIGHTS[b] - WEIGHTS[a]),
});

// Exact endgame: play to the end and count discs.
const solver = {
  ...rules(false),
  over: (s) => (s.winner === null ? null : s.winner),
  evaluate: (s, seat) => count(s.board, seat) - count(s.board, 1 - seat),
};

// Known opening: answer the first move with the perpendicular reply (by square
// index). The first move itself is symmetric, so any is fine.
const OPENINGS = { 19: 34, 26: 34, 37: 29, 44: 29 }; // perpendicular replies

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const ms = legal(s);
  if (ms.length === 1) return { cell: ms[0] };
  if (level === 'easy') {
    const greedy = ms.reduce((a, m) => (flips(s.board, m, s.turn).length > flips(s.board, a, s.turn).length ? m : a));
    return { cell: sloppy(ms, greedy, rng, 0.45) };
  }
  if (level === 'normal') return { cell: search(rules(false), s, { depth: 2 }).move };
  if (level === 'hard') return { cell: search(rules(false), s, { depth: 4, timeMs: 700 }).move };
  // Super hard: opening book, deeper search with stability, exact endgame,
  // and learned results from earlier matches on this phone.
  const open = s.history.length === 1 ? OPENINGS[s.history[0]] : undefined;
  if (open !== undefined && ms.includes(open)) return { cell: open };
  const blanks = s.board.split('').filter((x) => x === '.').length;
  if (blanks <= 10) {
    const res = search(solver, s, { depth: 64, timeMs: 1200 });
    if (res.depth >= blanks || Math.abs(res.score) > WIN / 2) return { cell: res.move };
  }
  const res = search(rules(true), s, { depth: 64, timeMs: 900, rootScores: true });
  const key = s.board + s.turn;
  return { cell: pickWithBook(res, (m) => book.value(key, String(m)), 40) };
}

export default {
  id: 'reversi',
  name: 'Reversi',
  icon: '⚫',
  blurb: 'Trap and flip discs. Most discs at the end wins.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 700,

  setup(starter) {
    const b = '.'.repeat(64).split('');
    b[27] = '1'; b[36] = '1'; b[28] = '0'; b[35] = '0';
    return { board: b.join(''), turn: starter, first: starter, winner: null, last: null, flipped: [], passed: false, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    const i = a.cell;
    if (!Number.isInteger(i) || i < 0 || i >= 64) return { error: 'Bad move.' };
    if (!flips(s.board, i, s.turn)) return { error: 'That square doesn\'t flip anything.' };
    return { state: place(s, i) };
  },

  bot,

  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    for (const i of s.history) {
      steps.push({ key: x.board + x.turn, move: String(i), mover: x.turn });
      x = place(x, i);
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => ({ ...s, counts: [count(s.board, 0), count(s.board, 1)], moves: legal(s) }),

  status(v, me, names) {
    const [a, b] = v.counts;
    if (v.winner === 'draw') return `Draw, ${a}–${b}`;
    if (v.winner !== null) return v.winner === me ? `You win ${Math.max(a, b)}–${Math.min(a, b)} 🎉` : `${names[v.winner]} wins ${Math.max(a, b)}–${Math.min(a, b)}`;
    const pass = v.passed !== false ? `${v.passed === me ? 'You have' : names[v.passed] + ' has'} no move, so passes. ` : '';
    return pass + (v.turn === me ? 'Your turn' : `${names[v.turn]}'s turn`);
  },

  render(root, v, ctx) {
    const wrap = document.createElement('div');
    wrap.className = 'dx-wrap';
    const tally = document.createElement('div');
    tally.className = 'dx-tally';
    tally.innerHTML = `<span class="p0"><i class="disc p0"></i>${v.counts[0]}</span><span class="p1"><i class="disc p1"></i>${v.counts[1]}</span>`;
    const grid = document.createElement('div');
    grid.className = 'dx-board rv';
    for (let i = 0; i < 64; i++) {
      const b = document.createElement('button');
      b.className = 'rv-cell';
      const x = v.board[i];
      if (x !== '.') {
        const d = document.createElement('i');
        d.className = `disc p${x}${i === v.last ? ' drop' : ''}${v.flipped.includes(i) ? ' flip' : ''}`;
        b.append(d);
      }
      const ok = ctx.canAct && v.moves.includes(i);
      if (ok) b.classList.add('ok');
      b.disabled = !ok;
      b.setAttribute('aria-label', `Row ${Math.floor(i / 8) + 1}, column ${(i % 8) + 1}${x === '.' ? '' : x === '0' ? ', dark' : ', light'}`);
      b.addEventListener('click', () => ctx.send({ cell: i }));
      grid.append(b);
    }
    wrap.append(tally, grid);
    root.append(wrap);
  },
};
