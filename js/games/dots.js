// Dots and Boxes on a 5×5 grid of dots (16 boxes). Take turns drawing a line
// between two neighbouring dots. Close the fourth side of a box to claim it and
// draw again. Most boxes wins.
import { Book, resultFor } from '../ai/book.js';
import { VERSUS } from '../ai/setups.js';

const R = 4, C = 4;              // boxes
const HN = (R + 1) * C;          // horizontal lines
const NL = HN + R * (C + 1);     // all lines
const book = new Book('dots');

const hLine = (r, c) => r * C + c;
const vLine = (r, c) => HN + r * (C + 1) + c;
const SIDES = [];                // the 4 lines of each box
for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) SIDES.push([hLine(r, c), hLine(r + 1, c), vLine(r, c), vLine(r, c + 1)]);
const BOXES_OF = Array.from({ length: NL }, (_, l) => SIDES.map((s, b) => (s.includes(l) ? b : -1)).filter((b) => b >= 0));

const missing = (lines, b) => SIDES[b].filter((l) => lines[l] === '0');

function draw(s, l) {
  const lines = s.lines.slice(0, l) + '1' + s.lines.slice(l + 1);
  const boxes = s.boxes.slice();
  let got = 0;
  for (const b of BOXES_OF[l]) if (missing(lines, b).length === 0) { boxes[b] = s.turn; got++; }
  const done = !lines.includes('0');
  let winner = null;
  if (done) {
    const a = boxes.filter((x) => x === 0).length, z = boxes.filter((x) => x === 1).length;
    winner = a === z ? 'draw' : a > z ? 0 : 1;
  }
  return {
    ...s, lines, boxes, winner, last: l, got,
    turn: got || done ? s.turn : 1 - s.turn,
    history: [...s.history, l],
  };
}

const legal = (s) => { const ms = []; for (let l = 0; l < NL; l++) if (s.lines[l] === '0') ms.push(l); return ms; };
// Lines that complete a box right now.
const takes = (lines) => legal({ lines }).filter((l) => BOXES_OF[l].some((b) => missing(lines, b).length === 1));
// Lines that don't give the opponent a box (no box ends up with 3 sides).
const safe = (lines) => legal({ lines }).filter((l) => BOXES_OF[l].every((b) => missing(lines, b).length !== 2));

// ----- the endgame, as chains and loops -----
// Once no safe line is left, the open boxes form chains (open at both ends)
// and loops. Whoever must move opens one; the other takes it, and on a long
// chain may decline the last two boxes ("double-dealing") to make the opener
// move again. f() is the best margin for the player who must open next.
function components(lines, boxes) {
  const seen = new Set();
  const out = [];
  for (let b = 0; b < R * C; b++) {
    if (boxes[b] !== null || seen.has(b)) continue;
    const stack = [b];
    seen.add(b);
    let size = 0, ends = 0;
    const set = new Set([b]);
    while (stack.length) {
      const x = stack.pop();
      size++;
      set.add(x);
      for (const l of missing(lines, x)) {
        const nb = BOXES_OF[l].find((y) => y !== x);
        if (nb === undefined) ends++;
        else if (!seen.has(nb)) { seen.add(nb); stack.push(nb); }
      }
    }
    out.push({ size, loop: ends === 0 && size >= 4, set });
  }
  return out;
}

const fMemo = new Map();
export function controlValue(comps) {
  if (!comps.length) return 0;
  const key = comps.map((c) => (c.loop ? 'L' : 'C') + c.size).sort().join();
  if (fMemo.has(key)) return fMemo.get(key);
  let best = -Infinity;
  comps.forEach((c, i) => {
    const rest = comps.filter((_, j) => j !== i);
    const fr = controlValue(rest);
    let resp = c.size + fr;                                  // take all, then open the next
    if (!c.loop && c.size >= 3) resp = Math.max(resp, c.size - 4 - fr); // keep control
    if (c.loop) resp = Math.max(resp, c.size - 8 - fr);
    best = Math.max(best, -resp);
  });
  fMemo.set(key, best);
  return best;
}

// The double-dealing move: with exactly two boxes left in the chain being
// taken, draw the far line instead, leaving both boxes to the opponent.
function doubleDeal(lines, boxes) {
  const caps = [];
  for (let b = 0; b < R * C; b++) if (boxes[b] === null && missing(lines, b).length === 1) caps.push(b);
  if (caps.length !== 1) return null;
  const a = caps[0];
  const [x] = missing(lines, a);
  const bnb = BOXES_OF[x].find((y) => y !== a);
  if (bnb === undefined || missing(lines, bnb).length !== 2) return null;
  const y = missing(lines, bnb).find((l) => l !== x);
  const beyond = BOXES_OF[y].find((z) => z !== bnb);
  if (beyond !== undefined && missing(lines, beyond).length <= 2) return null; // chain goes on
  return y;
}

