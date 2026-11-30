// An experience book for board games: for each position the computer has
// seen, and each move played from it, how often that move went on to win.
// Built from every finished match on this phone (both sides' moves count, so it
// also learns the winning lines people use against it). Super hard players use
// it to break ties between moves its search rates about equally, and to steer
// away from lines that have lost before.
import { recall, keep } from './memory.js';

const CAP = 6000; // positions kept per game; the least-seen are dropped first

export class Book {
  constructor(id) { this.id = 'book.' + id; }

  get data() { return recall(this.id, () => ({ games: 0, pos: {} })); }

  // { move: { n, w } } for a position key, or null.
  moves(key) { return this.data.pos[key] || null; }

  // How a move has done for the player who made it: a score from -1 (always
  // lost) to +1 (always won), shrunk toward 0 while it has few games behind it.
  value(key, move) {
    const m = this.data.pos[key]?.[move];
    if (!m || !m.n) return 0;
    return ((2 * m.w) / m.n - 1) * (m.n / (m.n + 3));
  }

  // steps: [{ key, move, mover }], result(mover) -> 1 win, 0.5 draw, 0 loss.
  record(steps, result) {
    const d = this.data;
    d.games++;
    for (const { key, move, mover } of steps) {
      const p = (d.pos[key] ||= {});
      const m = (p[move] ||= { n: 0, w: 0 });
      m.n++;
      m.w += result(mover);
    }
    const keys = Object.keys(d.pos);
    if (keys.length > CAP) {
      const size = (k) => Object.values(d.pos[k]).reduce((a, m) => a + m.n, 0);
      keys.sort((a, b) => size(a) - size(b));
      for (const k of keys.slice(0, keys.length - CAP * 0.8)) delete d.pos[k];
    }
    keep(this.id);
  }
}

// Result for `mover` given a winner (seat, 'draw' or array of seats).
export function resultFor(winner) {
  return (mover) => (winner === 'draw' ? 0.5 : (Array.isArray(winner) ? winner.includes(mover) : winner === mover) ? 1 : 0);
}
