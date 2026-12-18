// Yacht: the old dice game. Each turn roll five dice up to three times,
// keeping any between rolls, then score the roll in one empty box. Twelve
// boxes each; after twelve turns each, the higher total wins.
import { VERSUS } from '../ai/setups.js';
import { el } from './cards.js';

export const BOXES = [
  { id: 'ones', label: 'Ones', hint: 'Add up the 1s' },
  { id: 'twos', label: 'Twos', hint: 'Add up the 2s' },
  { id: 'threes', label: 'Threes', hint: 'Add up the 3s' },
  { id: 'fours', label: 'Fours', hint: 'Add up the 4s' },
  { id: 'fives', label: 'Fives', hint: 'Add up the 5s' },
  { id: 'sixes', label: 'Sixes', hint: 'Add up the 6s' },
  { id: 'full', label: 'Full house', hint: 'Three of one and two of another: total of all dice' },
  { id: 'four', label: 'Four of a kind', hint: 'Total of the four matching dice' },
  { id: 'little', label: 'Little straight', hint: '1-2-3-4-5 scores 30' },
  { id: 'big', label: 'Big straight', hint: '2-3-4-5-6 scores 30' },
  { id: 'choice', label: 'Choice', hint: 'Total of all dice' },
  { id: 'yacht', label: 'Yacht', hint: 'All five the same scores 50' },
];
const IDS = BOXES.map((b) => b.id);

export function scoreBox(id, dice) {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) n[d]++;
  const sum = dice.reduce((a, b) => a + b, 0);
  const face = IDS.indexOf(id) + 1;
  if (face >= 1 && face <= 6) return n[face] * face;
  const counts = n.slice(1).filter((x) => x).sort((a, b) => b - a);
  switch (id) {
    case 'full': return counts[0] === 3 && counts[1] === 2 ? sum : 0;
    case 'four': { const f = n.findIndex((x) => x >= 4); return f > 0 ? f * 4 : 0; }
    case 'little': return [1, 2, 3, 4, 5].every((x) => n[x] === 1) ? 30 : 0;
    case 'big': return [2, 3, 4, 5, 6].every((x) => n[x] === 1) ? 30 : 0;
    case 'choice': return sum;
    case 'yacht': return counts[0] === 5 ? 50 : 0;
  }
  return 0;
}

const total = (card) => IDS.reduce((a, id) => a + (card[id] ?? 0), 0);
const roll = (rng) => 1 + Math.floor(rng() * 6);

// ---------- computer ----------
// What a box is usually worth by the end of a game. Scoring well above that is
// good; filling a box with much less than it could give is a waste.
const PAR = { ones: 2, twos: 5, threes: 8, fours: 11, fives: 14, sixes: 17, full: 14, four: 10, little: 10, big: 10, choice: 22, yacht: 12 };

// Scores of every box for a roll, remembered by the sorted dice (252 kinds).
const memo = new Map();
function scoresFor(dice) {
  const k = dice.slice().sort().join('');
  let r = memo.get(k);
  if (!r) { r = IDS.map((id) => scoreBox(id, dice)); memo.set(k, r); }
  return r;
}

function bestBox(card, dice, level) {
  let best = null, bestV = -Infinity;
  const all = scoresFor(dice);
  for (let j = 0; j < IDS.length; j++) {
    const id = IDS[j];
    if (card[id] != null) continue;
    const sc = all[j];
    const v = level === 'normal' ? sc - PAR[id] * 0.6 : sc - PAR[id];
    if (v > bestV) { bestV = v; best = id; }
  }
  return { id: best, v: bestV };
}

// All outcomes of rolling k dice, as [faces] lists (6^k of them).
const OUTCOMES = [[[]]];
for (let k = 1; k <= 5; k++) OUTCOMES.push(OUTCOMES[k - 1].flatMap((o) => [1, 2, 3, 4, 5, 6].map((f) => [...o, f])));

// Expected value of keeping `held` and rolling the rest once, then scoring.
function keepValue(card, dice, held, level) {
  const kept = dice.filter((_, i) => held[i]);
  const outs = OUTCOMES[5 - kept.length];
  let sum = 0;
  for (const o of outs) sum += bestBox(card, [...kept, ...o], level).v;
  return sum / outs.length;
}

