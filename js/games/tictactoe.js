const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const MARK = ['X', 'O'];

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
      b.setAttribute('aria-label', `Square ${i + 1}`);
      if (owner !== null) {
        b.textContent = MARK[owner];
        b.classList.add(owner === 0 ? 'p0' : 'p1');
        if (i === v.last) b.classList.add('pop');
      }
      if (v.line && v.line.includes(i)) b.classList.add('win');
      b.disabled = !ctx.canAct || owner !== null || v.winner !== null;
      b.addEventListener('click', () => ctx.send({ cell: i }));
      grid.appendChild(b);
    });
    root.appendChild(grid);
  },
};
