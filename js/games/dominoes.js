// Dominoes, the draw game with a double-six set. Seven tiles each. On your
// turn play a tile that matches one open end of the line. Can't? Draw from the
// boneyard until you can; if it's empty, pass. First to play their last tile
// wins. If nobody can play, the lighter hand (fewest pips) wins.
import { VERSUS } from '../ai/setups.js';
import { el } from './cards.js';

const HAND = 7;
const pipsOf = (t) => t.a + t.b;

function makeSet(rng) {
  const tiles = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push({ id: `${a}${b}`, a, b });
  for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
  return tiles;
}

const ends = (s) => (s.line.length ? [s.line[0][0], s.line[s.line.length - 1][1]] : null);
// Sides a tile can go: 'L', 'R' (or 'L' for the first tile).
function sidesFor(s, t) {
  const e = ends(s);
  if (!e) return ['L'];
  const out = [];
  if (t.a === e[0] || t.b === e[0]) out.push('L');
  if ((t.a === e[1] || t.b === e[1]) && !(e[0] === e[1] && out.length)) out.push('R');
  return out;
}
const playable = (s, hand) => hand.filter((t) => sidesFor(s, t).length);

function place(line, t, side) {
  if (!line.length) return [[t.a, t.b, t.id]];
  if (side === 'L') {
    const l = line[0][0];
    return [[t.a === l ? t.b : t.a, l, t.id], ...line];
  }
  const r = line[line.length - 1][1];
  return [...line, [r, t.a === r ? t.b : t.a, t.id]];
}

const handPips = (h) => h.reduce((a, t) => a + pipsOf(t), 0);

// ---------- computer ----------
// Uses only what the player can know: its own tiles, the line, how many tiles
// the other side holds, and which numbers they drew or passed on.
function choose(s, seat, rng, level) {
  const hand = s.hands[seat];
  const moves = [];
  for (const t of hand) for (const side of sidesFor(s, t)) moves.push({ t, side });
  if (!moves.length) return null;
  if (level === 'easy') {
    if (rng() < 0.5) return moves[Math.floor(rng() * moves.length)];
    return moves.sort((x, y) => pipsOf(y.t) - pipsOf(x.t))[0];
  }
  if (level === 'normal') return moves.sort((x, y) => pipsOf(y.t) - pipsOf(x.t) || (y.t.a === y.t.b) - (x.t.a === x.t.b))[0];
  // Hard and Super hard: weigh dumping weight, keeping numbers in hand, and
  // leaving ends the other player can't (or is unlikely to) match.
  const seen = new Set([...s.line.map((x) => x[2]), ...hand.map((t) => t.id)]);
  const unseen = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) if (!seen.has(`${a}${b}`)) unseen.push({ a, b });
  const lacks = new Set(s.lacks[1 - seat]);
  const oppN = s.hands[1 - seat].length;
  let best = null, bestV = -Infinity;
  for (const m of moves) {
    const line = place(s.line, m.t, m.side);
    const e = [line[0][0], line[line.length - 1][1]];
    const rest = hand.filter((t) => t !== m.t);
    let v = pipsOf(m.t) * 0.6;
    if (m.t.a === m.t.b) v += 2.5;
    // Can I follow up on these ends?
    const follow = rest.filter((t) => e.includes(t.a) || e.includes(t.b)).length;
    v += Math.min(follow, 3) * 2;
    // Variety: numbers still held.
    const nums = new Set(rest.flatMap((t) => [t.a, t.b]));
    v += nums.size * 0.8;
    // The other player's chances on these ends.
    for (const x of new Set(e)) {
      if (lacks.has(x)) v += 4;
      if (level === 'superhard') {
        const out = unseen.filter((t) => t.a === x || t.b === x).length;
        const share = unseen.length ? oppN / unseen.length : 0;
        v -= out * share * 3;
      }
    }
    if (!rest.length) v += 1000;
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  const m = choose(s, seat, rng, level);
  if (m) return { type: 'play', id: m.t.id, side: m.side };
  return s.bone.length ? { type: 'draw' } : { type: 'pass' };
}

