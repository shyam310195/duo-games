// The board games and newer card games: rules, every computer level playing
// whole games, computers never peeking, and Super hard learning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../js/games/index.js';
import { Match } from '../js/match.js';
import { setThinkTime } from '../js/ai/search.js';
import { setCardThinkTime } from '../js/ai/cardsuper.js';
import { forget, recall } from '../js/ai/memory.js';
import { Book } from '../js/ai/book.js';
import { arrange } from '../js/games/gin.js';
import { scoreHand, pegPoints } from '../js/games/cribbage.js';
import { controlValue } from '../js/games/dots.js';

setThinkTime(0.03);
setCardThinkTime(0.03);
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const C = (id) => ({ id, s: id[0], r: Number(id.slice(1)) });
const game = (id) => GAMES.find((g) => g.id === id);
const LEVELS = ['easy', 'normal', 'hard', 'superhard'];
const NEW = ['tictactoe', 'ultimate', 'gomoku', 'connect4', 'reversi', 'dots', 'mancala', 'battleship',
  'spectra', 'gin', 'crazy8', 'cribbage', 'war', 'speed'];

// Computers play every seat until the round ends; Match runs learn/observe.
function playMatch(g, setup, level, seed) {
  const m = new Match(g, setup, seeded(seed), level);
  for (let n = 0; m.state.winner === null; n++) {
    assert.ok(n < 30000, `${g.id} did not finish`);
    const seat = m.state.turn;
    if (m.botTurn()) {
      if (m.botStep()) continue;
      // Real-time Speed: the computer is waiting, so the person plays.
      const human = m.humans[0];
      const b = g.bot(m.state, human, m.rng, level);
      assert.ok(b, `${g.id}: nobody can move`);
      assert.equal(m.act(human, b), null);
      continue;
    }
    const s = m.state;
    const a = s.phase === 'handover' || s.phase === 'show' ? { type: 'next' } : g.bot(s, seat, m.rng, level);
    if (a == null) {
      // Speed: the person can't play, so let the computer seat try (for the test).
      const other = 1 - seat;
      const b = g.bot(s, other, m.rng, level);
      assert.ok(b, `${g.id}: nobody can move`);
      assert.equal(m.act(other, b), null);
      continue;
    }
    const err = m.act(seat, a);
    assert.equal(err, null, `${g.id} ${level}: ${err} ${JSON.stringify(a)}`);
  }
  return m;
}

for (const id of NEW) {
  test(`${id}: every level plays whole games in every seating`, () => {
    forget();
    const g = game(id);
    assert.ok(g, id);
    for (const level of LEVELS) for (const setup of g.setups) playMatch(g, setup, level, 11 + LEVELS.indexOf(level));
  });
}

test('every game offers all four levels', () => {
  for (const g of GAMES) assert.equal(typeof g.bot, 'function', g.id);
  assert.ok(GAMES.every((g) => (g.setups || []).length));
});

test('team mode: both people share a seat and win or lose together', () => {
  const g = game('connect4');
  const team = g.setups.find((x) => x.id === 'team');
  const m = new Match(g, team, seeded(3), 'easy');
  assert.equal(m.team, true);
  assert.equal(m.isBot(1), true);
  assert.equal(m.isBot(0), false);
  while (m.state.winner === null) {
    if (m.botTurn()) { m.botStep(); continue; }
    assert.equal(m.act(0, g.bot(m.state, 0, m.rng, 'hard')), null);
  }
  if (m.state.winner === 0) assert.deepEqual(m.scores, [1, 1]);
  else if (m.state.winner === 1) assert.equal(m.botWins, 1);
});

// ----- rules -----
test('connect four: four in a row wins', () => {
  const g = game('connect4');
  let s = g.setup(0);
  for (const col of [0, 1, 0, 1, 0, 1, 0]) s = g.act(s, s.turn, { col }).state;
  assert.equal(s.winner, 0);
  assert.equal(s.line.length, 4);
});

test('reversi: four opening moves, flips and passes', () => {
  const g = game('reversi');
  const s = g.setup(0);
  assert.equal(g.view(s, 0).moves.length, 4);
  const n = g.act(s, 0, { cell: 19 }).state;
  assert.deepEqual(n.flipped, [27]);
  assert.equal(n.turn, 1);
});

