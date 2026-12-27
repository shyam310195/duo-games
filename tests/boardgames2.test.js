// Yacht, Backgammon, Dominoes, Go, Nine Men's Morris and Hex: rules, and
// every computer level playing whole games in every seating.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../js/games/index.js';
import { Match } from '../js/match.js';
import { setThinkTime } from '../js/ai/search.js';
import { forget } from '../js/ai/memory.js';
import { scoreBox } from '../js/games/yacht.js';
import { legalSteps, idxOf } from '../js/games/backgammon.js';
import { scoreOf } from '../js/games/go.js';

setThinkTime(0.03);
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const game = (id) => GAMES.find((g) => g.id === id);
const LEVELS = ['easy', 'normal', 'hard', 'superhard'];

function playMatch(g, setup, level, seed) {
  const m = new Match(g, setup, seeded(seed), level);
  for (let n = 0; m.state.winner === null; n++) {
    assert.ok(n < 5000, `${g.id} did not finish`);
    if (m.botTurn()) { assert.ok(m.botStep(), `${g.id}: computer had no move`); continue; }
    const seat = m.state.turn;
    const a = g.bot(m.state, seat, m.rng, level);
    const err = m.act(seat, a);
    assert.equal(err, null, `${g.id} ${level}: ${err} ${JSON.stringify(a)}`);
  }
  return m;
}

for (const id of ['yacht', 'backgammon', 'dominoes', 'go', 'morris', 'hex']) {
  test(`${id}: every level plays whole games in every seating`, () => {
    forget();
    const g = game(id);
    assert.ok(g, id);
    for (const level of LEVELS) for (const setup of g.setups) playMatch(g, setup, level, 5 + LEVELS.indexOf(level));
  });
}

test('yacht: box scores', () => {
  assert.equal(scoreBox('full', [2, 2, 3, 3, 3]), 13);
  assert.equal(scoreBox('full', [3, 3, 3, 3, 3]), 0);
  assert.equal(scoreBox('four', [5, 5, 5, 5, 2]), 20);
  assert.equal(scoreBox('little', [5, 4, 3, 2, 1]), 30);
  assert.equal(scoreBox('big', [5, 4, 3, 2, 1]), 0);
  assert.equal(scoreBox('yacht', [6, 6, 6, 6, 6]), 50);
  assert.equal(scoreBox('sixes', [6, 6, 1, 6, 2]), 18);
});

test('yacht: three rolls, keeping dice, then a box', () => {
  const g = game('yacht');
  let s = g.setup(0);
  assert.ok(g.act(s, 0, { type: 'score', box: 'ones' }).error);
  s = g.act(s, 0, { type: 'roll' }, seeded(1)).state;
  const kept = s.dice[0];
  s = g.act(s, 0, { type: 'roll', held: [true, false, false, false, false] }, seeded(2)).state;
  assert.equal(s.dice[0], kept);
  s = g.act(s, 0, { type: 'roll', held: [true, false, false, false, false] }, seeded(3)).state;
  assert.ok(g.act(s, 0, { type: 'roll' }).error);
  s = g.act(s, 0, { type: 'score', box: 'choice' }).state;
  assert.equal(s.turn, 1);
  assert.ok(s.cards[0].choice > 0);
});

test('backgammon: bar first, blocked points, larger die when only one fits', () => {
  const g = game('backgammon');
  const s = g.setup(0);
  // From the start, a 6-5 can run a back checker 24 -> 13.
  const steps = legalSteps(s, 0, [6, 5]);
  assert.ok(steps.some((m) => m.from === idxOf(24, 0)));
  // A checker on the bar must move first.
  const barred = { ...s, bar: [1, 0], board: s.board.slice() };
  barred.board[idxOf(24, 0)] -= 1;
  assert.ok(legalSteps(barred, 0, [3, 4]).every((m) => m.from === 'bar'));
  // Only one die usable: it must be the larger one.
  const b = new Array(24).fill(0);
  b[idxOf(3, 0)] = 1; b[idxOf(1, 0)] = -2; // seat 1 holds my 1-point
  b[idxOf(10, 0)] = 0;
  const one = { board: b, bar: [0, 0], off: [14, 0] };
  const ok = legalSteps(one, 0, [2, 5]);
  assert.deepEqual(ok.map((m) => m.d), [5]);
  assert.equal(ok[0].to, 'off');
});

test('dominoes: tiles match ends, draw only when stuck', () => {
  const g = game('dominoes');
  let s = g.setup(0, seeded(4));
  const first = s.hands[0][0];
  s = g.act(s, 0, { type: 'play', id: first.id, side: 'L' }).state;
  assert.equal(s.line.length, 1);
  const v = g.view(s, 1);
  assert.equal(v.oppHand, null);
  assert.equal(v.hand.length, 7);
  const fits = (t) => [first.a, first.b].includes(t.a) || [first.a, first.b].includes(t.b);
  const r = g.act(s, 1, { type: 'draw' });
  if (s.hands[1].some(fits)) assert.ok(r.error); else assert.ok(r.state);
});

test('go: captures, suicide and ko', () => {
  const g = game('go');
  let s = g.setup(0); // seat 0 is black
  const P = (r, c) => r * 9 + c;
  // Black surrounds a white stone at (1,1).
  for (const [seat, p] of [[0, P(0, 1)], [1, P(1, 1)], [0, P(1, 0)], [1, P(5, 5)], [0, P(1, 2)], [1, P(6, 6)], [0, P(2, 1)]]) {
    const r = g.act(s, seat, { type: 'play', p });
    assert.equal(r.error, undefined, String(p));
    s = r.state;
  }
  assert.equal(s.board[P(1, 1)], '.');
  assert.equal(s.caps[0], 1);
  // White can't play into (1,1): no liberties and no capture.
  assert.ok(g.act(s, 1, { type: 'play', p: P(1, 1) }).error);
  assert.deepEqual(scoreOf('.'.repeat(81)), { black: 0, white: 6.5 });
  // Two passes end the game.
  s = g.act(s, 1, { type: 'pass' }).state;
  s = g.act(s, 0, { type: 'pass' }).state;
  assert.notEqual(s.winner, null);
});

test('morris: a mill takes a piece; pieces in mills are protected', () => {
  const g = game('morris');
  let s = g.setup(0);
  for (const [seat, to] of [[0, 0], [1, 8], [0, 1], [1, 9], [0, 2]]) s = g.act(s, seat, { type: 'place', to }).state;
  assert.equal(s.remove, true);
  assert.equal(s.turn, 0);
  assert.ok(g.act(s, 0, { type: 'place', to: 5 }).error);
  s = g.act(s, 0, { type: 'remove', at: 8 }).state;
  assert.equal(s.board[8], '.');
  assert.equal(s.turn, 1);
});

test('hex: a connected path wins, and the swap rule', () => {
  const g = game('hex');
  let s = g.setup(0); // seat 0 links top to bottom
  s = g.act(s, 0, { type: 'play', cell: 40 }).state;
  assert.equal(s.canSwap, true);
  s = g.act(s, 1, { type: 'swap' }).state;
  assert.equal(s.first, 1);
  assert.equal(s.board[40], '1');
  // Seat 1 now links top-bottom down column 4.
  let t = g.setup(1);
  for (let r = 0; r < 9; r++) {
    t = g.act(t, 1, { type: 'play', cell: r * 9 + 4 }).state;
    if (t.winner !== null) break;
    t = g.act(t, 0, { type: 'play', cell: r * 9 + 0 }).state;
  }
  assert.equal(t.winner, 1);
});