// ---------- view ----------
const PIPS = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function halfEl(n) {
  const h = el('span', 'dm-half');
  for (let k = 0; k < 9; k++) h.append(el('i', PIPS[n].includes(k) ? 'pip' : ''));
  return h;
}
function tileEl(a, b, { tag = 'div', flat = false, id } = {}) {
  const e = el(tag, `dm-tile${flat ? ' flat' : ''}${a === b ? ' double' : ''}`);
  e.append(halfEl(a), el('span', 'dm-bar'), halfEl(b));
  if (id) { e.dataset.k = 'dm' + id; }
  e.setAttribute('aria-label', `${a}–${b}`);
  return e;
}

let sel = { key: '', id: null };

export default {
  id: 'dominoes',
  name: 'Dominoes',
  icon: '🁫',
  blurb: 'Match the open ends and play out all your tiles first.',
  secret: true,
  setups: VERSUS,
  botDelay: () => 700,

  setup(starter, rng = Math.random) {
    const set = makeSet(rng);
    return {
      hands: [set.slice(0, HAND), set.slice(HAND, HAND * 2)], bone: set.slice(HAND * 2),
      line: [], turn: starter, passes: 0, lacks: [[], []], winner: null, reason: null, last: null, drew: [0, 0],
    };
  },

  act(s, player, a, rng) {
    if (s.winner !== null) return { error: 'The round is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    const hand = s.hands[player];
    const can = playable(s, hand).length > 0;
    const hands = s.hands.slice();
    if (a.type === 'draw') {
      if (can) return { error: 'You have a tile that fits.' };
      if (!s.bone.length) return { error: 'The boneyard is empty. Pass.' };
      const e = ends(s) || [];
      const lacks = s.lacks.slice();
      lacks[player] = [...new Set([...lacks[player], ...e])];
      hands[player] = [...hand, s.bone[0]];
      const drew = s.drew.slice(); drew[player]++;
      return { state: { ...s, hands, bone: s.bone.slice(1), lacks, drew, last: { seat: player, drew: true } } };
    }
    if (a.type === 'pass') {
      if (can) return { error: 'You have a tile that fits.' };
      if (s.bone.length) return { error: 'Draw from the boneyard first.' };
      const lacks = s.lacks.slice();
      lacks[player] = [...new Set([...lacks[player], ...(ends(s) || [])])];
      const passes = s.passes + 1;
      if (passes >= 2) {
        const p0 = handPips(s.hands[0]), p1 = handPips(s.hands[1]);
        return { state: { ...s, lacks, passes, winner: p0 === p1 ? 'draw' : p0 < p1 ? 0 : 1, reason: 'blocked' } };
      }
      return { state: { ...s, lacks, passes, turn: 1 - player, last: { seat: player, passed: true } } };
    }
    if (a.type === 'play') {
      const t = hand.find((x) => x.id === a.id);
      if (!t) return { error: 'That isn\'t your tile.' };
      const sides = sidesFor(s, t);
      if (!sides.length) return { error: 'That tile doesn\'t fit.' };
      const side = sides.includes(a.side) ? a.side : sides[0];
      hands[player] = hand.filter((x) => x !== t);
      const lacks = s.lacks.slice();
      // Playing a number shows you had it.
      lacks[player] = lacks[player].filter((x) => x !== t.a && x !== t.b);
      const line = place(s.line, t, side);
      const won = hands[player].length === 0;
      return { state: { ...s, hands, line, lacks, passes: 0, turn: won ? player : 1 - player, winner: won ? player : null, reason: won ? 'out' : null, last: { seat: player, id: t.id, side } } };
    }
    return { error: 'Bad move.' };
  },

  bot,

  view(s, p) {
    const over = s.winner !== null;
    return {
      ...s,
      hands: undefined, bone: undefined,
      hand: s.hands[p],
      oppHand: over ? s.hands[1 - p] : null,
      oppCount: s.hands[1 - p].length,
      boneCount: s.bone.length,
      pips: over ? [handPips(s.hands[0]), handPips(s.hands[1])] : null,
    };
  },

  status(v, me, names) {
    if (v.winner === 'draw') return 'Blocked, and the hands weigh the same: a draw';
    if (v.winner !== null) {
      const why = v.reason === 'blocked' ? ` (blocked: ${v.pips[me]} pips vs ${v.pips[1 - me]})` : '';
      return v.winner === me ? `You win${why} 🎉` : `${names[v.winner]} wins${why}`;
    }
    if (v.turn !== me) return `${names[v.turn]} is thinking…`;
    const can = playable(v, v.hand).length;
    if (can) return v.line.length ? 'Your turn: play a tile on either end' : 'Your turn: play any tile to start';
    return v.boneCount ? 'Nothing fits. Draw from the boneyard' : 'Nothing fits and the boneyard is empty. Pass';
  },

  render(root, v, ctx) {
    const me = ctx.me;
    const mine = ctx.canAct && v.turn === me;
    const key = `${v.turn}:${v.line.length}:${v.hand.length}`;
    if (sel.key !== key) sel = { key, id: null };
    const redraw = () => { root.replaceChildren(); this.render(root, v, ctx); };
    const wrap = el('div', 'dx dm');

    const top = el('div', 'dm-opp');
    const backs = el('div', 'dm-backs');
    backs.dataset.o = `seat-${1 - me}`;
    const opp = v.oppHand || Array.from({ length: v.oppCount }, () => null);
    for (const t of opp) backs.append(t ? tileEl(t.a, t.b) : el('div', 'dm-tile back'));
    top.append(el('span', 'dx-name them-tag', ctx.names[1 - me]), backs);
    wrap.append(top);

    const table = el('div', 'dm-table');
    const line = el('div', 'dm-line');
    const e = v.line.length ? [v.line[0][0], v.line[v.line.length - 1][1]] : null;
    const selTile = sel.id ? v.hand.find((t) => t.id === sel.id) : null;
    const selSides = selTile ? sidesFor(v, selTile) : [];
    const endBtn = (side) => {
      const b = el('button', 'dm-end', side === 'L' ? `◀ ${e[0]}` : `${e[1]} ▶`);
      b.setAttribute('aria-label', `Play on the ${side === 'L' ? 'left' : 'right'} end`);
      b.addEventListener('click', () => { sel.id = null; ctx.send({ type: 'play', id: selTile.id, side }); });
      return b;
    };
    if (selSides.includes('L') && selSides.length > 1) line.append(endBtn('L'));
    v.line.forEach(([a, b, id], i) => {
      const t = tileEl(a, b, { flat: a !== b, id });
      if (v.last && v.last.id === id) t.classList.add('just');
      if (i === 0 || i === v.line.length - 1) t.classList.add('end');
      line.append(t);
    });
    if (selSides.includes('R') && selSides.length > 1) line.append(endBtn('R'));
    if (!v.line.length) line.append(el('p', 'dm-empty', 'Play any tile to start the line'));
    table.append(line);
    const bone = el('button', 'dm-bone');
    bone.dataset.o = 'deck';
    bone.append(el('b', null, String(v.boneCount)), el('small', null, 'boneyard'));
    const mustDraw = mine && !playable(v, v.hand).length;
    bone.disabled = !(mustDraw && v.boneCount);
    if (!bone.disabled) bone.classList.add('ok');
    bone.addEventListener('click', () => ctx.send({ type: 'draw' }));
    table.append(bone);
    wrap.append(table);

    const hand = el('div', 'dm-hand');
    for (const t of v.hand) {
      const b = tileEl(t.a, t.b, { tag: 'button', id: t.id });
      b.dataset.from = 'deck';
      const sides = sidesFor(v, t);
      const ok = mine && sides.length > 0;
      b.disabled = !ok;
      if (ok) b.classList.add('ok');
      if (sel.id === t.id) b.classList.add('sel');
      b.addEventListener('click', () => {
        if (sides.length === 1) { sel.id = null; ctx.send({ type: 'play', id: t.id, side: sides[0] }); return; }
        sel.id = sel.id === t.id ? null : t.id;
        redraw();
      });
      hand.append(b);
    }
    const you = el('div', 'dm-you');
    you.append(el('span', 'dx-name us-tag', 'You'));
    if (mustDraw && !v.boneCount) {
      const p = el('button', 'spx-go', 'Pass');
      p.addEventListener('click', () => ctx.send({ type: 'pass' }));
      you.append(p);
    }
    wrap.append(you, hand);
    root.append(wrap);
  },
};
