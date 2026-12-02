import { test } from 'node:test';
import assert from 'node:assert/strict';
import ttt from '../js/games/tictactoe.js';
import spectra, { buildDeck, canPlay } from '../js/games/spectra.js';
import { Match } from '../js/match.js';

function seeded(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

test('tic-tac-toe: win, turn order and errors', () => {
  let s = ttt.setup(0);
  const play = (p, cell) => { const r = ttt.act(s, p, { cell }); if (r.state) s = r.state; return r; };
  assert.equal(play(1, 0).error, 'Not your turn.');
  play(0, 0); play(1, 3); play(0, 1); play(1, 4);
  assert.equal(play(0, 3).error, 'That square is taken.');
  play(0, 2);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.line, [0, 1, 2]);
  assert.ok(play(1, 8).error);
});

test('tic-tac-toe: draw', () => {
  let s = ttt.setup(0);
  for (const [p, c] of [[0, 0], [1, 1], [0, 2], [1, 4], [0, 3], [1, 5], [0, 7], [1, 6], [0, 8]]) {
    s = ttt.act(s, p, { cell: c }).state;
  }
  assert.equal(s.winner, 'draw');
});

test('match keeps score and alternates starter', () => {
  const m = new Match(ttt);
  for (const [p, c] of [[0, 0], [1, 3], [0, 1], [1, 4], [0, 2]]) assert.equal(m.act(p, { cell: c }), null);
  assert.deepEqual(m.scores, [1, 0]);
  assert.equal(m.rematch(), null);
  assert.equal(m.state.turn, 1);
  assert.equal(m.round, 2);
});

test('spectra deck has 100 unique cards', () => {
  const d = buildDeck();
  assert.equal(d.length, 100);
  assert.equal(new Set(d.map((c) => c.id)).size, 100);
});

test('spectra setup deals 7 each and starts on a number', () => {
  const s = spectra.setup(0, seeded(1));
  assert.equal(s.hands[0].length, 7);
  assert.equal(s.hands[1].length, 7);
  assert.equal(s.discard[0].k, 'n');
  assert.equal(s.deck.length + s.discard.length + 14, 100);
});

test('spectra view hides the opponent hand', () => {
  const s = spectra.setup(0, seeded(2));
  const v = spectra.view(s, 1);
  assert.equal(v.oppCount, 7);
  assert.equal(v.oppHand, null);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(s.hands[0][0])) || s.hands[0][0].id === v.top.id);
  assert.deepEqual(v.hand, s.hands[1]);
});

test('spectra matching rules', () => {
  const top = { c: 'red', k: 'n', n: 5 };
  assert.ok(canPlay({ c: 'red', k: 'n', n: 1 }, top, 'red'));
  assert.ok(canPlay({ c: 'green', k: 'n', n: 5 }, top, 'red'));
  assert.ok(!canPlay({ c: 'green', k: 'n', n: 4 }, top, 'red'));
  assert.ok(canPlay({ c: null, k: 'prism' }, top, 'red'));
  assert.ok(canPlay({ c: 'green', k: 'plus2' }, { c: 'yellow', k: 'plus2' }, 'yellow'));
  assert.ok(canPlay({ c: 'green', k: 'n', n: 2 }, { c: null, k: 'prism' }, 'green'));
});

test('spectra action cards: +2 and block give another turn', () => {
  const s = spectra.setup(0, seeded(3));
  s.discard = [{ id: 900, c: 'yellow', k: 'n', n: 3 }];
  s.color = 'yellow';
  s.hands[0] = [{ id: 901, c: 'yellow', k: 'plus2' }, { id: 902, c: 'yellow', k: 'block' }, { id: 903, c: 'green', k: 'n', n: 1 }];
  let r = spectra.act(s, 0, { type: 'play', id: 901 });
  assert.equal(r.state.hands[1].length, 9);
  assert.equal(r.state.turn, 0);
  r = spectra.act(r.state, 0, { type: 'play', id: 902 });
  assert.equal(r.state.turn, 0);
  assert.equal(spectra.act(r.state, 0, { type: 'play', id: 903 }).error, 'That card does not match.');
});

test('spectra wild needs a colour, and winning ends the round', () => {
  const s = spectra.setup(0, seeded(4));
  s.hands[0] = [{ id: 950, c: null, k: 'prism' }];
  assert.equal(spectra.act(s, 0, { type: 'play', id: 950 }).error, 'Pick a colour.');
  const r = spectra.act(s, 0, { type: 'play', id: 950, color: 'blue' });
  assert.equal(r.state.winner, 0);
  assert.equal(r.state.color, 'blue');
});

test('spectra draw: unplayable draw passes, playable draw can be played or kept', () => {
  const s = spectra.setup(0, seeded(5));
  s.discard = [{ id: 900, c: 'yellow', k: 'n', n: 3 }];
  s.color = 'yellow';
  s.deck.push({ id: 960, c: 'green', k: 'n', n: 8 });
  let r = spectra.act(s, 0, { type: 'draw' });
  assert.equal(r.state.turn, 1);
  r.state.deck.push({ id: 961, c: 'yellow', k: 'n', n: 8 });
  r = spectra.act(r.state, 1, { type: 'draw' });
  assert.equal(r.state.turn, 1);
  assert.equal(r.state.drawn, 961);
  assert.ok(spectra.act(r.state, 1, { type: 'draw' }).error);
  const pass = spectra.act(r.state, 1, { type: 'pass' });
  assert.equal(pass.state.turn, 0);
  const play = spectra.act(r.state, 1, { type: 'play', id: 961 });
  assert.equal(play.state.turn, 0);
});

test('spectra random games always finish with consistent card counts', () => {
  for (let g = 0; g < 200; g++) {
    const rng = seeded(100 + g);
    let s = spectra.setup(g % 2, rng);
    let moves = 0;
    while (s.winner === null && moves < 3000) {
      const p = s.turn;
      const v = spectra.view(s, p);
      let a;
      if (v.playable.length) {
        a = { type: 'play', id: v.playable[Math.floor(rng() * v.playable.length)], color: 'green' };
      } else if (v.drawn !== null) a = { type: 'pass' };
      else a = { type: 'draw' };
      const r = spectra.act(s, p, a, rng);
      assert.ok(!r.error, r.error);
      s = r.state;
      const total = s.deck.length + s.discard.length + s.hands[0].length + s.hands[1].length;
      assert.equal(total, 100);
      moves++;
    }
    assert.notEqual(s.winner, null, `game ${g} did not finish`);
  }
});
