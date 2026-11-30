// Mancala (Kalah rules): six pits a side and a store at each end, 4 seeds per
// pit. Pick up a pit on your side and sow the seeds one by one anticlockwise,
// skipping the other player's store. Last seed in your store: go again. Last
// seed in an empty pit of yours, opposite a pit with seeds: capture both.
// When one side is empty the game ends; the other side's seeds go to its owner.
import { search, pickWithBook, sloppy } from '../ai/search.js';
import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const SEEDS = 4;
const book = new Book('mancala');
const store = (p) => (p === 0 ? 6 : 13);
const pits = (p) => (p === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);
const owner = (i) => (i < 7 ? 0 : 1);

function sow(s, pit) {
  const b = s.pits.slice();
  const p = s.turn;
  let n = b[pit];
  b[pit] = 0;
  let i = pit;
  const path = [];
  while (n > 0) {
    i = (i + 1) % 14;
    if (i === store(1 - p)) continue;
    b[i]++; n--; path.push(i);
  }
  let captured = 0;
  if (i !== store(p) && owner(i) === p && b[i] === 1 && b[12 - i] > 0) {
    captured = b[12 - i] + 1;
    b[store(p)] += captured;
    b[i] = 0; b[12 - i] = 0;
  }
  let turn = i === store(p) ? p : 1 - p;
  let winner = null;
  const sideEmpty = (q) => pits(q).every((j) => b[j] === 0);
  if (sideEmpty(0) || sideEmpty(1)) {
    for (const q of [0, 1]) for (const j of pits(q)) { b[store(q)] += b[j]; b[j] = 0; }
    winner = b[6] === b[13] ? 'draw' : b[6] > b[13] ? 0 : 1;
  }
  return {
    ...s, pits: b, turn: winner === null ? turn : s.turn, winner,
    last: { pit, path, captured, again: winner === null && turn === p }, history: [...s.history, pit],
  };
}

const legal = (s) => (s.winner !== null ? [] : pits(s.turn).filter((i) => s.pits[i] > 0));

// Store difference, plus a little for seeds still on your side and for pits
// that would land exactly in your store (a free move).
function evaluate(s, seat, smart) {
  const b = s.pits;
  let v = 10 * (b[store(seat)] - b[store(1 - seat)]);
  if (smart) {
    const side = (q) => pits(q).reduce((a, j) => a + b[j], 0);
    v += 2 * (side(seat) - side(1 - seat));
    const free = (q) => pits(q).filter((j) => b[j] > 0 && b[j] === store(q) - j).length;
    v += 4 * (free(seat) - free(1 - seat));
    // Empty pits of ours facing a full pit are capture chances.
    for (const j of pits(seat)) if (b[j] === 0 && b[12 - j] > 2) v += 1;
  }
  return v;
}

const rules = (smart) => ({
  moves: legal,
  play: sow,
  mover: (s) => s.turn,
  over: (s) => s.winner,
  evaluate: (s, seat) => evaluate(s, seat, smart),
  key: (s) => s.pits.join(',') + '|' + s.turn,
  order: (s, ms) => ms.slice().sort((a, b) => (s.pits[b] === store(s.turn) - b) - (s.pits[a] === store(s.turn) - a) || b - a),
});

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const ms = legal(s);
  if (level === 'easy') return { pit: sloppy(ms, search(rules(false), s, { depth: 1 }).move, rng, 0.5) };
  if (level === 'normal') return { pit: search(rules(false), s, { depth: 3 }).move };
  if (level === 'hard') return { pit: search(rules(false), s, { depth: 7, timeMs: 700 }).move };
  // Super hard: the classic opening (the pit four from the store lands in the
  // store for a free move, then empty the pit next to the store), deep search,
  // and what it has learned on this phone.
  if (s.history.length === 0) return { pit: pits(seat)[2] };
  if (s.history.length === 1 && s.history[0] === pits(seat)[2] && s.turn === seat) return { pit: pits(seat)[5] };
  const res = search(rules(true), s, { depth: 40, timeMs: 900, rootScores: true });
  const key = s.pits.join(',') + '|' + s.turn;
  return { pit: pickWithBook(res, (m) => book.value(key, String(m)), 25) };
}

