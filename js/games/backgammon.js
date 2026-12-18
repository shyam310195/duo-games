// Backgammon (no doubling cube). Each player races 15 checkers round the board
// and bears them off. Points are numbered from each player's own side: 1–6 is
// your home, you move from 24 down to 1, then off. Land on a lone enemy checker
// to hit it to the bar; it must re-enter before its owner moves anything else.
// You must use both dice if you can (all four on doubles); if only one can be
// used, it must be the larger. First to bear off all 15 wins.
import { VERSUS } from '../ai/setups.js';
import { thinkMs } from '../ai/search.js';
import { el } from './cards.js';

// board[i]: + seat 0 checkers, - seat 1 checkers. Seat 0 moves to lower i
// (home 0–5), seat 1 to higher i (home 18–23).
const sign = (p) => (p === 0 ? 1 : -1);
const own = (b, i, p) => (p === 0 ? Math.max(b[i], 0) : Math.max(-b[i], 0));
const foe = (b, i, p) => own(b, i, 1 - p);
// A player's own point number (1–24) for a board index, and back.
export const ptOf = (i, p) => (p === 0 ? i + 1 : 24 - i);
export const idxOf = (k, p) => (p === 0 ? k - 1 : 24 - k);

function start() {
  const b = new Array(24).fill(0);
  for (const [k, n] of [[24, 2], [13, 5], [8, 3], [6, 5]]) { b[idxOf(k, 0)] += n; b[idxOf(k, 1)] -= n; }
  return b;
}

const allHome = (pos, p) => pos.bar[p] === 0 && pos.board.every((x, i) => own(pos.board, i, p) === 0 || ptOf(i, p) <= 6);

// One checker move with one die, or null if not allowed.
function step(pos, p, from, d) {
  const b = pos.board;
  if (pos.bar[p] > 0 && from !== 'bar') return null;
  let fromK;
  if (from === 'bar') { if (pos.bar[p] === 0) return null; fromK = 25; }
  else { if (own(b, from, p) === 0) return null; fromK = ptOf(from, p); }
  const toK = fromK - d;
  if (toK <= 0) {
    if (!allHome(pos, p)) return null;
    if (toK < 0) {
      // Bearing off with a higher die: only from the highest point you have.
      for (let k = fromK + 1; k <= 6; k++) if (own(b, idxOf(k, p), p)) return null;
    }
    return { from, to: 'off', d };
  }
  const to = idxOf(toK, p);
  if (foe(b, to, p) >= 2) return null;
  return { from, to, d, hit: foe(b, to, p) === 1 };
}

function apply(pos, p, m) {
  const board = pos.board.slice(), bar = pos.bar.slice(), off = pos.off.slice();
  if (m.from === 'bar') bar[p]--; else board[m.from] -= sign(p);
  if (m.to === 'off') off[p]++;
  else {
    if (foe(board, m.to, p) === 1) { board[m.to] = 0; bar[1 - p]++; }
    board[m.to] += sign(p);
  }
  return { board, bar, off };
}

function steps(pos, p, dice) {
  const out = [];
  const seen = new Set();
  for (const d of dice) {
    if (seen.has(d)) continue;
    seen.add(d);
    const froms = pos.bar[p] > 0 ? ['bar'] : pos.board.map((_, i) => i).filter((i) => own(pos.board, i, p));
    for (const f of froms) { const m = step(pos, p, f, d); if (m) out.push(m); }
  }
  return out;
}

const posKey = (pos) => pos.board.join(',') + '|' + pos.bar + '|' + pos.off;
const without = (dice, d) => { const i = dice.indexOf(d); return [...dice.slice(0, i), ...dice.slice(i + 1)]; };

// Longest number of dice that can be used from here.
function maxUse(pos, p, dice, memo = new Map()) {
  if (!dice.length) return 0;
  const k = posKey(pos) + dice.join('');
  if (memo.has(k)) return memo.get(k);
  let best = 0;
  for (const m of steps(pos, p, dice)) {
    best = Math.max(best, 1 + maxUse(apply(pos, p, m), p, without(dice, m.d), memo));
    if (best === dice.length) break;
  }
  memo.set(k, best);
  return best;
}

// The single moves allowed now (respecting "use as many dice as you can" and
// "if only one die can be used, use the larger").
export function legalSteps(pos, p, dice) {
  const memo = new Map();
  const need = maxUse(pos, p, dice, memo);
  if (!need) return [];
  let ok = steps(pos, p, dice).filter((m) => 1 + maxUse(apply(pos, p, m), p, without(dice, m.d), memo) === need);
  if (need === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const hi = Math.max(...dice);
    if (ok.some((m) => m.d === hi)) ok = ok.filter((m) => m.d === hi);
  }
  return ok;
}