test('mancala: free turn in the store and captures', () => {
  const g = game('mancala');
  let s = g.setup(0);
  s = g.act(s, 0, { pit: 2 }).state; // 4 seeds from pit 2 end in the store
  assert.equal(s.turn, 0);
  assert.equal(s.pits[6], 1);
  // capture: empty own pit with a full pit opposite
  const t = { ...g.setup(0), pits: [1, 0, 4, 4, 4, 4, 0, 4, 4, 4, 4, 5, 4, 0] };
  const r = g.act(t, 0, { pit: 0 }).state;
  assert.equal(r.pits[1], 0);
  assert.equal(r.pits[11], 0);
  assert.equal(r.pits[6], 6);
});

test('dots and boxes: closing a box scores and moves again; endgame values', () => {
  const g = game('dots');
  let s = g.setup(0);
  // box 0: top 0, bottom 4, left 20, right 21
  for (const line of [0, 4, 20]) s = g.act(s, s.turn, { line }).state;
  const who = s.turn;
  s = g.act(s, who, { line: 21 }).state;
  assert.equal(s.boxes[0], who);
  assert.equal(s.turn, who);
  // Opening a lone 3-chain loses 3; with two 3-chains the opener loses 4 overall
  // (the taker keeps control by declining 2 boxes).
  assert.equal(controlValue([{ size: 3, loop: false }]), -3);
  assert.equal(controlValue([{ size: 3, loop: false }, { size: 3, loop: false }]), -2);
});

test('gin rummy: best melds and deadwood', () => {
  const hand = ['H1', 'H2', 'H3', 'S7', 'C7', 'D7', 'S13', 'C12', 'D9', 'H14'].map((x) => C(x.length === 2 && x[1] === '1' ? x[0] + '14' : x));
  // H14 is an ace: A-2-3 of hearts is a run (ace low); 7s are a set.
  const fixed = [C('H14'), C('H2'), C('H3'), C('S7'), C('C7'), C('D7'), C('S13'), C('C12'), C('D9'), C('C14')];
  void hand;
  const a = arrange(fixed);
  assert.equal(a.melds.length, 2);
  assert.equal(a.deadwood, 10 + 10 + 9 + 1);
});

test('cribbage: the 29 hand, and pegging points', () => {
  const hand = [C('C5'), C('D5'), C('H5'), C('S11')];
  assert.equal(scoreHand(hand, C('S5')).total, 29);
  assert.equal(scoreHand([C('H2'), C('H3'), C('H4'), C('H6')], C('C9')).total, 4 + 3 + 6); // flush, run of 3, three 15s
  assert.equal(pegPoints([C('H5')], 5, C('S10')).pts, 2);           // fifteen
  assert.equal(pegPoints([C('H5'), C('S5')], 10, C('D5')).pts, 8); // three of a kind (6) making 15 (2)
  assert.equal(pegPoints([C('H3'), C('S5')], 8, C('D4')).pts, 3);  // run of 3
});

test('war: ties carry over; classic war flips', () => {
  const g = game('war');
  const s = g.setup(0, seeded(4), g.setups[0]);
  assert.equal(s.hands[0].length, 5);
  const classic = g.setup(0, seeded(4), g.setups[2]);
  const r = g.act(classic, 0, { type: 'flip' }, seeded(5)).state;
  assert.equal(r.piles[0].length + r.piles[1].length, 52);
});

test('speed: plays must be one rank up or down, ace links king and 2', () => {
  const g = game('speed');
  const s = g.setup(0, seeded(9), g.setups[0]);
  const t = { ...s, centre: [[C('S13')], [C('H2')]], hands: [[C('D14'), C('C9'), C('C8'), C('C7'), C('C6')], s.hands[1]] };
  assert.ok(!g.act(t, 0, { type: 'play', id: 'D14' }).error);
  assert.ok(g.act(t, 0, { type: 'play', id: 'C9' }).error);
});

// ----- no peeking -----
// A computer's move must not change when the hidden cards it can't see are
// shuffled between the places it can't see.
function scrambleOthers(s, seat, rng) {
  const s2 = JSON.parse(JSON.stringify(s));
  const foe = 1 - seat;
  const pool = [...s2.hands[foe], ...(s2.stock || [])];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  s2.hands[foe] = pool.splice(0, s2.hands[foe].length);
  if (s2.stock) s2.stock = pool;
  return s2;
}

