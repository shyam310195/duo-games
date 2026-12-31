// Sugar Trail: card moves, special squares, whole games, and the computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../js/match.js';
import g, { SQUARES, SHOP, START, SHORTCUTS, HONEY, TREATS, makeDeck, travel, bot } from '../js/games/sugartrail.js';

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const LEVELS = ['easy', 'normal', 'hard', 'superhard'];
const one = (what) => ({ id: 'x', kind: 'one', what });
const two = (what) => ({ id: 'y', kind: 'two', what });
const to = (i) => one(SQUARES[i]); // a single that lands on i from the square before it
const classic = g.setups[0], pick = g.setups[1];
const topCard = (s, card) => ({ ...s, deck: [...s.deck, card] });

test('every seating and level plays whole games', () => {
  for (const setup of g.setups) for (const level of LEVELS) {
    const m = new Match(g, setup, seeded(9), level);
    for (let n = 0; m.state.winner === null; n++) {
      assert.ok(n < 500, 'did not finish');
      const s = m.state;
      if (m.botTurn()) { m.botStep(); } else assert.equal(m.act(s.turn, bot(s, s.turn, m.rng, level)), null);
      const t = m.state;
      const cards = [...t.deck, ...t.discard, ...t.hands.flat()];
      assert.equal(new Set(cards.map((c) => c.id)).size, 60, 'no card lost or doubled');
      assert.equal(cards.length, 60);
    }
    assert.equal(m.state.pos[m.state.winner], SHOP);
  }
});

test('cards move to the right square', () => {
  assert.equal(SQUARES.length, SHOP);
  assert.equal(makeDeck().length, 60);
  assert.equal(travel(START, one('red')).to, 0);
  const second = SQUARES.indexOf('red', 1);
  assert.equal(travel(START, two('red')).to, second);
  assert.equal(travel(0, one('red')).to, second);
  for (const t of TREATS) {
    const card = { id: t.id, kind: 'treat', what: t.id };
    assert.equal(travel(START, card).to, t.at);
    assert.equal(travel(SHOP - 1, card).to, t.at, 'treats can send you back');
  }
  assert.equal(travel(SHOP - 1, one('red')).event, 'shop');
});

test('special squares do not overlap', () => {
  const all = [...HONEY, ...SHORTCUTS.flatMap((x) => [x.from, x.to]), ...TREATS.map((t) => t.at)];
  assert.equal(new Set(all).size, all.length);
});

test('shortcuts carry you on', () => {
  for (const x of SHORTCUTS) {
    let s = { ...g.setup(0, seeded(1), classic), pos: [x.from - 1, START] };
    s = g.act(topCard(s, to(x.from)), 0, { type: 'draw' }).state;
    assert.equal(s.pos[0], x.to);
    assert.equal(s.last.event, 'shortcut');
  }
});

test('honey: miss one turn, even when both are stuck', () => {
  const [h, h2] = HONEY;
  let s = { ...g.setup(0, seeded(1), classic), pos: [h - 1, 0] };
  s = g.act(topCard(s, to(h)), 0, { type: 'draw' }).state;
  assert.equal(s.turn, 1);
  const free = g.act(topCard(s, to(1)), 1, { type: 'draw' }).state;
  assert.equal(free.turn, 1, 'player 0 sits out');
  assert.deepEqual(free.stuck, [false, false]);
  assert.equal(g.act(topCard(free, to(2)), 1, { type: 'draw' }).state.turn, 0, 'only once');
  const both = g.act(topCard({ ...s, pos: [h, h2 - 1] }, to(h2)), 1, { type: 'draw' }).state;
  assert.equal(both.turn, 0);
  assert.deepEqual(both.stuck, [false, false]);
});

test('moves are checked and do not change the old state', () => {
  const s = g.setup(0, seeded(2), pick);
  const before = JSON.stringify(s);
  assert.ok(g.act(s, 1, { type: 'play', card: s.hands[1][0].id }).error);
  assert.ok(g.act(s, 0, { type: 'play', card: s.hands[1][0].id }).error);
  assert.ok(g.act(s, 0, { type: 'draw' }).error);
  const n = g.act(s, 0, { type: 'play', card: s.hands[0][1].id }).state;
  assert.equal(n.hands[0].length, 3);
  assert.equal(JSON.stringify(s), before);
});

test('the deck order stays secret, and the computer never uses it', () => {
  const s = g.setup(0, seeded(3), pick);
  assert.equal(g.view(s, 0).deck, s.deck.length);
  for (const level of LEVELS) {
    assert.deepEqual(bot(s, 0, seeded(5), level), bot({ ...s, deck: s.deck.slice().reverse() }, 0, seeded(5), level));
  }
});

test('stronger levels win more at Pick a card', () => {
  const rate = (a, b, games) => {
    const rng = seeded(7);
    let w = 0;
    for (let i = 0; i < games; i++) {
      let s = g.setup(i % 2, rng, pick);
      while (s.winner === null) s = g.act(s, s.turn, bot(s, s.turn, rng, s.turn ? b : a), rng).state;
      w += s.winner === 0;
    }
    return w / games;
  };
  assert.ok(rate('normal', 'easy', 2000) > 0.6);
  assert.ok(rate('superhard', 'normal', 400) > 0.5);
});