// Every way to play the whole roll, as distinct end positions with their moves.
function plays(pos, p, dice) {
  const out = new Map();
  const walk = (x, left, path) => {
    const ms = legalSteps(x, p, left);
    if (!ms.length) { const k = posKey(x); if (!out.has(k)) out.set(k, { pos: x, path }); return; }
    for (const m of ms) walk(apply(x, p, m), without(left, m.d), [...path, m]);
  };
  walk(pos, dice, []);
  return [...out.values()];
}

// ---------- computer ----------
// Chance (out of 36) that a checker this many pips away gets hit.
const SHOT = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1];

// Looks at the board from p's side: mine[k] / theirs[k] counts by p's point
// number (theirs moving from low k to high k). Bars sit at 25 (mine) / 0 (theirs).
function evaluate(pos, p, level) {
  const mine = new Array(26).fill(0), theirs = new Array(26).fill(0);
  for (let i = 0; i < 24; i++) {
    const k = ptOf(i, p);
    mine[k] = own(pos.board, i, p);
    theirs[k] = foe(pos.board, i, p);
  }
  mine[25] = pos.bar[p];
  theirs[0] = pos.bar[1 - p];
  let myPip = 0, thPip = 0;
  for (let k = 1; k <= 25; k++) myPip += k * mine[k];
  for (let k = 0; k <= 24; k++) thPip += (25 - k) * theirs[k];
  const myBack = mine.findLastIndex((n) => n > 0);
  const thBack = theirs.findIndex((n) => n > 0);
  const contact = thBack >= 0 && myBack > thBack;
  let v = (thPip - myPip) + 12 * (pos.off[p] - pos.off[1 - p]);
  if (!contact) return v * 1.5 + 6 * pos.off[p];
  v -= 18 * mine[25];
  v += 14 * theirs[0];
  if (level === 'normal') {
    for (let k = 1; k <= 24; k++) if (mine[k] === 1) v -= 6;
    return v;
  }
  // Blots: chance of being hit times what it costs.
  for (let k = 1; k <= 24; k++) {
    if (mine[k] !== 1) continue;
    let shots = 0;
    for (let j = 0; j < k; j++) if (theirs[j]) shots = Math.max(shots, SHOT[k - j] || 0);
    v -= (shots / 36) * (8 + k * 0.9);
  }
  // Made points: home board and the bar point block; a run of them is a prime.
  let run = 0, bestRun = 0;
  for (let k = 1; k <= 12; k++) {
    if (mine[k] >= 2) { run++; bestRun = Math.max(bestRun, run); if (k <= 7) v += k >= 4 ? 5 : 3; }
    else run = 0;
  }
  v += [0, 0, 1, 4, 9, 16, 26][Math.min(bestRun, 6)];
  // Anchors deep in their home keep a safe landing spot.
  for (let k = 19; k <= 24; k++) if (mine[k] >= 2) v += 4;
  // Their blots in my home are targets.
  for (let k = 1; k <= 6; k++) if (theirs[k] === 1) v += 2;
  // Too many checkers stacked on one point is clumsy.
  for (let k = 1; k <= 24; k++) if (mine[k] > 4) v -= (mine[k] - 4) * 1.5;
  return v;
}

const ROLLS = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push({ dice: a === b ? [a, a, a, a] : [a, b], w: a === b ? 1 : 2 });

function choosePlay(s, p, rng, level) {
  const pos = { board: s.board, bar: s.bar, off: s.off };
  const all = plays(pos, p, s.dice);
  if (level === 'easy' && rng() < 0.5) return all[Math.floor(rng() * all.length)];
  const lv = level === 'easy' ? 'normal' : level;
  const scored = all.map((x) => ({ ...x, v: evaluate(x.pos, p, lv) })).sort((a, b) => b.v - a.v);
  if (level !== 'superhard' || scored.length < 2) return scored[0];
  // Super hard: look one roll ahead at the opponent's best reply.
  const t0 = Date.now(), budget = thinkMs(900);
  let best = scored[0], bestV = -Infinity;
  for (const c of scored.slice(0, 6)) {
    if (Date.now() - t0 > budget) break;
    let sum = 0, w = 0;
    for (const r of ROLLS) {
      const replies = plays(c.pos, 1 - p, r.dice);
      let worst = Infinity;
      for (const x of replies) worst = Math.min(worst, evaluate(x.pos, p, 'hard'));
      if (!replies.length) worst = evaluate(c.pos, p, 'hard');
      sum += worst * r.w; w += r.w;
    }
    const v = sum / w;
    if (v > bestV) { bestV = v; best = c; }
  }
  return best;
}