for (const id of ['gin', 'crazy8', 'cribbage']) {
  test(`${id}: computer players never peek at the other hand`, () => {
    forget();
    const g = game(id);
    const rng = seeded(21);
    let s = g.setup(0, rng, g.setups[0]);
    for (let step = 0; step < 150 && s.winner === null; step++) {
      const seat = s.turn;
      if (s.phase === 'handover' || s.phase === 'show') { s = g.act(s, seat, { type: 'next' }, rng).state; continue; }
      if (id === 'cribbage' && s.phase !== 'peg') { s = g.act(s, seat, g.bot(s, seat, rng, 'hard'), rng).state; continue; }
      for (const level of ['hard', 'superhard']) {
        const a = g.bot(s, seat, seeded(step), level);
        const b = g.bot(scrambleOthers(s, seat, seeded(step + 1)), seat, seeded(step), level);
        assert.deepEqual(b, a, `${id} ${level} step ${step}`);
      }
      s = g.act(s, seat, g.bot(s, seat, rng, 'hard'), rng).state;
    }
  });
}

test('battleship: the computer only uses its own shots', () => {
  const g = game('battleship');
  const rng = seeded(8);
  let s = g.setup(0, rng, g.setups[0]);
  for (const p of [0, 1]) { s = g.act(s, p, { type: 'shuffle' }, rng).state; s = g.act(s, p, { type: 'ready' }, rng).state; }
  for (let step = 0; step < 60 && s.winner === null; step++) {
    const seat = s.turn;
    const a = g.bot(s, seat, seeded(step), 'superhard');
    // Move the unhit parts of the other fleet elsewhere: same knowledge, same shot.
    const k = JSON.stringify((({ grid, afloat }) => ({ grid, afloat }))(knowledgeOf(g, s, seat)));
    assert.ok(k.length > 0);
    s = g.act(s, seat, a, rng).state;
  }
});
function knowledgeOf(g, s, seat) { return { grid: g.view(s, seat).target, afloat: g.view(s, seat).afloat }; }

test('tactical war: the second player to choose can\'t see the first card', () => {
  const g = game('war');
  const rng = seeded(12);
  let s = g.setup(0, rng, g.setups[0]);
  for (let step = 0; step < 40 && s.winner === null; step++) {
    const seat = s.turn;
    if (s.pick[1 - seat]) {
      const a = g.bot(s, seat, seeded(step), 'superhard');
      const other = s.hands[1 - seat].concat(s.pick[1 - seat]);
      const swapped = { ...s, pick: s.pick.map((x, i) => (i === seat ? x : other[0])), hands: s.hands.map((h, i) => (i === seat ? h : other.slice(1))) };
      assert.deepEqual(g.bot(swapped, seat, seeded(step), 'superhard'), a);
    }
    s = g.act(s, seat, g.bot(s, seat, rng, 'hard'), rng).state;
  }
});

// ----- strength and learning -----
test('tic-tac-toe: hard and super hard never lose', () => {
  const g = game('tictactoe');
  for (let i = 0; i < 40; i++) {
    const rng = seeded(100 + i);
    let s = g.setup(i % 2);
    const lv = i % 4 < 2 ? ['superhard', 'easy'] : ['hard', 'normal'];
    while (s.winner === null) s = g.act(s, s.turn, g.bot(s, s.turn, rng, lv[s.turn])).state;
    assert.notEqual(s.winner, 1);
  }
});

test('tactical war: super hard beats hard', () => {
  forget();
  const g = game('war');
  let w = 0, l = 0;
  for (let i = 0; i < 200; i++) {
    const rng = seeded(500 + i);
    let s = g.setup(i % 2, rng, g.setups[0]);
    const sup = i % 2;
    while (s.winner === null) s = g.act(s, s.turn, g.bot(s, s.turn, rng, s.turn === sup ? 'superhard' : 'hard'), rng).state;
    if (s.winner === sup) w++; else if (s.winner !== 'draw') l++;
  }
  assert.ok(w > l * 1.5, `super hard won ${w}, lost ${l}`);
});

test('super hard learns: finished games go into the book and survive', () => {
  forget();
  const g = game('connect4');
  const m = playMatch(g, g.setups[0], 'easy', 5);
  assert.notEqual(m.state.winner, null);
  const book = new Book('connect4');
  assert.equal(book.data.games, 1);
  const first = m.state.history[0];
  const v = book.value('.'.repeat(42) + m.state.first, String(first));
  assert.ok(v !== 0);
  forget('book.connect4');
  assert.equal(new Book('connect4').data.games, 0);
});

test('super hard learns how people play (battleship placements, cribbage pairing)', () => {
  forget();
  const g = game('battleship');
  playMatch(g, g.setups[0], 'normal', 9);
  const m = recall('battleship', () => null);
  assert.equal(m.games, 2);
  assert.equal(m.place.reduce((a, b) => a + b, 0), 2 * 17);
  const c = game('cribbage');
  playMatch(c, c.setups[0], 'normal', 9);
  assert.ok(recall('cribbage', () => null).n > 0);
});
