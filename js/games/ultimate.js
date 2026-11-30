// Ultimate Tic-Tac-Toe: nine small boards in a big one. Win a small board with
// three in a row; win the game with three small boards in a row. The square you
// play in decides which small board your opponent must play in next. If that
// board is already decided, they may play anywhere.
import { search, pickWithBook, sloppy } from '../ai/search.js';
import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const MARK = ['X', 'O'];
const book = new Book('ultimate');

function judge(get) {
  for (const l of LINES) {
    const a = get(l[0]);
    if (a !== null && a !== 'draw' && a === get(l[1]) && a === get(l[2])) return { w: a, line: l };
  }
  return null;
}

function play(s, i) {
  const p = s.turn;
  const cells = s.cells.slice(0, i) + p + s.cells.slice(i + 1);
  const bi = Math.floor(i / 9);
  const small = s.small.slice();
  const local = judge((k) => (cells[bi * 9 + k] === '.' ? null : Number(cells[bi * 9 + k])));
  if (local) small[bi] = local.w;
  else if (![...Array(9).keys()].some((k) => cells[bi * 9 + k] === '.')) small[bi] = 'draw';
  const big = judge((k) => small[k]);
  const target = i % 9;
  const next = small[target] === null ? target : -1;
  const n = { ...s, cells, small, last: i, next, history: [...s.history, i], line: big ? big.line : null };
  if (big) return { ...n, winner: p };
  if (!legalOf(n).length) {
    // No moves left: most small boards wins, else a draw.
    const a = small.filter((x) => x === 0).length, b = small.filter((x) => x === 1).length;
    return { ...n, winner: a === b ? 'draw' : a > b ? 0 : 1 };
  }
  return { ...n, turn: 1 - p };
}

function legalOf(s) {
  const out = [];
  const boards = s.next >= 0 ? [s.next] : [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((b) => s.small[b] === null);
  for (const b of boards) for (let k = 0; k < 9; k++) if (s.cells[b * 9 + k] === '.') out.push(b * 9 + k);
  return out;
}
const legal = (s) => (s.winner !== null ? [] : legalOf(s));

const SQUARE = [3, 2, 3, 2, 4, 2, 3, 2, 3];
function lineScore(get, me) {
  let v = 0;
  for (const l of LINES) {
    let m = 0, t = 0, dead = false;
    for (const k of l) { const x = get(k); if (x === me) m++; else if (x === 'draw') dead = true; else if (x !== null) t++; }
    if (dead || (m && t)) continue;
    v += m === 2 ? 8 : m === 1 ? 1 : 0;
    v -= t === 2 ? 8 : t === 1 ? 1 : 0;
  }
  return v;
}

function evaluate(s, seat, smart) {
  const me = String(seat);
  let v = 0;
  for (let b = 0; b < 9; b++) {
    const w = s.small[b];
    if (w === seat) v += 30 * SQUARE[b];
    else if (w === 1 - seat) v -= 30 * SQUARE[b];
    else if (w === null) {
      const get = (k) => { const x = s.cells[b * 9 + k]; return x === '.' ? null : Number(x); };
      v += lineScore(get, seat) * (smart ? SQUARE[b] / 2 : 1);
      if (smart && s.cells[b * 9 + 4] === me) v += 2;
    }
  }
  v += 20 * lineScore((k) => s.small[k], seat);
  // Being free to play anywhere is a big advantage for whoever moves next.
  if (smart && s.next < 0) v += s.turn === seat ? 12 : -12;
  return v;
}

const rules = (smart) => ({
  moves: legal, play, mover: (s) => s.turn, over: (s) => s.winner,
  evaluate: (s, seat) => evaluate(s, seat, smart),
  key: (s) => s.cells + s.next + s.turn,
});

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const ms = legal(s);
  if (level === 'easy') return { cell: sloppy(ms, search(rules(false), s, { depth: 1 }).move, rng, 0.5) };
  if (level === 'normal') return { cell: search(rules(false), s, { depth: 3, timeMs: 500 }).move };
  if (level === 'hard') return { cell: search(rules(false), s, { depth: 5, timeMs: 800 }).move };
  // Super hard: opens in the centre of the centre, searches deeper with a
  // better sense of position, and remembers what has won before.
  if (!s.history.length) return { cell: 40 };
  const res = search(rules(true), s, { depth: 30, timeMs: 900, rootScores: true });
  const key = s.cells + s.next + s.turn;
  return { cell: pickWithBook(res, (m) => book.value(key, String(m)), 25) };
}

export default {
  id: 'ultimate',
  name: 'Ultimate Tic-Tac-Toe',
  icon: '#️⃣',
  blurb: 'Tic-tac-toe inside tic-tac-toe. Your move picks their board.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 650,

  setup(starter) {
    return { cells: '.'.repeat(81), small: Array(9).fill(null), next: -1, turn: starter, first: starter, winner: null, last: null, line: null, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (!legalOf(s).includes(a.cell)) return { error: s.next >= 0 ? 'Play in the highlighted board.' : 'You can\'t play there.' };
    return { state: play(s, a.cell) };
  },

  bot,

  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    for (const i of s.history) {
      steps.push({ key: x.cells + x.next + x.turn, move: String(i), mover: x.turn });
      x = play(x, i);
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => ({ ...s, moves: legal(s) }),

  status(v, me, names) {
    if (v.winner === 'draw') return "It's a draw!";
    if (v.winner !== null) return v.winner === me ? 'You win! 🎉' : `${names[v.winner]} wins`;
    const where = v.next >= 0 ? 'in the lit board' : 'anywhere open';
    return v.turn === me ? `Your turn (${MARK[me]}): play ${where}` : `${names[v.turn]}'s turn (${MARK[v.turn]})`;
  },

  render(root, v, ctx) {
    const big = document.createElement('div');
    big.className = 'ut';
    const ok = new Set(ctx.canAct ? v.moves : []);
    const live = new Set(v.moves.map((i) => Math.floor(i / 9)));
    for (let b = 0; b < 9; b++) {
      const sb = document.createElement('div');
      sb.className = `ut-board${live.has(b) && v.winner === null ? ' live' : ''}${v.line && v.line.includes(b) ? ' win' : ''}`;
      for (let k = 0; k < 9; k++) {
        const i = b * 9 + k;
        const c = document.createElement('button');
        const x = v.cells[i];
        c.className = `ut-cell${x !== '.' ? ' p' + x : ''}${i === v.last ? ' last' : ''}`;
        c.textContent = x === '.' ? '' : MARK[x];
        c.disabled = !ok.has(i);
        c.setAttribute('aria-label', `Board ${b + 1}, square ${k + 1}${x === '.' ? '' : ', ' + MARK[x]}`);
        c.addEventListener('click', () => ctx.send({ cell: i }));
        sb.append(c);
      }
      if (v.small[b] !== null) {
        const o = document.createElement('span');
        o.className = `ut-won ${v.small[b] === 'draw' ? 'draw' : 'p' + v.small[b]}`;
        o.textContent = v.small[b] === 'draw' ? '–' : MARK[v.small[b]];
        sb.append(o);
      }
      big.append(sb);
    }
    root.append(big);
  },
};
