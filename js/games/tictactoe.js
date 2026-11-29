const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const MARK = ['X', 'O'];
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

export default {
  id: 'tictactoe',
  name: 'Tic-Tac-Toe',
  icon: '⨉◯',
  blurb: 'Three in a row. Quick and classic.',
  secret: false,

  setup(starter) {
    return { board: Array(9).fill(null), turn: starter, winner: null, line: null, last: null };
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
    return { state: { board, turn: winner === null ? 1 - player : state.turn, winner, line, last: cell } };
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
