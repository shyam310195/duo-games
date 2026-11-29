import { test } from 'node:test';
import assert from 'node:assert/strict';
import spades from '../js/games/spades.js';
import hearts from '../js/games/hearts.js';
import rummy, { meldKind, findMeld } from '../js/games/rummy.js';
import { Match } from '../js/match.js';
import { trickWinner } from '../js/games/cards.js';

function seeded(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const C = (id) => ({ id, s: id[0], r: Number(id.slice(1)) });

// Let the bots play every seat until the game ends.
function autoplay(game, setup, seed, check) {
  const rng = seeded(seed);
  let s = game.setup(seed % 2, rng, setup);
  let steps = 0;
  while (s.winner === null) {
    const seat = s.turn;
    const a = s.phase === 'handover' ? { type: 'next' } : game.bot(s, seat, rng);
    const r = game.act(s, seat, a, rng);
    assert.ok(!r.error, `${game.id} seed ${seed} step ${steps}: ${r.error} ${JSON.stringify(a)}`);
    s = r.state;
    check && check(s);
    assert.ok(++steps < 20000, 'game did not finish');
  }
  return s;
}

test('trick winner: trump beats led suit, otherwise highest of led suit', () => {
  const t = (ids) => ids.map((id, seat) => ({ seat, card: C(id) }));
  assert.equal(trickWinner(t(['H5', 'H12', 'C14', 'H2']), 'S'), 1);
  assert.equal(trickWinner(t(['H5', 'H12', 'S2', 'H14']), 'S'), 2);
  assert.equal(trickWinner(t(['H5', 'H12', 'S2', 'H14']), null), 3);
});

test('spades: bots finish whole games in both seatings with 52 cards conserved', () => {
  for (const setup of spades.setups) {
    for (let seed = 1; seed <= 15; seed++) {
      const end = autoplay(spades, setup, seed, (s) => {
        if (s.phase === 'play') {
          const total = s.hands.reduce((a, h) => a + h.length, 0) + s.trick.length + s.tricks.reduce((a, b) => a + b, 0) * 4;
          assert.equal(total, 52);
        }
      });
      assert.ok(Array.isArray(end.winner) && end.winner.length === 2);
      assert.ok(Math.max(...end.scores) >= 300);
    }
  }
});

test('spades: must follow suit and cannot lead spades before broken', () => {
  const s = spades.setup(0, seeded(7), spades.setups[0]);
  s.phase = 'play';
  s.turn = 0;
  s.hands[0] = [C('S14'), C('H3')];
  assert.ok(spades.act(s, 0, { type: 'play', id: 'S14' }).error);
  assert.ok(!spades.act(s, 0, { type: 'play', id: 'H3' }).error);
  s.trick = [{ seat: 3, card: C('H9') }];
  assert.ok(spades.act(s, 0, { type: 'play', id: 'S14' }).error);
});

test('spades scoring: made bid, bags, set and nil', () => {
  const s = spades.setup(0, seeded(8), spades.setups[0]);
  s.bids = [3, 2, 0, 4]; s.tricks = [5, 3, 0, 5];
  s.hands = [[], [], [], []];
  // play out an empty hand by forcing score
  const r = spades.act({ ...s, phase: 'play', turn: 0, hands: [[C('H2')], [C('H3')], [C('H4')], [C('H5')]], tricks: [5, 3, 0, 4], trick: [] }, 0, { type: 'play', id: 'H2' });
  let st = r.state;
  for (const seat of [1, 2, 3]) st = spades.act(st, seat, { type: 'play', id: st.hands[seat][0].id }).state;
  // seat 3 wins last trick (H5): tricks [5,3,0,5]
  assert.deepEqual(st.tricks, [5, 3, 0, 5]);
  // team 0: bid 3 took 5 -> 32, +100 nil = 132, 2 bags. team 1: bid 6 took 8 -> 62, 2 bags
  assert.deepEqual(st.scores, [132, 62]);
  assert.deepEqual(st.bags, [2, 2]);
  assert.equal(st.phase, 'handover');
});

test('hearts: bots finish whole games; pass round moves 3 cards; 2♣ leads', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const end = autoplay(hearts, hearts.setups[0], seed, (s) => {
      if (s.phase === 'play') assert.equal(s.hands.reduce((a, h) => a + h.length, 0) + s.trick.length + 0 <= 52, true);
    });
    assert.ok(Math.max(...end.scores) >= 50);
    const lo = Math.min(...end.scores);
    assert.ok(end.winner.every((w) => end.scores[w] === lo));
  }
  let s = hearts.setup(0, seeded(3), hearts.setups[0]);
  assert.equal(s.phase, 'pass');
  for (let seat = 0; seat < 4; seat++) s = hearts.act(s, seat, hearts.bot(s, seat)).state;
  assert.equal(s.phase, 'play');
  assert.ok(s.hands.every((h) => h.length === 13));
  assert.ok(s.hands[s.turn].some((c) => c.id === 'C2'));
  assert.deepEqual(hearts.view(s, s.turn).legal, ['C2']);
});

