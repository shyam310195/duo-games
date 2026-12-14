import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../js/match.js';
import tictactoe from '../js/games/tictactoe.js';

// Seat 0 plays the top row, seat 1 the middle row: seat `w` always wins.
function playRound(m, w) {
  const order = m.state.turn === w ? [w, 1 - w] : [1 - w, w];
  const cells = { [w]: [0, 1, 2], [1 - w]: [3, 4, 8] };
  for (let i = 0; m.state.winner === null; i++) {
    const seat = order[i % 2];
    const err = m.act(seat, { cell: cells[seat].shift() });
    assert.equal(err, null);
  }
}

test('best of 3 ends at two wins and a rematch starts a fresh match', () => {
  const m = new Match(tictactoe, null, Math.random, 'normal', 3);
  playRound(m, 0);
  assert.equal(m.matchWinner, null);
  m.rematch();
  playRound(m, 0);
  assert.equal(m.matchWinner, 0);
  assert.equal(m.snapshot(0).matchWinner, 0);
  assert.equal(m.snapshot(0).bestOf, 3);
  m.rematch();
  assert.deepEqual(m.scores, [0, 0]);
  assert.equal(m.round, 1);
});

test('open play never decides a match', () => {
  const m = new Match(tictactoe);
  for (let i = 0; i < 4; i++) { playRound(m, 1); m.rematch(); }
  assert.equal(m.matchWinner, null);
  assert.equal(m.scores[1], 4);
});