function bestKeep(card, dice, rollsLeft, level) {
  let best = null, bestV = -Infinity;
  for (let mask = 0; mask < 32; mask++) {
    const held = [0, 1, 2, 3, 4].map((i) => Boolean(mask & (1 << i)));
    let v = keepValue(card, dice, held, level);
    if (rollsLeft === 2) {
      // With two rolls to go, aiming for a pattern is worth a little more.
      const kept = dice.filter((_, i) => held[i]);
      const n = [0, 0, 0, 0, 0, 0, 0];
      for (const d of kept) n[d]++;
      if (card.yacht == null && Math.max(...n) >= 3) v += 3;
    }
    if (v > bestV + 1e-9) { bestV = v; best = held; }
  }
  return { held: best, v: bestV };
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const card = s.cards[seat];
  if (s.rollsLeft === 3) return { type: 'roll', held: [false, false, false, false, false] };
  if (level === 'easy') {
    if (s.rollsLeft > 0 && rng() < 0.5) {
      const n = [0, 0, 0, 0, 0, 0, 0];
      for (const d of s.dice) n[d]++;
      const most = n.indexOf(Math.max(...n));
      const held = s.dice.map((d) => d === most);
      if (held.some((x) => !x)) return { type: 'roll', held };
    }
    const open = IDS.filter((id) => card[id] == null);
    const scored = open.map((id) => [id, scoreBox(id, s.dice)]).sort((a, b) => b[1] - a[1]);
    return { type: 'score', box: rng() < 0.75 ? scored[0][0] : open[Math.floor(rng() * open.length)] };
  }
  const now = bestBox(card, s.dice, level);
  if (s.rollsLeft > 0) {
    const k = bestKeep(card, s.dice, s.rollsLeft, level);
    // Super hard also plays for the lead: behind late in the game, it gambles more.
    // Normal is lazier: it often settles for what it has.
    let margin = level === 'normal' ? 2 : 0.5;
    if (level === 'superhard') {
      const lead = total(card) - total(s.cards[1 - seat]);
      const left = IDS.filter((id) => card[id] == null).length;
      if (left <= 4 && lead < -10) margin = -2;
    }
    if (k.v > now.v + margin && k.held.some((x) => !x)) return { type: 'roll', held: k.held };
  }
  return { type: 'score', box: now.id };
}

// ---------- view ----------
function dieEl(face, { held, onTap, rolling, i }) {
  const b = el(onTap ? 'button' : 'div', `die${held ? ' held' : ''}${rolling ? ' rolling' : ''}`);
  b.style.setProperty('--i', i);
  b.dataset.face = face;
  const pips = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[face] || [];
  for (let k = 0; k < 9; k++) b.append(el('i', pips.includes(k) ? 'pip' : ''));
  b.setAttribute('aria-label', `Die showing ${face}${held ? ', kept' : ''}`);
  if (onTap) b.addEventListener('click', onTap);
  return b;
}

let heldUI = { key: '', held: [false, false, false, false, false] };

