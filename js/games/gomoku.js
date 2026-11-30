// Five in a Row (a tic-tac-toe variant, also called gomoku): take turns placing
// stones on an 11×11 board. Five or more in a line, any direction, wins.
import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const N = 11;
const book = new Book('gomoku');
const WINDOWS = [];
for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [0, 1, 2, 3, 4].map((k) => [r + dr * k, c + dc * k]);
    if (cells.every(([y, x]) => y >= 0 && y < N && x >= 0 && x < N)) WINDOWS.push(cells.map(([y, x]) => y * N + x));
  }
}
const WIN_AT = Array.from({ length: N * N }, (_, i) => WINDOWS.filter((w) => w.includes(i)));

function place(s, i) {
  const p = String(s.turn);
  const board = s.board.slice(0, i) + p + s.board.slice(i + 1);
  const line = WIN_AT[i].find((w) => w.every((j) => board[j] === p)) || null;
  const full = !board.includes('.');
  return {
    ...s, board, last: i, line, winner: line ? s.turn : full ? 'draw' : null,
    turn: line || full ? s.turn : 1 - s.turn, history: [...s.history, i],
  };
}

// Empty squares near existing stones (or the centre on an empty board).
function candidates(b) {
  const out = [];
  let any = false;
  for (let i = 0; i < N * N; i++) {
    if (b[i] !== '.') { any = true; continue; }
    const r = Math.floor(i / N), c = i % N;
    let near = false;
    for (let dr = -2; dr <= 2 && !near; dr++) for (let dc = -2; dc <= 2 && !near; dc++) {
      const y = r + dr, x = c + dc;
      if ((dr || dc) && y >= 0 && y < N && x >= 0 && x < N && b[y * N + x] !== '.') near = true;
    }
    if (near) out.push(i);
  }
  return any ? out : [Math.floor((N * N) / 2)];
}

const SCORE = [0, 1, 12, 150, 4000, 1e6];

// How much a stone at i would add for `p` (attack) and take from the other (defence).
function cellValue(b, i, p) {
  const me = String(p), them = String(1 - p);
  let att = 0, def = 0;
  for (const w of WIN_AT[i]) {
    let m = 0, t = 0;
    for (const j of w) { if (b[j] === me) m++; else if (b[j] === them) t++; }
    if (!t) att += SCORE[m + 1] - SCORE[m];
    if (!m) def += SCORE[t + 1] - SCORE[t];
  }
  return { att, def };
}

function evaluate(s, seat) {
  const me = String(seat), them = String(1 - seat);
  let v = 0;
  for (const w of WINDOWS) {
    let m = 0, t = 0;
    for (const j of w) { const x = s.board[j]; if (x === me) m++; else if (x === them) t++; }
    if (m && !t) v += SCORE[m];
    else if (t && !m) v -= SCORE[t] * 1.2;
  }
  return v;
}

// Victory by continuous fours: keep making fours the opponent must block,
// until one can't be blocked. Classic gomoku tactic.
function vcf(s, seat, depth) {
  if (depth <= 0) return null;
  const me = String(seat);
  for (const i of candidates(s.board)) {
    const n = place(s, i);
    if (n.winner === seat) return i;
    // Does this make a four (one move from five)?
    const fours = WIN_AT[i].filter((w) => w.filter((j) => n.board[j] === me).length === 4 && w.some((j) => n.board[j] === '.'));
    if (!fours.length) continue;
    const blocks = new Set(fours.map((w) => w.find((j) => n.board[j] === '.')));
    if (blocks.size >= 2) return i; // two fours at once: can't block both
    const [blk] = blocks;
    const after = place(n, blk);
    if (after.winner !== null) continue;
    if (vcf(after, seat, depth - 1) !== null) return i;
  }
  return null;
}

// Open threes: a stone at i makes .XXX. (in a 6-square line with both
// ends empty) for p. Returns the squares that would stop it.
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
function openThreeBlocks(b, i, p) {
  const me = String(p);
  const r0 = Math.floor(i / N), c0 = i % N;
  const blocks = new Set();
  for (const [dr, dc] of DIRS) {
    for (let k = -5; k <= 0; k++) {
      const cells = [];
      for (let t = 0; t < 6; t++) {
        const y = r0 + dr * (k + t), x = c0 + dc * (k + t);
        if (y < 0 || y >= N || x < 0 || x >= N) break;
        cells.push(y * N + x);
      }
      if (cells.length < 6 || !cells.includes(i)) continue;
      const inner = cells.slice(1, 5);
      if (b[cells[0]] !== '.' || b[cells[5]] !== '.') continue;
      const mine = inner.filter((j) => b[j] === me).length;
      const empty = inner.filter((j) => b[j] === '.');
      if (mine === 3 && empty.length === 1) { blocks.add(cells[0]); blocks.add(cells[5]); blocks.add(empty[0]); }
    }
  }
  return [...blocks];
}