// Greedy capture: how many boxes, and the lines after taking them all.
function takeAll(lines, boxes, seat) {
  let s = { lines, boxes: boxes.slice(), turn: seat, history: [] };
  let n = 0;
  for (;;) {
    const t = takes(s.lines);
    if (!t.length) break;
    const before = s.boxes.filter((b) => b !== null).length;
    s = draw(s, t[0]);
    n += s.boxes.filter((b) => b !== null).length - before;
  }
  return { n, lines: s.lines, boxes: s.boxes };
}

function superMove(s, seat, rng) {
  const t = takes(s.lines);
  const sf = safe(s.lines);
  if (t.length) {
    // Taking: grab everything, unless declining the last two keeps control
    // of a better endgame.
    const all = takeAll(s.lines, s.boxes, seat);
    if (!safe(all.lines).length && all.lines.includes('0')) {
      const fr = controlValue(components(all.lines, all.boxes));
      const dd = doubleDeal(s.lines, s.boxes);
      if (dd !== null && fr < -2 && !takeAfter(s, dd)) return dd;
    }
    return t[0];
  }
  if (sf.length) {
    // Few safe lines left: search them to land on the right side of the
    // chain parity (the "long chain rule").
    if (sf.length <= 14) {
      try { return safeSearch(s).move; } catch { /* too many lines left to search in time */ }
    }
    const key = s.lines + s.turn;
    const scored = sf.map((l) => [l, book.value(key, String(l)) + rng() * 0.05]);
    scored.sort((a, b) => b[1] - a[1]);
    return scored[0][0];
  }
  // Must open something. Try every line: see how many boxes the other
  // player can then take, and what the rest is worth to whoever opens next
  // (they may also keep control by declining the last two).
  let best = null, bestV = Infinity;
  for (const l of legal(s)) {
    const n0 = draw({ ...s, history: [] }, l);
    const taken = takeAll(n0.lines, n0.boxes, 1 - seat);
    const fr = taken.lines.includes('0') ? controlValue(components(taken.lines, taken.boxes)) : 0;
    let resp = taken.n + fr;
    if (taken.n >= 3) resp = Math.max(resp, taken.n - 4 - fr);
    // Prefer the middle of a two-box chain (no double-dealing possible).
    const v = resp - (taken.n === 2 && BOXES_OF[l].filter((x) => s.boxes[x] === null).length === 2 ? 0.5 : 0);
    if (v < bestV) { bestV = v; best = l; }
  }
  return best ?? legal(s)[0];
}

const takeAfter = (s, l) => draw({ ...s, history: [] }, l).got > 0;

// Search over the remaining safe lines; the leaf value is boxes so far plus the
// endgame value for whoever has to open the first chain.
function safeSearch(s, budgetMs = 700) {
  const memo = new Map();
  const deadline = Date.now() + budgetMs;
  const score = (st) => st.boxes.filter((b) => b === st.turn).length - st.boxes.filter((b) => b === 1 - st.turn).length;
  // Besides safe lines, consider giving away a box or two on purpose: it
  // hands the other player the move and so flips who must open the long chains.
  const sacrifices = (st) => {
    const out = [];
    for (const l of legal(st)) {
      if (safe(st.lines).includes(l)) continue;
      const n = draw({ ...st, history: [] }, l);
      if (n.turn === st.turn) continue;
      const t = takeAll(n.lines, n.boxes, n.turn);
      if (t.n <= 2) out.push({ l, n: t.n, after: { ...n, lines: t.lines, boxes: t.boxes } });
    }
    out.sort((a, b) => a.n - b.n);
    // One per size is enough.
    return out.filter((x, i) => !i || x.n !== out[i - 1].n);
  };
  const options = (st) => [
    ...safe(st.lines).map((l) => { const n = draw({ ...st, history: [] }, l); return { l, next: n }; }),
    ...sacrifices(st).map((x) => ({ l: x.l, next: x.after })),
  ];
  function go(st) {
    const k = st.lines + st.turn;
    if (memo.has(k)) return memo.get(k);
    if (Date.now() > deadline) throw new Error('slow');
    memo.set(k, 0);
    let v;
    if (!safe(st.lines).length) v = score(st) + controlValue(components(st.lines, st.boxes));
    else {
      v = -Infinity;
      for (const { next } of options(st)) {
        const x = next.turn === st.turn ? go(next) : -go(next);
        if (x > v) v = x;
      }
    }
    memo.set(k, v);
    return v;
  }
  let best = null, bv = -Infinity;
  for (const { l, next } of options(s)) {
    const v = next.turn === s.turn ? go(next) : -go(next);
    if (v > bv) { bv = v; best = l; }
  }
  return { move: best, score: bv };
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const ms = legal(s);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const t = takes(s.lines);
  if (level === 'easy') {
    if (t.length && rng() < 0.75) return { line: t[0] };
    const sf = safe(s.lines);
    return { line: sf.length && rng() < 0.5 ? pick(sf) : pick(ms) };
  }
  if (level === 'superhard') return { line: superMove(s, seat, rng) };
  if (t.length) return { line: t[0] };
  const sf = safe(s.lines);
  if (sf.length) return { line: pick(sf) };
  if (level === 'normal') return { line: pick(ms) };
  if (level === 'hard') {
    // Give away the fewest boxes.
    let best = ms[0], fewest = Infinity;
    for (const l of ms) {
      const n = draw({ ...s, history: [] }, l);
      const given = takeAll(n.lines, n.boxes, 1 - seat).n;
      if (given < fewest) { fewest = given; best = l; }
    }
    return { line: best };
  }
  return { line: pick(ms) };
}