const plan = new Map();
export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.phase === 'roll') return { type: 'roll' };
  const key = posKey(s) + s.dice.join('') + seat;
  let path = plan.get(key);
  if (!path) {
    const choice = choosePlay(s, seat, rng, level);
    path = choice ? choice.path : [];
  }
  plan.clear();
  const [m, ...rest] = path;
  if (!m) return null;
  const next = apply(s, seat, m);
  plan.set(posKey(next) + without(s.dice, m.d).join('') + seat, rest);
  return { type: 'move', from: m.from, to: m.to, d: m.d };
}

// ---------- rules wrapper ----------
function endTurnIfStuck(s, note) {
  if (s.dice.length && legalSteps(s, s.turn, s.dice).length) return s;
  return { ...s, phase: 'roll', dice: [], turn: 1 - s.turn, note: note ?? s.note };
}

let pick = { key: '', from: null };

export default {
  id: 'backgammon',
  name: 'Backgammon',
  icon: '⚀',
  blurb: 'Race your fifteen checkers home, hitting and blocking on the way.',
  secret: false,
  setups: VERSUS,
  botDelay: (s) => (s.phase === 'roll' ? 600 : 450),

  setup(starter) {
    return { board: start(), bar: [0, 0], off: [0, 0], turn: starter, phase: 'roll', dice: [], rolled: null, moved: [], winner: null, note: null };
  },

  act(s, player, a, rng = Math.random) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type === 'roll') {
      if (s.phase !== 'roll') return { error: 'Move your checkers first.' };
      const x = 1 + Math.floor(rng() * 6), y = 1 + Math.floor(rng() * 6);
      const dice = x === y ? [x, x, x, x] : [x, y];
      const n = { ...s, phase: 'move', dice, rolled: { seat: player, dice: [x, y] }, moved: [], note: null };
      return { state: endTurnIfStuck(n, `${x}–${y}: no moves`) };
    }
    if (a.type === 'move') {
      if (s.phase !== 'move') return { error: 'Roll first.' };
      const ok = legalSteps(s, player, s.dice).filter((m) => m.from === a.from && m.to === a.to);
      if (!ok.length) return { error: 'That move isn\'t allowed.' };
      const m = ok.find((x) => x.d === a.d) || ok[0];
      const pos = apply(s, player, m);
      let n = { ...s, ...pos, dice: without(s.dice, m.d), moved: [...s.moved, m] };
      if (pos.off[player] === 15) return { state: { ...n, winner: player, dice: [] } };
      return { state: endTurnIfStuck(n, null) };
    }
    return { error: 'Bad move.' };
  },

  bot,
  view: (s) => s,

  status(v, me, names) {
    if (v.winner !== null) return v.winner === me ? 'All your checkers are off. You win 🎉' : `${names[v.winner]} wins`;
    if (v.turn !== me) return `${names[v.turn]}'s turn${v.note ? ` · you rolled ${v.note}` : ''}`;
    if (v.phase === 'roll') return v.note && v.rolled?.seat !== me ? `${names[1 - me]} rolled ${v.note}. Your roll` : 'Your turn: roll the dice';
    return 'Tap a checker, then where it goes';
  },

  render(root, v, ctx) {
    const me = ctx.me;
    const mine = ctx.canAct && v.phase === 'move' && v.turn === me;
    const key = `${v.turn}:${v.moved.length}:${v.dice.join('')}`;
    if (pick.key !== key) pick = { key, from: null };
    const legal = mine ? legalSteps(v, me, v.dice) : [];
    const froms = new Set(legal.map((m) => m.from));
    const targets = pick.from === null ? [] : legal.filter((m) => m.from === pick.from);
    const lastTo = new Set(v.moved.map((m) => m.to));
    const redraw = () => { root.replaceChildren(); this.render(root, v, ctx); };
    const choose = (from) => { pick.from = pick.from === from ? null : from; redraw(); };
    const go = (to) => { const m = targets.find((x) => x.to === to); if (m) { pick.from = null; ctx.send({ type: 'move', from: m.from, to: m.to, d: m.d }); } };

    const wrap = el('div', 'dx bg');
    const board = el('div', 'bg-board');
    // Top row: my points 13–24 left to right; bottom row: 12–1.
    const pointEl = (k, top) => {
      const i = idxOf(k, me);
      const n = v.board[i];
      const owner = n > 0 ? 0 : n < 0 ? 1 : null;
      const cnt = Math.abs(n);
      const b = el('button', `bg-pt ${top ? 'top' : 'bottom'} ${k % 2 ? 'odd' : 'even'}`);
      b.setAttribute('aria-label', `Point ${k}${cnt ? `, ${cnt} ${owner === me ? 'yours' : 'theirs'}` : ''}`);
      const stack = el('span', 'bg-stack');
      for (let c = 0; c < Math.min(cnt, 5); c++) {
        const ch = el('i', `bg-ch ${owner === me ? 'us' : 'them'}`);
        if (c === Math.min(cnt, 5) - 1 && lastTo.has(i)) ch.classList.add('moved');
        stack.append(ch);
      }
      if (cnt > 5) stack.append(el('b', 'bg-more', String(cnt)));
      b.append(stack, el('small', 'bg-num', String(k)));
      const isTarget = targets.some((m) => m.to === i);
      if (froms.has(i)) b.classList.add('can');
      if (pick.from === i) b.classList.add('picked');
      if (isTarget) b.classList.add('target');
      b.disabled = !(froms.has(i) || isTarget);
      b.addEventListener('click', () => (isTarget ? go(i) : choose(i)));
      return b;
    };
    const half = (ks, top) => { const h = el('div', 'bg-half'); ks.forEach((k) => h.append(pointEl(k, top))); return h; };
    const barEl = (seat) => {
      const n = v.bar[seat];
      const b = el('button', `bg-bar ${seat === me ? 'us' : 'them'}`);
      for (let c = 0; c < Math.min(n, 3); c++) b.append(el('i', `bg-ch ${seat === me ? 'us' : 'them'}`));
      if (n > 1) b.append(el('b', 'bg-more', String(n)));
      const can = seat === me && froms.has('bar');
      if (can) b.classList.add('can');
      if (can && pick.from === 'bar') b.classList.add('picked');
      b.disabled = !can;
      b.setAttribute('aria-label', `${n} on the bar`);
      b.addEventListener('click', () => choose('bar'));
      return b;
    };
    const top = el('div', 'bg-row top');
    top.append(half([13, 14, 15, 16, 17, 18], true), barEl(1 - me), half([19, 20, 21, 22, 23, 24], true));
    const bottom = el('div', 'bg-row bottom');
    bottom.append(half([12, 11, 10, 9, 8, 7], false), barEl(me), half([6, 5, 4, 3, 2, 1], false));

    const offTarget = targets.some((m) => m.to === 'off');
    const tray = el('div', 'bg-tray');
    const offBtn = el('button', `bg-off${offTarget ? ' target' : ''}`);
    offBtn.append(el('b', null, String(v.off[me])), el('small', null, 'off'));
    offBtn.disabled = !offTarget;
    offBtn.setAttribute('aria-label', offTarget ? 'Bear off' : `${v.off[me]} borne off`);
    offBtn.addEventListener('click', () => go('off'));
    const theirOff = el('div', 'bg-off them');
    theirOff.append(el('b', null, String(v.off[1 - me])), el('small', null, 'off'));
    tray.append(theirOff, offBtn);

    board.append(top, el('div', 'bg-mid'), bottom);
    const area = el('div', 'bg-area');
    area.append(board, tray);

    const dice = el('div', 'bg-dice');
    const shown = v.phase === 'move' ? v.rolled?.dice : v.rolled?.dice;
    if (shown) {
      const left = v.dice.slice();
      for (const d of (shown[0] === shown[1] ? [shown[0], shown[0], shown[0], shown[0]] : shown)) {
        const used = !left.includes(d) || v.phase !== 'move';
        if (!used) left.splice(left.indexOf(d), 1);
        const die = el('span', `bg-die ${v.rolled.seat === me ? 'us' : 'them'}${used ? ' used' : ''}`, String(d));
        dice.append(die);
      }
    }
    if (ctx.canAct && v.phase === 'roll' && v.turn === me) {
      const b = el('button', 'spx-go', 'Roll');
      b.addEventListener('click', () => ctx.send({ type: 'roll' }));
      dice.append(b);
    }
    wrap.append(area, dice);
    root.append(wrap);
  },
};
