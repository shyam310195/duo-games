// Super hard computer players for Spades, Hearts and Rummy.
//
// Spades and Hearts: "imagine and play out". For each card it could play, the
// computer deals the cards it can't see to the other players many times over
// (only in ways that fit what it has seen: who is out of which suit, how many
// cards each holds), plays each deal to the end of the hand with the Hard
// strategy for everyone, and keeps the card that scores best on average.
// It never looks at anyone's real hand.
//
// It also learns from finished hands on this phone:
//   Spades: how far its own bids tend to be off, and corrects them.
//   Hearts: how often people here shoot the moon, and blocks sooner.
//   Rummy:  whether people here collect sets or runs, and avoids feeding them.
import { makeDeck, shuffle, unseen } from '../games/cards.js';
import { legalCards as spadesLegal, hardBid, hardPlay as spadesHard } from '../games/spades.js';
import { legalCards as heartsLegal, hardPass, hardPlay as heartsHard } from '../games/hearts.js';
import { meldKind, findMeld } from '../games/rummy.js';
import { recall, keep, blend } from './memory.js';

let pace = 1;
// Points a hand a different card must gain on average to overrule Hard's
// choice (tuned by simulation).
const MARGIN_H = 0.5;
const MARGIN_S = 1;
export function setCardThinkTime(x) { pace = x; }

// Deal `cards` to the other seats so each gets the right number and nobody
// gets a suit they've shown they are out of.
function deal(s, seat, cards, rng) {
  const seats = [0, 1, 2, 3].filter((p) => p !== seat);
  const need = Object.fromEntries(seats.map((p) => [p, s.hands[p].length]));
  for (let tries = 0; tries < 30; tries++) {
    const pool = shuffle(cards.slice(), rng);
    const hands = Object.fromEntries(seats.map((p) => [p, []]));
    // Most constrained seats first.
    const order = seats.slice().sort((a, b) => (s.voids[b] || '').length - (s.voids[a] || '').length);
    let ok = true;
    for (const p of order) {
      for (let i = 0; i < pool.length && hands[p].length < need[p]; ) {
        if (!(s.voids[p] || '').includes(pool[i].s)) hands[p].push(pool.splice(i, 1)[0]);
        else i++;
      }
      if (hands[p].length < need[p]) { ok = false; break; }
    }
    if (ok) return hands;
  }
  // Fall back to ignoring voids (rare).
  const pool = shuffle(cards.slice(), rng);
  return Object.fromEntries(seats.map((p) => [p, pool.splice(0, need[p])]));
}

function playOut(game, s, rng, hardPlay) {
  let st = s;
  for (let n = 0; n < 60 && st.phase === 'play'; n++) {
    const p = st.turn;
    const r = game.act(st, p, { type: 'play', id: hardPlay(st, p).id }, rng);
    if (r.error) break;
    st = r.state;
  }
  return st;
}

// Plays the Hard choice unless the imagined deals show a clearly better card
// (by more than `margin` points a hand on average): sampling noise then can't
// talk it out of a sound play.
function imagine(game, s, seat, rng, legal, hardPlay, value, budgetMs, margin = 0) {
  if (legal.length === 1) return legal[0];
  const hidden = unseen(s, seat);
  const totals = new Map(legal.map((c) => [c.id, 0]));
  const t0 = Date.now();
  let n = 0;
  while (n < 6 || (Date.now() - t0 < budgetMs * pace && n < 60)) {
    const hands = deal(s, seat, hidden, rng);
    const base = { ...s, hands: s.hands.map((h, p) => (p === seat ? h : hands[p])) };
    for (const c of legal) {
      const r = game.act(base, seat, { type: 'play', id: c.id }, rng);
      if (r.error) continue;
      const end = playOut(game, r.state, rng, hardPlay);
      totals.set(c.id, totals.get(c.id) + value(s, end, seat));
    }
    n++;
  }
  const best = legal.reduce((a, c) => (totals.get(c.id) > totals.get(a.id) ? c : a));
  const plain = hardPlay(s, seat);
  return totals.get(best.id) - totals.get(plain.id) > margin * n ? best : plain;
}

// ----- Spades -----
const spadesValue = (before, after, seat) => {
  const t = seat % 2;
  return (after.scores[t] - before.scores[t]) - (after.scores[1 - t] - before.scores[1 - t]);
};

function spadesSuper(game) {
  return (s, seat, rng) => {
    if (s.phase === 'bid') {
      const m = recall('spades', () => ({ n: 0, bias: 0, people: 0 }));
      // Learned: how many tricks our bids have been off by, on average.
      const others = s.bids.reduce((a, b, i) => a + (i === seat || b === null ? 0 : b), 0);
      let bid = Math.round(hardBid(s, seat) + Math.max(-1.5, Math.min(1.5, m.bias)));
      bid = Math.min(bid, Math.max(1, 13 - others));
      return { type: 'bid', n: Math.max(1, Math.min(13, bid)) };
    }
    return { type: 'play', id: imagine(game, s, seat, rng, spadesLegal(s, seat), spadesHard, spadesValue, 450, MARGIN_S).id };
  };
}

// After every hand: how far off were computer bids (to correct them)?
function spadesObserve(prev, s, info) {
  if (prev.phase !== 'play' || s.phase === 'play') return;
  const m = recall('spades', () => ({ n: 0, bias: 0, people: 0 }));
  for (let p = 0; p < 4; p++) {
    if (s.bids[p] === null || s.bids[p] === 0) continue;
    if (!info.setup.humans.includes(p) && info.level === 'superhard') { m.n++; m.bias = blend(m.bias, s.tricks[p] - s.bids[p], m.n, 40); }
  }
  keep('spades');
}