export default {
  id: 'dots',
  name: 'Dots and Boxes',
  icon: '⬚',
  blurb: 'Draw lines, close boxes, and take the most.',
  secret: false,
  setups: VERSUS,
  botDelay: (s) => (s.got ? 450 : 700),

  setup(starter) {
    return { lines: '0'.repeat(NL), boxes: Array(R * C).fill(null), turn: starter, first: starter, winner: null, last: null, got: 0, history: [] };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    const l = a.line;
    if (!Number.isInteger(l) || l < 0 || l >= NL) return { error: 'Bad move.' };
    if (s.lines[l] === '1') return { error: 'That line is already drawn.' };
    return { state: draw(s, l) };
  },

  bot,

  learn(s) {
    let x = this.setup(s.first);
    const steps = [];
    for (const l of s.history) {
      if (safe(x.lines).includes(l)) steps.push({ key: x.lines + x.turn, move: String(l), mover: x.turn });
      x = draw(x, l);
    }
    book.record(steps, resultFor(s.winner));
  },

  view: (s) => ({ ...s, counts: [0, 1].map((p) => s.boxes.filter((b) => b === p).length) }),

  status(v, me, names) {
    const [a, b] = v.counts;
    if (v.winner === 'draw') return `Draw, ${a}–${b}`;
    if (v.winner !== null) return v.winner === me ? `You win ${Math.max(a, b)}–${Math.min(a, b)} 🎉` : `${names[v.winner]} wins ${Math.max(a, b)}–${Math.min(a, b)}`;
    const again = v.got && v.history.length ? (v.turn === me ? 'Box! Go again' : `${names[v.turn]} closed a box and goes again`) : null;
    return again || (v.turn === me ? 'Your turn: draw a line' : `${names[v.turn]}'s turn`);
  },

  render(root, v, ctx) {
    const wrap = document.createElement('div');
    wrap.className = 'dx-wrap';
    const tally = document.createElement('div');
    tally.className = 'dx-tally';
    tally.innerHTML = `<span class="p0"><i class="sq p0"></i>${v.counts[0]}</span><span class="p1"><i class="sq p1"></i>${v.counts[1]}</span>`;
    const grid = document.createElement('div');
    grid.className = 'dx-board db';
    grid.style.setProperty('--n', C);
    // A (2R+1)×(2C+1) grid: dots at even/even, lines between, boxes at odd/odd.
    for (let y = 0; y <= 2 * R; y++) {
      for (let x = 0; x <= 2 * C; x++) {
        let e;
        if (y % 2 === 0 && x % 2 === 0) { e = document.createElement('i'); e.className = 'db-dot'; }
        else if (y % 2 === 1 && x % 2 === 1) {
          e = document.createElement('span');
          const owner = v.boxes[((y - 1) / 2) * C + (x - 1) / 2];
          e.className = `db-box${owner !== null ? ' p' + owner : ''}`;
        } else {
          const l = y % 2 === 0 ? hLine(y / 2, (x - 1) / 2) : vLine((y - 1) / 2, x / 2);
          e = document.createElement('button');
          const on = v.lines[l] === '1';
          e.className = `db-line ${y % 2 === 0 ? 'h' : 'v'}${on ? ' on' : ''}${l === v.last ? ' last' : ''}`;
          e.disabled = on || !ctx.canAct;
          e.setAttribute('aria-label', on ? 'Drawn line' : 'Draw this line');
          e.addEventListener('click', () => ctx.send({ line: l }));
        }
        grid.append(e);
      }
    }
    wrap.append(tally, grid);
    root.append(wrap);
  },
};
