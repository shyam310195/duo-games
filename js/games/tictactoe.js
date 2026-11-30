import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const MARK = ['X', 'O'];
const book = new Book('tictactoe');
// Marks are drawn as strokes so the newest one can be "drawn in".
const X_SVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="M24 24 L76 76" /><path pathLength="1" d="M76 24 L24 76" /></svg>';
const O_SVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle pathLength="1" cx="50" cy="50" r="28" /></svg>';

function judge(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((v) => v !== null)) return { winner: 'draw', line: null };
  return { winner: null, line: null };
}

// ----- computer player -----
// Perfect play is easy to compute for 3×3: minimax over every position.
const memo = new Map();
function solve(board, p) {
  const key = board.map((x) => (x === null ? '.' : x)).join('') + p;
  if (memo.has(key)) return memo.get(key);
  const { winner } = judge(board);
  let v;
  if (winner !== null) v = winner === 'draw' ? 0 : winner === p ? 10 : -10;
  else {
    v = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] !== null) continue;
      const b = board.slice(); b[i] = p;
      const r = judge(b).winner;
      const x = r === p ? 10 - b.filter((y) => y !== null).length / 10 : r === 'draw' ? 0 : -solve(b, 1 - p) * 0.99;
      if (x > v) v = x;
    }
  }
  memo.set(key, v);
  return v;
}
const scoreMove = (board, p, i) => {
  const b = board.slice(); b[i] = p;
  const r = judge(b).winner;
  return r === p ? 10 : r === 'draw' ? 0 : -solve(b, 1 - p) * 0.99;
};
const free = (board) => board.map((x, i) => (x === null ? i : -1)).filter((i) => i >= 0);
const keyOf = (board, p) => board.map((x) => (x === null ? '.' : x)).join('') + p;

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const open = free(s.board);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const winNow = open.filter((i) => scoreMove(s.board, seat, i) === 10);
  const blockNow = open.filter((i) => { const b = s.board.slice(); b[i] = 1 - seat; return judge(b).winner === 1 - seat; });
  if (level === 'easy') {
    if (winNow.length && rng() < 0.6) return { cell: winNow[0] };
    if (blockNow.length && rng() < 0.4) return { cell: blockNow[0] };
    return { cell: pick(open) };
  }
  if (level === 'normal') {
    if (winNow.length) return { cell: winNow[0] };
    if (blockNow.length) return { cell: blockNow[0] };
    if (s.board[4] === null && rng() < 0.6) return { cell: 4 };
    return { cell: pick(open) };
  }
  const scored = open.map((i) => [i, scoreMove(s.board, seat, i)]);
  const top = Math.max(...scored.map((x) => x[1]));
  const best = scored.filter((x) => x[1] >= top - 1e-9).map((x) => x[0]);
  if (level === 'hard') return { cell: pick(best) };
  // Super hard: never loses, and among equally safe moves picks the one that
  // leaves the opponent the most ways to go wrong, plus what has beaten
  // people on this phone before.
  const traps = (i) => {
    const b = s.board.slice(); b[i] = seat;
    if (judge(b).winner !== null) return 0;
    const replies = free(b);
    return replies.filter((j) => scoreMove(b, 1 - seat, j) < -1).length / replies.length;
  };
  const key = keyOf(s.board, seat);
  const val = (i) => traps(i) + 0.5 * book.value(key, String(i)) + (i === 4 ? 0.05 : [0, 2, 6, 8].includes(i) ? 0.03 : 0) + rng() * 0.01;
  return { cell: best.reduce((a, i) => (val(i) > val(a) ? i : a)) };
}

export default {
  id: 'tictactoe',
  name: 'Tic-Tac-Toe',
  icon: '⨉◯',
  blurb: 'Three in a row. Quick and classic.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 600,
  bot,

  learn(st) {
    const board = Array(9).fill(null);
    let p = st.first ?? 0;
    const steps = [];
    for (const i of st.moves || []) {
      steps.push({ key: keyOf(board, p), move: String(i), mover: p });
      board[i] = p;
      p = 1 - p;
    }
    book.record(steps, resultFor(st.winner));
  },

  setup(starter) {
    return { board: Array(9).fill(null), turn: starter, first: starter, winner: null, line: null, last: null, moves: [] };
  },

  act(state, player, action) {
    if (state.winner !== null) return { error: 'The round is over.' };
    if (player !== state.turn) return { error: 'Not your turn.' };
    const cell = action && action.cell;
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) return { error: 'Bad move.' };
    if (state.board[cell] !== null) return { error: 'That square is taken.' };
    const board = state.board.slice();
    board[cell] = player;
    const { winner, line } = judge(board);
    return { state: { ...state, board, turn: winner === null ? 1 - player : state.turn, winner, line, last: cell, moves: [...(state.moves || []), cell] } };
  },

  view(state) {
    return state;
  },

  status(v, me, names) {
    if (v.winner === 'draw') return "It's a draw!";
    if (v.winner !== null) return v.winner === me ? 'You win! 🎉' : `${names[v.winner]} wins`;
    return v.turn === me ? `Your turn (${MARK[me]})` : `${names[v.turn]}'s turn (${MARK[v.turn]})`;
  },

  render(root, v, ctx) {
    const grid = document.createElement('div');
    grid.className = 'ttt';
    v.board.forEach((owner, i) => {
      const b = document.createElement('button');
      b.className = 'ttt-cell';
      b.setAttribute('aria-label', owner === null ? `Square ${i + 1}, empty` : `Square ${i + 1}, ${MARK[owner]}`);
      if (owner !== null) {
        b.innerHTML = owner === 0 ? X_SVG : O_SVG;
        b.classList.add(owner === 0 ? 'p0' : 'p1');
        if (i === v.last) b.classList.add('draw');
      }
      if (v.line && v.line.includes(i)) b.classList.add('win');
      b.disabled = !ctx.canAct || owner !== null || v.winner !== null;
      b.addEventListener('click', () => ctx.send({ cell: i }));
      grid.appendChild(b);
    });
    if (v.line) {
      // Strike through the winning three.
      const at = (i) => [(i % 3) + 0.5, Math.floor(i / 3) + 0.5];
      const [a, c] = [at(v.line[0]), at(v.line[2])];
      const ext = (p, q) => p + (p - q) * 0.12;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 3 3');
      svg.setAttribute('class', 'ttt-line');
      svg.innerHTML = `<line x1="${ext(a[0], c[0])}" y1="${ext(a[1], c[1])}" x2="${ext(c[0], a[0])}" y2="${ext(c[1], a[1])}" pathLength="1" />`;
      grid.appendChild(svg);
    }
    root.appendChild(grid);
  },
};