test('hearts: shooting the moon gives everyone else 26', () => {
  const s = hearts.setup(0, seeded(4), hearts.setups[0]);
  Object.assign(s, { phase: 'play', first: false, broken: true, turn: 0, taken: [24, 0, 0, 0], trick: [],
    hands: [[C('H14')], [C('H2')], [C('C3')], [C('C4')]] });
  let st = s;
  for (const seat of [0, 1, 2, 3]) st = hearts.act(st, seat, { type: 'play', id: st.hands[seat][0].id }).state;
  assert.deepEqual(st.scores, [0, 26, 26, 26]);
  assert.equal(st.lastHand.moon, 0);
});

test('rummy: meld detection', () => {
  assert.equal(meldKind([C('H7'), C('S7'), C('D7')]), 'set');
  assert.equal(meldKind([C('H14'), C('H2'), C('H3')]), 'run'); // ace low
  assert.equal(meldKind([C('H12'), C('H13'), C('H14')]), null); // ace is low only
  assert.equal(meldKind([C('H5'), C('H6'), C('S7')]), null);
  assert.equal(findMeld([C('C9'), C('C10'), C('C11'), C('C12'), C('D2')]).length, 4);
});

test('rummy: bots finish hands with 2, 3 and 4 seats; cards conserved', () => {
  for (const setup of rummy.setups) {
    for (let seed = 1; seed <= 25; seed++) {
      const end = autoplay(rummy, setup, seed, (s) => {
        const total = s.stock.length + s.discard.length + s.hands.reduce((a, h) => a + h.length, 0) + s.melds.reduce((a, m) => a + m.cards.length, 0);
        assert.equal(total, 52);
        s.melds.forEach((m) => assert.ok(meldKind(m.cards)));
      });
      assert.equal(end.hands[end.winner].length, 0);
    }
  }
});

test('rummy: cannot discard the card just taken from the pile', () => {
  let s = rummy.setup(0, seeded(5), rummy.setups[0]);
  const top = s.discard[s.discard.length - 1];
  s = rummy.act(s, 0, { type: 'drawDiscard' }).state;
  assert.ok(rummy.act(s, 0, { type: 'discard', id: top.id }).error);
});

test('match: bots move only on their seats and team wins count for both people', () => {
  const m = new Match(spades, spades.setups[0], seeded(11));
  let guard = 0;
  while (m.state.winner === null && guard++ < 5000) {
    if (m.botTurn()) { m.botStep(); continue; }
    const seat = m.state.turn;
    assert.ok(m.humans.includes(seat));
    const a = m.state.phase === 'handover' ? { type: 'next' } : spades.bot(m.state, seat, m.rng);
    assert.equal(m.act(seat, a), null);
  }
  const humansWon = m.won(0);
  assert.deepEqual(m.scores, humansWon ? [1, 1] : [0, 0]);
  assert.equal(m.botWins, humansWon ? 0 : 1);
});

test('views never include other players\' hands', () => {
  for (const [g, setup] of [[spades, spades.setups[1]], [hearts, hearts.setups[0]], [rummy, rummy.setups[2]]]) {
    const s = g.setup(0, seeded(9), setup);
    for (let p = 0; p < setup.seats; p++) {
      const json = JSON.stringify(g.view(s, p));
      for (let q = 0; q < setup.seats; q++) {
        if (q === p) continue;
        for (const c of s.hands[q]) assert.ok(!json.includes(`"id":"${c.id}"`), `${g.id}: seat ${p} can see ${c.id}`);
      }
    }
  }
});
