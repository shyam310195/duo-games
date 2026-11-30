// Computer players for Spectra, added from outside so the game file stays as
// it was. Uses only its own hand, the cards played and what the other player
// has shown (drawing means they had nothing matching).
import { COLORS, canPlay } from '../games/spectra.js';
import { VERSUS } from './setups.js';
import { recall, keep } from './memory.js';

const MEM = 'spectra';

function lacks(s, seat) {
  // Colours the other player drew on (they had nothing in that colour then).
  const out = new Set();
  for (const e of s.log || []) if (e.p !== seat && /drew/.test(e.text) && e.color) out.add(e.color);
  return out;
}

function choose(s, seat, rng, level) {
  const hand = s.hands[seat];
  const top = s.discard[s.discard.length - 1];
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  if (s.drawn !== null) {
    const c = hand.find((x) => x.id === s.drawn);
    if (level === 'easy' && rng() < 0.3) return { type: 'pass' };
    return { type: 'play', id: c.id, color: c.c === null ? bestColor(hand, c, s, seat, level, rng) : undefined };
  }
  const legal = hand.filter((c) => canPlay(c, top, s.color));
  if (!legal.length) return { type: 'draw' };
  if (level === 'easy') { const c = pick(legal); return { type: 'play', id: c.id, color: c.c === null ? pick(COLORS) : undefined }; }
  const count = (col) => hand.filter((c) => c.c === col).length;
  const foeN = s.hands[1 - seat].length;
  const learned = level === 'superhard' ? recall(MEM, () => ({ n: 0, blocked: 0 })) : null;
  const score = (c) => {
    let v = c.c ? count(c.c) : -2;                        // stay in our long colour; save prisms
    if (level !== 'normal') {
      if (c.k === 'plus2' || c.k === 'block') v += foeN <= 3 ? 4 : 0.5;
      if (c.k === 'prism4') v += foeN <= 2 ? 6 : -1;
      if (c.c && lacks(s, seat).has(c.c)) v += 2;
      if (c.k === 'n') v += c.n * 0.05;
    }
    if (learned && learned.n > 3) {
      // People here who often get stuck after a colour change: change colour more.
      if (c.c && c.c !== s.color) v += (learned.blocked / learned.n) * 2;
    }
    return v;
  };
  const c = legal.reduce((a, b) => (score(b) > score(a) ? b : a));
  return { type: 'play', id: c.id, color: c.c === null ? bestColor(hand, c, s, seat, level, rng) : undefined };
}

function bestColor(hand, card, s, seat, level, rng) {
  const rest = hand.filter((c) => c !== card);
  const counts = COLORS.map((col) => rest.filter((c) => c.c === col).length + (level !== 'normal' && lacks(s, seat).has(col) ? 1.5 : 0));
  const max = Math.max(...counts);
  const best = COLORS.filter((_, i) => counts[i] === max);
  return best[Math.floor(rng() * best.length)];
}

export function installSpectraBots(game) {
  if (game.bot) return;
  game.setups = VERSUS;
  game.botDelay = () => 900;
  game.bot = (s, seat, rng = Math.random, level = 'normal') => choose(s, seat, rng, level);
  const act = game.act;
  // Note on each log line the colour in force (for draws) and whether a play
  // changed the colour. Both are public information.
  game.act = (s, p, a, rng) => {
    const r = act(s, p, a, rng);
    if (!r.error && r.state.log.length && r.state.log !== s.log) {
      const log = r.state.log.slice();
      log[log.length - 1] = { ...log[log.length - 1], color: s.color, changed: r.state.color !== s.color };
      r.state = { ...r.state, log };
    }
    return r;
  };
  // Learn: right after the computer changes the colour, how often do people
  // here have to draw? If often, changing colour is worth more.
  game.observe = (prev, s, info) => {
    const [before, last] = s.log.slice(-2);
    if (!before || !last || last.seq === prev.log[prev.log.length - 1]?.seq) return;
    if (!info.setup.humans.includes(last.p) || info.setup.humans.includes(before.p) || !before.changed) return;
    const m = recall(MEM, () => ({ n: 0, blocked: 0 }));
    m.n++;
    if (/drew/.test(last.text)) m.blocked++;
    if (m.n > 300) { m.n /= 2; m.blocked /= 2; }
    keep(MEM);
  };
}