export default {
  id: 'mancala',
  name: 'Mancala',
  icon: '🥣',
  blurb: 'Sow seeds round the board and fill your store.',
  secret: false,
  setups: VERSUS,
  botDelay: (s) => (s.last && s.last.again ? 900 : 700),

  setup(starter) {
    const b = Array(14).fill(SEEDS);
    b[6] = 0; b[13] = 0;
    return { pits: b, turn: starter, first: starter, winner: null, last: null, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    const i = a.pit;
    if (!pits(player).includes(i)) return { error: 'Pick a pit on your side.' };
    if (!s.pits[i]) return { error: 'That pit is empty.' };
    return { state: sow(s, i) };
  },

  bot,

  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    for (const i of s.history) {
      steps.push({ key: x.pits.join(',') + '|' + x.turn, move: String(i), mover: x.turn });
      x = sow(x, i);
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => s,

  status(v, me, names) {
    const [a, b] = [v.pits[6], v.pits[13]];
    if (v.winner === 'draw') return `Draw, ${a}–${b}`;
    if (v.winner !== null) return v.winner === me ? `You win ${Math.max(a, b)}–${Math.min(a, b)} 🎉` : `${names[v.winner]} wins ${Math.max(a, b)}–${Math.min(a, b)}`;
    const extra = v.last && v.last.again ? 'Landed in the store: go again! ' : v.last && v.last.captured ? `Captured ${v.last.captured}! ` : '';
    return v.turn === me ? `${v.last && v.last.again ? 'Go again!' : 'Your turn'}: pick a pit on your side` : `${extra}${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const me = ctx.me === 1 ? 1 : 0;
    const them = 1 - me;
    const wrap = document.createElement('div');
    wrap.className = 'dx-board mc';
    const fresh = new Set(v.last ? v.last.path : []);
    const pitEl = (i, mine) => {
      const b = document.createElement('button');
      b.className = `mc-pit ${mine ? 'mine' : ''}${fresh.has(i) ? ' fresh' : ''}${v.last && v.last.pit === i ? ' from' : ''}`;
      b.append(seedsEl(v.pits[i]));
      const n = document.createElement('b');
      n.textContent = v.pits[i];
      b.append(n);
      const ok = mine && ctx.canAct && v.pits[i] > 0;
      b.disabled = !ok;
      if (ok) b.classList.add('ok');
      b.setAttribute('aria-label', `${mine ? 'Your' : 'Their'} pit with ${v.pits[i]} seeds`);
      b.addEventListener('click', () => ctx.send({ pit: i }));
      return b;
    };
    const storeEl = (q) => {
      const d = document.createElement('div');
      d.className = `mc-store ${q === me ? 'mine' : ''}`;
      d.append(seedsEl(v.pits[store(q)]));
      const n = document.createElement('b');
      n.textContent = v.pits[store(q)];
      d.append(n);
      d.setAttribute('aria-label', `${q === me ? 'Your' : 'Their'} store: ${v.pits[store(q)]}`);
      return d;
    };
    const top = document.createElement('div');
    top.className = 'mc-row top';
    pits(them).slice().reverse().forEach((i) => top.append(pitEl(i, false)));
    const bottom = document.createElement('div');
    bottom.className = 'mc-row bottom';
    pits(me).forEach((i) => bottom.append(pitEl(i, true)));
    wrap.append(storeEl(them), top, bottom, storeEl(me));
    root.append(wrap);
    const hint = document.createElement('p');
    hint.className = 'muted small center';
    hint.textContent = 'Your pits are along the bottom; your store is on the right. Seeds travel anticlockwise.';
    root.append(hint);
  },
};

function seedsEl(n) {
  const box = document.createElement('span');
  box.className = 'seeds';
  for (let k = 0; k < Math.min(n, 18); k++) {
    const i = document.createElement('i');
    // Spread seeds in a sunflower pattern from the middle.
    const a = (k * 137.5 * Math.PI) / 180, r = Math.sqrt((k + 0.5) / 18) * 42;
    i.style.left = `${50 + r * Math.cos(a)}%`;
    i.style.top = `${50 + r * Math.sin(a)}%`;
    box.append(i);
  }
  return box;
}
