// Hold'em, Blackjack, Go Fish, Cheat, Word Duel and Hangman: rules, and every
// computer level playing whole games in every seating.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../js/games/index.js';
import { Match } from '../js/match.js';
import { forget } from '../js/ai/memory.js';
import { evalHand, handName } from '../js/games/holdem.js';
import { handValue } from '../js/games/blackjack.js';
import { marks } from '../js/games/wordduel.js';
import { ANSWERS, isWord } from '../js/games/words5.js';

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const game = (id) => GAMES.find((g) => g.id === id);
const LEVELS = ['easy', 'normal', 'hard', 'superhard'];
const C = (txt) => txt.split(' ').map((t) => ({ id: t, s: t[0], r: +t.slice(1) }));

function playMatch(g, setup, level, seed) {
  const m = new Match(g, setup, seeded(seed), level);
  for (let n = 0; m.state.winner === null; n++) {
    assert.ok(n < 8000, `${g.id} did not finish`);
    if (m.botTurn()) { assert.ok(m.botStep(), `${g.id}: computer had no move`); continue; }
    const seat = m.state.turn;
    const a = g.bot(m.state, seat, m.rng, level);
    const err = m.act(seat, a);
    assert.equal(err, null, `${g.id} ${level}: ${err} ${JSON.stringify(a)}`);
  }
  return m;
}

for (const id of ['holdem', 'blackjack', 'gofish', 'cheat', 'wordduel', 'hangman']) {
  test(`${id}: every level plays whole games in every seating`, () => {
    forget();
    const g = game(id);
    assert.ok(g, id);
    for (const level of LEVELS) for (const setup of g.setups || [null]) playMatch(g, setup, level, 3 + LEVELS.indexOf(level));
  });
}

test('holdem: hand ranking', () => {
  const flush = evalHand(C('H2 H7 H9 H11 H4 S13 D13'));
  const straight = evalHand(C('S5 H6 D7 C8 S9 H13 D2'));
  const wheel = evalHand(C('S14 H2 D3 C4 S5 H13 D9'));
  const twoPair = evalHand(C('S13 H13 D4 C4 S9 H2 D7'));
  const twoPairLow = evalHand(C('S13 H13 D4 C4 S8 H2 D7'));
  const fullHouse = evalHand(C('S13 H13 D13 C4 S4 H2 D7'));
  assert.equal(handName(flush), 'Flush');
  assert.ok(fullHouse > flush && flush > straight && straight > wheel && wheel > twoPair);
  assert.ok(twoPair > twoPairLow, 'kicker decides');
});

test('blackjack: aces count 1 or 11', () => {
  assert.equal(handValue(C('S14 H13')), 21);
  assert.equal(handValue(C('S14 H14 D9')), 21);
  assert.equal(handValue(C('S10 H9 D5')), 24);
});

test('wordduel: marks handle repeated letters', () => {
  assert.equal(marks('speed', 'abide'), 'bbyby');
  assert.equal(marks('eerie', 'crane'), 'bbybg');
  assert.equal(marks('crane', 'crane'), 'ggggg');
  assert.ok(ANSWERS.every(isWord), 'every answer is a valid guess');
  assert.ok(!isWord('zzzzz'));
});

test('cheat: a caught lie hands over the pile', () => {
  const g = game('cheat');
  let s = g.setup(0, seeded(1), g.setups[0]);
  const fake = s.hands[0].find((c) => c.r !== 14);
  s = g.act(s, 0, { type: 'play', ids: [fake.id] }).state;
  assert.equal(s.phase, 'judge');
  const before = s.hands[0].length;
  s = g.act(s, 1, { type: 'call' }).state;
  assert.equal(s.hands[0].length, before + 1);
  assert.equal(s.reveal.lied, true);
  assert.equal(s.turn, 1, 'the caller plays next');
});

test('cheat: computers never peek at hands', () => {
  const g = game('cheat');
  for (let seed = 1; seed < 30; seed++) {
    let s = g.setup(0, seeded(seed), g.setups[1]);
    for (let n = 0; n < 60 && s.winner === null; n++) {
      if (s.phase === 'judge') {
        // Shuffle the other hands: the decision must not change.
        const a = g.bot(s, s.turn, seeded(seed), 'hard');
        const mixed = { ...s, hands: s.hands.map((h, i) => (i === s.turn ? h : h.map((c, j) => s.hands[(i + 1) % s.seats === s.turn ? (i + 2) % s.seats : (i + 1) % s.seats][j] || c))) };
        if (mixed.hands.every((h, i) => h.length === s.hands[i].length)) assert.deepEqual(g.bot(mixed, s.turn, seeded(seed), 'hard'), a);
      }
      s = g.act(s, s.turn, g.bot(s, s.turn, seeded(seed + n), 'normal')).state;
    }
  }
});