// Victory by continuous threats: fours (one reply) and open threes (every
// defence must fail). A deeper version of the fours-only search.
function vct(s, seat, depth, deadline) {
  if (depth <= 0 || Date.now() > deadline) return null;
  const f = vcf(s, seat, 4);
  if (f !== null) return f;
  for (const i of candidates(s.board)) {
    const n = place(s, i);
    if (n.winner === seat) return i;
    const blocks = openThreeBlocks(n.board, i, seat);
    if (!blocks.length) continue;
    // The other player may also answer with a four of their own; skip those lines.
    if (vcf(n, 1 - seat, 1) !== null) continue;
    let all = true;
    for (const d of blocks) {
      const m = place(n, d);
      if (m.winner !== null || vct(m, seat, depth - 1, deadline) === null) { all = false; break; }
    }
    if (all) return i;
  }
  return null;
}

const greedy = (s, def) => candidates(s.board)
  .map((i) => { const { att, def: d } = cellValue(s.board, i, s.turn); return [i, att + d * def]; })
  .sort((a, b) => b[1] - a[1]);

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const g = greedy(s, 0.9);
  if (level === 'easy') {
    const win = g.find(([i]) => place(s, i).winner === seat);
    if (win) return { cell: win[0] };
    return { cell: g[Math.min(g.length - 1, Math.floor(rng() * 5))][0] };
  }
  if (level === 'normal') {
    const top = greedy(s, 0.6);
    return { cell: top[rng() < 0.25 && top.length > 1 ? 1 : 0][0] };
  }
  // Hard: look for a forced win by fours, otherwise the best attack/defence square.
  const mine = vcf(s, seat, level === 'hard' ? 3 : 8) ?? (level === 'superhard' ? vct(s, seat, 3, Date.now() + 500) : null);
  if (mine !== null) return { cell: mine };
  if (level === 'hard') return { cell: g[0][0] };
  // Super hard: also check every good move against the opponent's forced
  // wins, and use what has won before on this phone to choose between equals.
  const key = s.board + s.turn;
  let best = g[0][0], bv = -Infinity;
  for (const [i, v] of g.slice(0, 10)) {
    const n = place(s, i);
    if (n.winner === seat) return { cell: i };
    const theirs = vcf(n, 1 - seat, 5) ?? vct(n, 1 - seat, 2, Date.now() + 40);
    const score = (theirs !== null ? -1e7 : 0) + v + 300 * book.value(key, String(i));
    if (score > bv) { bv = score; best = i; }
  }
  return { cell: best };
}

export default {
  id: 'gomoku',
  name: 'Five in a Row',
  icon: '⚪',
  blurb: 'Tic-tac-toe on a big board: get five in a line.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 600,

  setup(starter) {
    return { board: '.'.repeat(N * N), turn: starter, first: starter, winner: null, last: null, line: null, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    const i = a.cell;
    if (!Number.isInteger(i) || i < 0 || i >= N * N) return { error: 'Bad move.' };
    if (s.board[i] !== '.') return { error: 'That point is taken.' };
    return { state: place(s, i) };
  },

  bot,

  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    for (const i of s.history.slice(0, 16)) { // openings matter most; keep the book small
      steps.push({ key: x.board + x.turn, move: String(i), mover: x.turn });
      x = place(x, i);
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => s,

  status(v, me, names) {
    if (v.winner === 'draw') return "It's a draw!";
    if (v.winner !== null) return v.winner === me ? 'Five in a row! You win 🎉' : `${names[v.winner]} wins`;
    return v.turn === me ? 'Your turn' : `${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const g = document.createElement('div');
    g.className = 'dx-board gm';
    g.style.setProperty('--n', N);
    for (let i = 0; i < N * N; i++) {
      const b = document.createElement('button');
      const x = v.board[i];
      b.className = `gm-pt${i === v.last ? ' last' : ''}${v.line && v.line.includes(i) ? ' win' : ''}`;
      if (x !== '.') { const d = document.createElement('i'); d.className = `stone p${x}`; b.append(d); }
      b.disabled = !ctx.canAct || x !== '.';
      b.setAttribute('aria-label', `Row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}${x === '.' ? '' : x === '0' ? ', dark' : ', light'}`);
      b.addEventListener('click', () => ctx.send({ cell: i }));
      g.append(b);
    }
    root.append(g);
  },
};
