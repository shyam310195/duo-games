import { test } from 'node:test';
import assert from 'node:assert/strict';
import spades from '../js/games/spades.js';
import hearts from '../js/games/hearts.js';
import rummy from '../js/games/rummy.js';
import { Match } from '../js/match.js';

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function play(g, setup, levels, seed) {
  const rng = seeded(seed);
  let s = g.setup(seed % 2, rng, setup);
  for (let n = 0; s.winner === null; n++) {
    assert.ok(n < 50000, 'game did not finish');
    const seat = s.turn;
    const a = s.phase === 'handover' ? { type: 'next' } : g.bot(s, seat, rng, levels[seat]);
    const r = g.act(s, seat, a, rng);
    assert.ok(!r.error, `${g.id} ${levels[seat]}: ${r.error}`);
    s = r.state;
  }
  return s;
}

test('every level plays legal moves to the end of every game', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    for (let seed = 1; seed <= 5; seed++) {
      for (const setup of spades.setups) play(spades, setup, Array(4).fill(level), seed);
      play(hearts, hearts.setups[0], Array(4).fill(level), seed);
      for (const setup of rummy.setups) play(rummy, setup, Array(setup.seats).fill(level), seed);
    }
  }
});

test('spades: hard team beats normal team, normal beats easy', () => {
  const rate = (A, B, n = 120) => {
    let w = 0;
    for (let i = 0; i < n; i++) {
      const flip = i % 2;
      const s = play(spades, spades.setups[0], [0, 1, 2, 3].map((x) => (x % 2 === flip ? A : B)), 2000 + i);
      if (s.winner[0] % 2 === flip) w++;
    }
    return w / n;
  };
  assert.ok(rate('hard', 'normal') > 0.58);
  assert.ok(rate('normal', 'easy') > 0.7);
});

test('hearts: one hard player wins more than its share against normal', () => {
  let w = 0;
  const n = 120;
  for (let i = 0; i < n; i++) {
    const seat = i % 4;
    const s = play(hearts, hearts.setups[0], [0, 1, 2, 3].map((x) => (x === seat ? 'hard' : 'normal')), 3000 + i);
    if (s.winner.includes(seat)) w++;
  }
  assert.ok(w / n > 0.33, `hard won ${w}/${n}`); // a fair share is 25%
});

test('rummy: hard beats normal, normal beats easy (head to head)', () => {
  const rate = (A, B, n = 300) => {
    let w = 0;
    for (let i = 0; i < n; i++) {
      const seat = i % 2;
      const s = play(rummy, rummy.setups[0], [0, 1].map((x) => (x === seat ? A : B)), 4000 + i);
      if (s.winner === seat) w++;
    }
    return w / n;
  };
  assert.ok(rate('hard', 'normal') > 0.5);
  assert.ok(rate('normal', 'easy') > 0.7);
});

// Computer players must decide only from what their seat can see: swapping
// the cards between the *other* players' hands must not change the move.
test('hard computer players never peek at other hands', () => {
  const scramble = (s, seat, rng) => {
    const others = s.hands.map((_, i) => i).filter((i) => i !== seat);
    const pool = others.flatMap((i) => s.hands[i]);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const hands = s.hands.slice();
    for (const i of others) hands[i] = pool.splice(0, s.hands[i].length);
    return { ...s, hands };
  };
  for (const [g, setup] of [[spades, spades.setups[0]], [hearts, hearts.setups[0]], [rummy, rummy.setups[2]]]) {
    const rng = seeded(77);
    let s = g.setup(0, rng, setup);
    for (let step = 0; step < 300 && s.winner === null; step++) {
      const seat = s.turn;
      if (s.phase === 'handover') { s = g.act(s, seat, { type: 'next' }, rng).state; continue; }
      const a = g.bot(s, seat, seeded(step), 'hard');
      const b = g.bot(scramble(s, seat, seeded(step + 1)), seat, seeded(step), 'hard');
      assert.deepEqual(b, a, `${g.id} step ${step}`);
      s = g.act(s, seat, a, rng).state;
    }
  }
});

test('match passes its level to the computer players', () => {
  const m = new Match(hearts, hearts.setups[0], seeded(5), 'hard');
  assert.equal(m.snapshot(0).level, 'hard');
  let guard = 0;
  while (m.state.winner === null && guard++ < 20000) {
    if (m.botTurn()) { m.botStep(); continue; }
    const seat = m.state.turn;
    const a = m.state.phase === 'handover' ? { type: 'next' } : hearts.bot(m.state, seat, m.rng);
    assert.equal(m.act(seat, a), null);
  }
  assert.notEqual(m.state.winner, null);
});