export default {
  id: 'yacht',
  name: 'Yacht',
  icon: '🎲',
  blurb: 'Roll five dice, keep the best, and fill your scorecard.',
  secret: false,
  setups: VERSUS,
  botDelay: () => 750,

  setup(starter) {
    const blank = () => Object.fromEntries(IDS.map((id) => [id, null]));
    return { turn: starter, first: starter, dice: [1, 2, 3, 4, 5], held: [false, false, false, false, false], rollsLeft: 3, rollNo: 0, cards: [blank(), blank()], winner: null, last: null };
  },

  act(s, player, a, rng = Math.random) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type === 'roll') {
      if (s.rollsLeft <= 0) return { error: 'No rolls left. Pick a box to score.' };
      const held = s.rollsLeft === 3 ? [false, false, false, false, false] : (Array.isArray(a.held) ? a.held.map(Boolean).slice(0, 5) : s.held);
      if (held.every(Boolean)) return { error: 'You kept every die. Pick a box to score.' };
      const dice = s.dice.map((d, i) => (held[i] ? d : roll(rng)));
      return { state: { ...s, dice, held, rollsLeft: s.rollsLeft - 1, rollNo: s.rollNo + 1, last: null } };
    }
    if (a.type === 'score') {
      if (s.rollsLeft === 3) return { error: 'Roll the dice first.' };
      const card = s.cards[player];
      if (!IDS.includes(a.box) || card[a.box] != null) return { error: 'Pick an empty box.' };
      const pts = scoreBox(a.box, s.dice);
      const cards = s.cards.slice();
      cards[player] = { ...card, [a.box]: pts };
      const full = cards.every((c) => IDS.every((id) => c[id] != null));
      let winner = null;
      if (full) { const t0 = total(cards[0]), t1 = total(cards[1]); winner = t0 === t1 ? 'draw' : t0 > t1 ? 0 : 1; }
      return { state: { ...s, cards, held: [false, false, false, false, false], rollsLeft: 3, turn: full ? s.turn : 1 - s.turn, winner, last: { seat: player, box: a.box, pts } } };
    }
    return { error: 'Bad move.' };
  },

  bot,
  view: (s) => s,

  status(v, me, names) {
    const t = [total(v.cards[0]), total(v.cards[1])];
    if (v.winner === 'draw') return `A tie at ${t[0]}!`;
    if (v.winner !== null) return v.winner === me ? `You win ${t[me]}–${t[1 - me]} 🎉` : `${names[v.winner]} wins ${t[v.winner]}–${t[1 - v.winner]}`;
    if (v.turn !== me) return `${names[v.turn]} is rolling…`;
    if (v.rollsLeft === 3) return 'Your turn: roll the dice';
    if (v.rollsLeft === 0) return 'Pick a box to score';
    return `Tap dice to keep them, then roll (${v.rollsLeft} left) or score`;
  },

  render(root, v, ctx) {
    const me = ctx.me, foe = 1 - me;
    const mine = v.turn === me && ctx.canAct;
    const key = `${v.turn}:${v.rollNo}:${v.cards[0].ones}`;
    if (heldUI.key !== key) heldUI = { key, held: v.held.slice() };
    const wrap = el('div', 'dx yc');

    const tray = el('div', 'yc-tray');
    const dice = el('div', 'yc-dice');
    const fresh = v.rollsLeft < 3;
    v.dice.forEach((d, i) => dice.append(dieEl(fresh ? d : 0, {
      i, held: fresh && heldUI.held[i], rolling: fresh && !v.held[i] && v.last === null,
      onTap: mine && fresh && v.rollsLeft > 0 ? () => { heldUI.held[i] = !heldUI.held[i]; dice.children[i].classList.toggle('held', heldUI.held[i]); } : null,
    })));
    tray.append(dice);
    const pips = el('div', 'yc-rolls');
    for (let k = 0; k < 3; k++) pips.append(el('i', k < 3 - v.rollsLeft ? 'used' : ''));
    tray.append(pips);
    if (mine && v.rollsLeft > 0) {
      const b = el('button', 'spx-go yc-roll', v.rollsLeft === 3 ? 'Roll' : `Roll again`);
      b.addEventListener('click', () => ctx.send({ type: 'roll', held: v.rollsLeft === 3 ? null : heldUI.held }));
      tray.append(b);
    }
    wrap.append(tray);

    // Scorecard: one column each.
    const table = el('table', 'yc-card');
    const head = el('tr');
    head.append(el('th', null, ''), el('th', 'us', ctx.names[me]), el('th', 'them', ctx.names[foe]));
    table.append(head);
    for (const b of BOXES) {
      const tr = el('tr');
      const name = el('td', 'yc-name');
      name.append(el('b', null, b.label), el('small', null, b.hint));
      tr.append(name);
      for (const seat of [me, foe]) {
        const val = v.cards[seat][b.id];
        const td = el('td', seat === me ? 'us' : 'them');
        if (val != null) {
          td.textContent = String(val);
          if (v.last && v.last.seat === seat && v.last.box === b.id) td.classList.add('just');
        } else if (seat === me && mine && v.rollsLeft < 3) {
          const pts = scoreBox(b.id, v.dice);
          const btn = el('button', `yc-pick${pts ? '' : ' zero'}`, String(pts));
          btn.setAttribute('aria-label', `Score ${pts} in ${b.label}`);
          btn.addEventListener('click', () => ctx.send({ type: 'score', box: b.id }));
          td.append(btn);
        } else if (seat === v.turn && v.rollsLeft < 3 && seat !== me) {
          td.append(el('span', 'yc-ghost', String(scoreBox(b.id, v.dice))));
        }
        tr.append(td);
      }
      table.append(tr);
    }
    const foot = el('tr', 'yc-total');
    foot.append(el('td', null, 'Total'), el('td', 'us', String(total(v.cards[me]))), el('td', 'them', String(total(v.cards[foe]))));
    table.append(foot);
    wrap.append(table);
    root.append(wrap);
  },
};
