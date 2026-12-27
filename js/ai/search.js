// Game-tree search for two-player games with no hidden information
// (Connect Four, Reversi, Mancala, Dots and Boxes, the tic-tac-toe family).
//
// Negamax with alpha-beta pruning, iterative deepening, a transposition table
// and move ordering from the previous iteration. Games where a player can move
// twice in a row (Mancala, Dots and Boxes) are handled: the sign only flips
// when the player to move changes.
//
// g = {
//   moves(s) -> [move]           legal moves ([] when the game is over)
//   play(s, move) -> s'           new state (must not mutate s)
//   mover(s) -> seat              who moves in s
//   over(s) -> null | seat | 'draw'
//   evaluate(s, seat) -> number   heuristic, positive = good for seat
//   key?(s) -> string             position key for the transposition table
//   order?(s, moves) -> moves     cheap move ordering
// }

export const WIN = 1e6;

// Thinking time is multiplied by this (tests turn it down to run quickly).
let pace = 1;
export function setThinkTime(x) { pace = x; }
// Milliseconds a computer may think, scaled the same way (for games with their own search).
export const thinkMs = (ms) => ms * pace;

export function search(g, root, { depth = 4, timeMs = 0, rootScores = false } = {}) {
  const me = g.mover(root);
  const t0 = Date.now();
  const deadline = timeMs ? t0 + timeMs * pace : Infinity;
  const tt = new Map();
  let nodes = 0;
  let stopped = false;

  function node(s, d, alpha, beta, ply) {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) stopped = true;
    if (stopped) return 0;
    const seat = g.mover(s);
    const end = g.over(s);
    if (end !== null) return end === 'draw' ? 0 : end === seat ? WIN - ply : -(WIN - ply);
    if (d <= 0) return g.evaluate(s, seat);
    const k = g.key ? g.key(s) : null;
    let first = null;
    if (k !== null) {
      const e = tt.get(k);
      if (e) {
        if (e.d >= d) {
          if (e.f === 0) return e.v;
          if (e.f < 0 && e.v <= alpha) return e.v;
          if (e.f > 0 && e.v >= beta) return e.v;
        }
        first = e.m;
      }
    }
    let ms = g.moves(s);
    if (g.order) ms = g.order(s, ms);
    if (first !== null) {
      const i = ms.indexOf(first);
      if (i > 0) ms = [first, ...ms.slice(0, i), ...ms.slice(i + 1)];
    }
    const a0 = alpha;
    let best = -Infinity, bestM = ms[0];
    for (const m of ms) {
      const n = g.play(s, m);
      const same = g.mover(n) === seat;
      const v = same ? node(n, d - 1, alpha, beta, ply + 1) : -node(n, d - 1, -beta, -alpha, ply + 1);
      if (stopped) return 0;
      if (v > best) { best = v; bestM = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    if (k !== null) tt.set(k, { d, v: best, m: bestM, f: best <= a0 ? -1 : best >= beta ? 1 : 0 });
    return best;
  }

  let moves = g.moves(root);
  if (g.order) moves = g.order(root, moves);
  let result = { move: moves[0], score: 0, depth: 0, scores: null };
  if (moves.length <= 1) return { ...result, scores: moves.length ? [[moves[0], 0]] : [] };
  for (let d = 1; d <= depth; d++) {
    const scores = [];
    let alpha = -Infinity;
    for (const m of moves) {
      const n = g.play(root, m);
      const same = g.mover(n) === me;
      // With rootScores every move gets an exact score (needed to compare
      // near-equal moves), otherwise a null window prunes the rest.
      const lo = rootScores ? -Infinity : alpha;
      const v = same ? node(n, d - 1, lo, Infinity, 1) : -node(n, d - 1, -Infinity, -lo, 1);
      if (stopped) break;
      scores.push([m, v]);
      if (v > alpha) alpha = v;
    }
    if (stopped) break;
    scores.sort((a, b) => b[1] - a[1]);
    moves = scores.map((x) => x[0]);
    result = { move: scores[0][0], score: scores[0][1], depth: d, scores };
    if (Math.abs(scores[0][1]) > WIN / 2) break; // forced result found
    if (Date.now() > deadline) break;
  }
  result.nodes = nodes;
  return result;
}

// Pick among root moves: search score plus the learned book value, so moves
// that have won before are preferred when the search can't tell them apart.
// Proven wins/losses always decide.
export function pickWithBook(res, bookValue, weight) {
  if (!res.scores || res.scores.length < 2) return res.move;
  const top = res.scores[0][1];
  if (Math.abs(top) > WIN / 2) return res.move;
  let best = res.move, bestV = -Infinity;
  for (const [m, v] of res.scores) {
    if (Math.abs(v) > WIN / 2) continue;
    const adj = v + weight * bookValue(m);
    if (adj > bestV) { bestV = adj; best = m; }
  }
  return best;
}

// Easy players: usually the search move, sometimes a random one.
export function sloppy(moves, good, rng, chance) {
  return rng() < chance ? moves[Math.floor(rng() * moves.length)] : good;
}