// ----- Hearts -----
const heartsValue = (before, after, seat) => {
  const d = after.scores.map((x, i) => x - before.scores[i]);
  const others = (d.reduce((a, b) => a + b, 0) - d[seat]) / 3;
  return others - d[seat];
};

function heartsSuper(game) {
  return (s, seat, rng) => {
    if (s.phase === 'pass') return { type: 'pass', ids: hardPass(s.hands[seat]) };
    const legal = heartsLegal(s, seat);
    // Learned: if people here like to shoot the moon and one of them has all
    // the points so far, take a point to stop it.
    const m = recall('hearts', () => ({ hands: 0, moons: 0 }));
    const rate = m.hands ? m.moons / m.hands : 0;
    const shooter = s.taken.findIndex((t, p) => p !== seat && t >= 8 && s.taken.every((x, q) => q === p || x === 0));
    if (rate > 0.08 && shooter >= 0 && s.humans.includes(shooter) && s.trick.length) {
      const pts = s.trick.some((t) => t.card.s === 'H' || t.card.id === 'S12');
      const led = s.trick[0].card.s;
      const win = legal.filter((c) => c.s === led && s.trick.every((t) => t.card.s !== led || t.card.r < c.r));
      if (pts && win.length) return { type: 'play', id: win[0].id };
    }
    return { type: 'play', id: imagine(game, s, seat, rng, legal, heartsHard, heartsValue, 450, MARGIN_H).id };
  };
}

function heartsObserve(prev, s, info) {
  if (prev.phase !== 'play' || s.phase === 'play' || !s.lastHand) return;
  const m = recall('hearts', () => ({ hands: 0, moons: 0 }));
  m.hands++;
  if (s.lastHand.moon >= 0 && info.setup.humans.includes(s.lastHand.moon)) m.moons++;
  if (m.hands > 200) { m.hands /= 2; m.moons /= 2; }
  keep('hearts');
}

// ----- Rummy -----
const val = (c) => (c.r === 14 ? 1 : c.r);

function rummySuper(game, hard) {
  return (s, seat, rng) => {
    const hand = s.hands[seat];
    if (s.phase === 'draw') return hard(s, seat, rng);
    const m = findMeld(hand);
    if (m) return { type: 'meld', ids: m.map((c) => c.id) };
    const lay = hand.map((c) => ({ c, meld: s.melds.find((x) => meldKind([...x.cards, c])) })).find((x) => x.meld);
    if (lay) return { type: 'layoff', id: lay.c.id, meld: lay.meld.id };
    // Discard: keep cards with the most live outs; avoid feeding the next
    // player what they collect (learned: sets vs runs), and dump high cards
    // in case the deck runs out.
    const learned = recall('rummy', () => ({ sets: 1, runs: 1 }));
    const setLean = learned.sets / (learned.sets + learned.runs);
    const seen = new Set([...hand, ...s.discard, ...s.melds.flatMap((x) => x.cards)].map((c) => c.id));
    const hidden = makeDeck().filter((c) => !seen.has(c.id));
    const next = (seat + 1) % s.seats;
    const theirs = (s.pickups || []).filter((p) => p.seat === next).map((p) => ({ r: Number(p.id.slice(1)), s: p.id[0] }));
    const pool = hand.filter((c) => c.id !== s.took || hand.length === 1);
    const score = (c) => {
      const rest = hand.filter((d) => d !== c);
      const sameRank = rest.filter((d) => d.r === c.r).length;
      const near = rest.filter((d) => d.s === c.s && Math.abs(val(d) - val(c)) <= 2).length;
      let outs = 0;
      if (sameRank) outs += hidden.filter((h) => h.r === c.r).length * 1.2;
      if (near) outs += hidden.filter((h) => h.s === c.s && Math.abs(val(h) - val(c)) <= 2 && val(h) !== val(c)).length;
      let feed = 0;
      for (const w of theirs) {
        if (w.r === c.r) feed += 10 * (0.5 + setLean);
        if (w.s === c.s && Math.abs((w.r === 14 ? 1 : w.r) - val(c)) <= 2) feed += 10 * (1.5 - setLean);
      }
      if (s.melds.some((x) => meldKind([...x.cards, c]))) feed += 6;
      return Math.min(10, val(c)) * 0.6 + (outs === 0 ? 18 : 0) - 3.5 * outs - feed;
    };
    const pick = pool.reduce((a, c) => (score(c) > score(a) ? c : a));
    return { type: 'discard', id: pick.id };
  };
}

// What people here put down: sets or runs.
function rummyObserve(prev, s, info) {
  if (s.melds.length <= prev.melds.length) return;
  const m = s.melds[s.melds.length - 1];
  if (!info.setup.humans.includes(m.owner)) return;
  const learned = recall('rummy', () => ({ sets: 1, runs: 1 }));
  if (m.cards.every((c) => c.r === m.cards[0].r)) learned.sets++; else learned.runs++;
  keep('rummy');
}

// Give a game a Super hard level on top of its own Easy/Normal/Hard, and let it
// watch every move (observe) so it can learn.
function install(game, superBot, observe) {
  if (game.superHard) return;
  const base = game.bot;
  game.superHard = true;
  game.bot = (s, seat, rng = Math.random, level = 'normal') => (level === 'superhard' ? superBot(s, seat, rng) : base(s, seat, rng, level));
  game.observe = observe;
}

export function installSuperHard({ spades, hearts, rummy }) {
  install(spades, spadesSuper(spades), spadesObserve);
  install(hearts, heartsSuper(hearts), heartsObserve);
  const rummyHard = rummy.bot;
  install(rummy, rummySuper(rummy, (s, seat, rng) => rummyHard(s, seat, rng, 'hard')), rummyObserve);
}
