// Connect Four: drop discs into a 7-wide, 6-high frame. Four in a row wins.
import { search, pickWithBook, sloppy } from '../ai/search.js';
import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const W = 7, H = 6;
const book = new Book('connect4');
// Columns ordered centre-out: the centre is worth the most.
const ORDER = [3, 2, 4, 1, 5, 0, 6];

// board: string of 42 chars, row 0 is the bottom. '.' empty, '0'/'1' discs.
const at = (b, r, c) => b[r * W + c];
const height = (b, c) => { let r = 0; while (r < H && at(b, r, c) !== '.') r++; return r; };

const LINES = [];
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
    if (cells.every(([y, x]) => y >= 0 && y < H && x >= 0 && x < W)) LINES.push(cells.map(([y, x]) => y * W + x));
  }
}
const LINES_AT = Array.from({ length: W * H }, (_, i) => LINES.filter((l) => l.includes(i)));

function winLine(b, cell) {
  const p = b[cell];
  return LINES_AT[cell].find((l) => l.every((i) => b[i] === p)) || null;
}

function drop(s, col) {
  const r = height(s.board, col);
  const i = r * W + col;
  const p = String(s.turn);
  const board = s.board.slice(0, i) + p + s.board.slice(i + 1);
  const line = winLine(board, i);
  const full = !board.includes('.');
  return {
    ...s, board, last: i, line,
    winner: line ? s.turn : full ? 'draw' : null,
    turn: line || full ? s.turn : 1 - s.turn,
    history: [...s.history, col],
  };
}

const legal = (s) => (s.winner !== null ? [] : ORDER.filter((c) => at(s.board, H - 1, c) === '.'));

// ----- evaluation -----
// Counts open lines of four, and (for stronger players) where threats sit:
// the player who moved first wants threats on odd rows (1, 3, 5 counting from
// the bottom), the other player on even rows. That is the classic
// "zugzwang" rule of Connect Four endgames.
function evaluate(s, seat, parity) {
  const b = s.board;
  const me = String(seat), them = String(1 - seat);
  let v = 0;
  for (const l of LINES) {
    let m = 0, t = 0, empty = -1;
    for (const i of l) { const x = b[i]; if (x === me) m++; else if (x === them) t++; else empty = i; }
    if (m && t) continue;
    if (m) v += m === 3 ? 40 : m === 2 ? 6 : 1;
    if (t) v -= t === 3 ? 44 : t === 2 ? 6 : 1;
    if (parity && (m === 3 || t === 3)) {
      const r = Math.floor(empty / W);
      const below = r === 0 || b[empty - W] !== '.';
      if (!below) {
        const owner = m === 3 ? seat : 1 - seat;
        const odd = r % 2 === 0; // row 0 is "row 1"
        const good = owner === s.first ? odd : !odd;
        if (good) v += m === 3 ? 90 : -90;
      }
    }
  }
  for (let r = 0; r < H; r++) {
    const x = at(b, r, 3);
    if (x === me) v += 4; else if (x === them) v -= 4;
  }
  return v;
}

const rules = (parity) => ({
  moves: legal,
  play: drop,
  mover: (s) => s.turn,
  over: (s) => s.winner,
  evaluate: (s, seat) => evaluate(s, seat, parity),
  key: (s) => s.board + s.turn,
});

// Moves that win now, and moves that stop the opponent winning now.
function urgent(s) {
  const ms = legal(s);
  const win = ms.find((c) => drop(s, c).winner === s.turn);
  if (win !== undefined) return win;
  const them = { ...s, turn: 1 - s.turn };
  const block = ms.find((c) => drop(them, c).winner === them.turn);
  return block;
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const ms = legal(s);
  if (level === 'easy') {
    const u = urgent(s);
    if (u !== undefined && rng() < 0.7) return { col: u };
    return { col: sloppy(ms, search(rules(false), s, { depth: 2 }).move, rng, 0.5) };
  }
  if (level === 'normal') return { col: search(rules(false), s, { depth: 4 }).move };
  if (level === 'hard') return { col: search(rules(false), s, { depth: 7, timeMs: 700 }).move };
  // Super hard: known opening (take the centre), deep search with the
  // odd/even threat rule, and moves that have won before on this phone.
  if (s.history.length === 0) return { col: 3 };
  if (s.history.length === 1 && s.history[0] === 3) return { col: 3 };
  const res = search(rules(true), s, { depth: 42, timeMs: 900, rootScores: true });
  const key = s.board + s.turn;
  return { col: pickWithBook(res, (m) => book.value(key, String(m)), 30) };
}

export default {
  id: 'connect4',
  name: 'Connect Four',
  icon: '🔴',
  blurb: 'Drop discs and line up four in a row.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 650,

  setup(starter) {
    return { board: '.'.repeat(W * H), turn: starter, first: starter, winner: null, line: null, last: null, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    const col = a.col;
    if (!Number.isInteger(col) || col < 0 || col >= W) return { error: 'Bad move.' };
    if (at(s.board, H - 1, col) !== '.') return { error: 'That column is full.' };
    return { state: drop(s, col) };
  },

  bot,

  // Learn from every finished round: which moves from which positions won.
  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    for (const col of s.history) {
      steps.push({ key: x.board + x.turn, move: String(col), mover: x.turn });
      x = drop(x, col);
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => s,

  status(v, me, names) {
    if (v.winner === 'draw') return "It's a draw!";
    if (v.winner !== null) return v.winner === me ? 'Four in a row! You win 🎉' : `${names[v.winner]} wins`;
    return v.turn === me ? 'Your turn: tap a column' : `${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const wrap = document.createElement('div');
    wrap.className = 'dx-board c4';
    for (let c = 0; c < W; c++) {
      const col = document.createElement('button');
      col.className = 'c4-col';
      const full = at(v.board, H - 1, c) !== '.';
      col.disabled = !ctx.canAct || full;
      col.setAttribute('aria-label', `Column ${c + 1}${full ? ', full' : ''}`);
      for (let r = H - 1; r >= 0; r--) {
        const i = r * W + c;
        const cell = document.createElement('span');
        cell.className = 'c4-cell';
        const x = v.board[i];
        if (x !== '.') {
          const d = document.createElement('i');
          d.className = `disc p${x}${i === v.last ? ' drop' : ''}${v.line && v.line.includes(i) ? ' win' : ''}`;
          d.style.setProperty('--fall', H - r);
          cell.append(d);
        }
        col.append(cell);
      }
      col.addEventListener('click', () => ctx.send({ col: c }));
      wrap.append(col);
    }
    root.append(wrap);
  },
};
