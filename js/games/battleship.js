// Battleship: each player hides five ships on a 10×10 sea, then you take turns
// firing at squares of the other sea. A ship sinks when all its squares are
// hit. Sink the whole fleet to win.
import { recall, keep } from '../ai/memory.js';
import { VERSUS } from '../ai/setups.js';

const N = 10;
export const FLEET = [
  { len: 5, name: 'Carrier' }, { len: 4, name: 'Battleship' }, { len: 3, name: 'Cruiser' },
  { len: 3, name: 'Submarine' }, { len: 2, name: 'Destroyer' },
];
const MEM = 'battleship';

const cellsOf = (cell, len, vertical) => {
  const r = Math.floor(cell / N), c = cell % N;
  if (vertical ? r + len > N : c + len > N) return null;
  return Array.from({ length: len }, (_, k) => (vertical ? cell + k * N : cell + k));
};

function fits(ships, k, cells) {
  if (!cells) return false;
  const taken = new Set(ships.flatMap((s, j) => (j !== k && s ? s : [])));
  return cells.every((x) => !taken.has(x));
}

function randomFleet(rng, avoidHeat = null, tries = 1) {
  let best = null, bestScore = Infinity;
  for (let t = 0; t < tries; t++) {
    const ships = [];
    for (let k = 0; k < FLEET.length; k++) {
      for (;;) {
        const cells = cellsOf(Math.floor(rng() * N * N), FLEET[k].len, rng() < 0.5);
        // Ships may not touch: keeps them harder to find in a row.
        const near = new Set(ships.flat().flatMap((x) => [x, x - N, x + N, x % N ? x - 1 : x, x % N < N - 1 ? x + 1 : x]));
        if (cells && fits(ships, k, cells) && cells.every((x) => !near.has(x))) { ships.push(cells); break; }
      }
    }
    const score = avoidHeat ? ships.flat().reduce((a, x) => a + avoidHeat[x], 0) + rng() * 0.5 : 0;
    if (score < bestScore) { bestScore = score; best = ships; }
  }
  return best;
}

const clone = (s) => ({
  ...s,
  ships: s.ships.map((f) => f.map((x) => (x ? x.slice() : null))),
  shots: s.shots.map((x) => x.slice()),
  ready: s.ready.slice(),
});

const isSunk = (ship, shots) => !!ship && ship.every((x) => shots.includes(x));
const allSunk = (fleet, shots) => fleet.every((sh) => isSunk(sh, shots));

// What `seat` knows about the other sea: per cell 'u' unknown, 'm' miss,
// 'h' hit (ship not yet sunk), 's' part of a sunk ship; plus lengths still afloat.
export function knowledge(s, seat) {
  const foe = 1 - seat;
  const shots = s.shots[seat];
  const grid = Array(N * N).fill('u');
  const afloat = [];
  for (const x of shots) grid[x] = 'm';
  s.ships[foe].forEach((ship, k) => {
    if (!ship) { afloat.push(FLEET[k].len); return; }
    const sunk = isSunk(ship, shots);
    for (const x of ship) if (shots.includes(x)) grid[x] = sunk ? 's' : 'h';
    if (!sunk) afloat.push(FLEET[k].len);
  });
  return { grid, afloat };
}

// How many ways the ships still afloat could cover each square, given what's
// known. Placements through unsunk hits count much more (target mode).
function density({ grid, afloat }, prior) {
  const d = Array(N * N).fill(0);
  const hits = grid.some((x) => x === 'h');
  for (const len of afloat) {
    for (let cell = 0; cell < N * N; cell++) {
      for (const v of [false, true]) {
        const cs = cellsOf(cell, len, v);
        if (!cs || cs.some((x) => grid[x] === 'm' || grid[x] === 's')) continue;
        const through = cs.filter((x) => grid[x] === 'h').length;
        if (hits && !through) { for (const x of cs) d[x] += 0.02; continue; }
        const w = hits ? 30 ** through : 1;
        for (const x of cs) if (grid[x] === 'u') d[x] += w;
      }
    }
  }
  if (prior && !hits) for (let x = 0; x < N * N; x++) d[x] *= prior[x];
  return d;
}

function fireBot(s, seat, rng, level) {
  const k = knowledge(s, seat);
  const open = [];
  for (let x = 0; x < N * N; x++) if (k.grid[x] === 'u') open.push(x);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const hits = [];
  for (let x = 0; x < N * N; x++) if (k.grid[x] === 'h') hits.push(x);
  const around = (x) => [x - N, x + N, x % N ? x - 1 : -1, x % N < N - 1 ? x + 1 : -1].filter((y) => y >= 0 && y < N * N && k.grid[y] === 'u');

  if (level === 'easy') {
    if (hits.length && rng() < 0.5) { const nb = hits.flatMap(around); if (nb.length) return pick(nb); }
    return pick(open);
  }
  if (level === 'normal') {
    // Hunt on a checkerboard (every ship covers at least two squares), then
    // target the squares around a hit.
    const nb = [...new Set(hits.flatMap(around))];
    if (nb.length) return pick(nb);
    const even = open.filter((x) => (Math.floor(x / N) + (x % N)) % 2 === 0);
    return pick(even.length ? even : open);
  }
  let prior = null;
  if (level === 'superhard') {
    // Lean on where people on this phone have hidden ships before.
    const m = recall(MEM, () => ({ games: 0, place: Array(N * N).fill(0), shots: Array(N * N).fill(0) }));
    if (m.games >= 3) {
      // Gentle: squares people use more often count up to 40% more.
      const avg = (FLEET.reduce((a, f) => a + f.len, 0) * m.games) / (N * N);
      prior = m.place.map((x) => Math.max(0.8, Math.min(1.4, 1 + 0.4 * ((x - avg) / (avg + 2)))));
    }
  }
  const d = density(k, prior);
  let best = -1, bv = -1;
  for (const x of open) {
    const v = d[x] + rng() * 1e-6;
    if (v > bv) { bv = v; best = x; }
  }
  return best >= 0 ? best : pick(open);
}

const game = {
  id: 'battleship',
  name: 'Battleship',
  icon: '🚢',
  blurb: 'Hide your fleet, then hunt theirs square by square.',
  secret: true,
  setups: VERSUS,
  botDelay: (s) => (s.phase === 'place' ? 300 : 800),

  setup(starter, rng, setup) {
    const humans = (setup || VERSUS[0]).humans;
    const s = {
      phase: 'place', first: starter, humans,
      ships: [FLEET.map(() => null), FLEET.map(() => null)],
      shots: [[], []], ready: [false, false], turn: starter, winner: null, last: null, lastBy: null, sunkNow: null,
    };
    return placeTurn(s);
  },

  act(state, player, a, rng = Math.random) {
    if (state.winner !== null) return { error: 'The round is over.' };
    const s = clone(state);
    if (s.phase === 'place') {
      if (s.ready[player]) return { error: 'Waiting for the other player to finish placing.' };
      const mine = s.ships[player];
      if (a.type === 'put') {
        const k = a.ship;
        if (!Number.isInteger(k) || !FLEET[k]) return { error: 'Pick a ship.' };
        const cells = Number.isInteger(a.cell) ? cellsOf(a.cell, FLEET[k].len, !!a.vertical) : null;
        if (!cells) return { error: 'That ship doesn\'t fit there.' };
        if (!fits(mine, k, cells)) return { error: 'Ships can\'t overlap.' };
        mine[k] = cells;
        return { state: s };
      }
      if (a.type === 'fleet') {
        const ok = Array.isArray(a.ships) && a.ships.length === FLEET.length && a.ships.every((sh, k) => Array.isArray(sh) &&
          [false, true].some((vert) => JSON.stringify(cellsOf(sh[0], FLEET[k].len, vert)) === JSON.stringify(sh)));
        if (!ok || new Set(a.ships.flat()).size !== a.ships.flat().length) return { error: 'Bad fleet.' };
        s.ships[player] = a.ships.map((sh) => sh.slice());
        return { state: s };
      }
      if (a.type === 'shuffle') {
        s.ships[player] = randomFleet(rng);
        return { state: s };
      }
      if (a.type === 'ready') {
        if (mine.some((x) => !x)) return { error: 'Place all five ships first.' };
        s.ready[player] = true;
        if (s.ready[0] && s.ready[1]) { s.phase = 'fire'; s.turn = s.first; }
        else placeTurn(s);
        return { state: s };
      }
      return { error: 'Place your ships first.' };
    }
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type !== 'fire') return { error: 'Fire at a square.' };
    const x = a.cell;
    if (!Number.isInteger(x) || x < 0 || x >= N * N) return { error: 'Bad square.' };
    if (s.shots[player].includes(x)) return { error: 'You already fired there.' };
    s.shots[player].push(x);
    const foe = 1 - player;
    const k = s.ships[foe].findIndex((sh) => sh.includes(x));
    s.last = x;
    s.lastBy = player;
    s.sunkNow = k >= 0 && isSunk(s.ships[foe][k], s.shots[player]) ? FLEET[k].name : null;
    s.hitNow = k >= 0;
    if (allSunk(s.ships[foe], s.shots[player])) { s.winner = player; s.phase = 'over'; }
    else s.turn = foe;
    return { state: s };
  },

  bot(s, seat, rng = Math.random, level = 'normal') {
    if (s.phase === 'place') {
      if (s.ships[seat].some((x) => !x)) {
        let heat = null;
        if (level === 'superhard') {
          // Hide where people here tend to fire first.
          const m = recall(MEM, () => ({ games: 0, place: Array(N * N).fill(0), shots: Array(N * N).fill(0) }));
          if (m.games) heat = m.shots;
        }
        return { type: 'fleet', ships: randomFleet(rng, heat, heat ? 40 : 1) };
      }
      return { type: 'ready' };
    }
    return { type: 'fire', cell: fireBot(s, seat, rng, level) };
  },

  // Remember where people hid their ships and where they fired first.
  learn(s) {
    if (s.phase !== 'over') return;
    const m = recall(MEM, () => ({ games: 0, place: Array(N * N).fill(0), shots: Array(N * N).fill(0) }));
    for (const seat of new Set(s.humans)) {
      for (const x of s.ships[seat].flat()) m.place[x]++;
      s.shots[seat].slice(0, 25).forEach((x, i) => { m.shots[x] += (25 - i) / 25; });
      m.games++;
    }
    keep(MEM);
  },

  view(s, p) {
    const foe = 1 - p;
    const k = knowledge(s, p);
    return {
      phase: s.phase, turn: s.turn, winner: s.winner, anyone: s.phase === 'place' && !s.ready[p],
      ready: s.ready, mine: s.ships[p], theirShots: s.shots[foe], target: k.grid, afloat: k.afloat,
      last: s.last, lastBy: s.lastBy, sunkNow: s.sunkNow, hitNow: s.hitNow,
      // At the end, show where the other fleet was.
      reveal: s.winner !== null ? s.ships[foe] : null,
      myAfloat: s.ships[p].filter((sh) => sh && !isSunk(sh, s.shots[foe])).length,
    };
  },

  status(v, me, names) {
    const other = names[1 - me] || 'They';
    if (v.winner !== null) return v.winner === me ? 'You sank the whole fleet! 🎉' : `${names[v.winner]} sank your fleet`;
    if (v.phase === 'place') return v.ready[me] ? `Waiting for ${other} to hide their ships` : 'Hide your ships, then tap Ready';
    const news = v.last === null ? '' : v.sunkNow ? `${v.lastBy === me ? 'You sank their' : 'They sank your'} ${v.sunkNow}! ` : v.hitNow ? 'Hit! ' : 'Miss. ';
    return news + (v.turn === me ? 'Your turn: fire at their sea' : `${names[v.turn]} is aiming…`);
  },

  render(root, v, ctx) {
    const wrap = document.createElement('div');
    wrap.className = 'dx-wrap bs';
    if (v.phase === 'place' && !v.ready[ctx.me]) { placeUI(wrap, v, ctx); root.append(wrap); return; }
    const sea = (cls, label) => { const g = document.createElement('div'); g.className = `bs-sea ${cls}`; g.setAttribute('aria-label', label); return g; };
    const theirs = sea('target', 'Their sea');
    const revealed = new Set((v.reveal || []).flat());
    for (let x = 0; x < N * N; x++) {
      const b = document.createElement('button');
      const k = v.target[x];
      b.className = `bs-cell ${k}${x === v.last && v.lastBy === ctx.me ? ' last' : ''}${revealed.has(x) && k === 'u' ? ' ship ghost' : ''}`;
      b.disabled = !ctx.canAct || v.phase !== 'fire' || k !== 'u';
      b.setAttribute('aria-label', `${'ABCDEFGHIJ'[Math.floor(x / N)]}${(x % N) + 1}${k === 'u' ? '' : k === 'm' ? ' miss' : ' hit'}`);
      b.addEventListener('click', () => ctx.send({ type: 'fire', cell: x }));
      theirs.append(b);
    }
    const mine = sea('mine', 'Your sea');
    const myShips = new Set((v.mine || []).flat());
    for (let x = 0; x < N * N; x++) {
      const c = document.createElement('span');
      const shot = v.theirShots.includes(x);
      c.className = `bs-cell ${myShips.has(x) ? 'ship' : ''} ${shot ? (myShips.has(x) ? 'h' : 'm') : ''}${x === v.last && v.lastBy !== ctx.me ? ' last' : ''}`;
      mine.append(c);
    }
    const left = document.createElement('p');
    left.className = 'bs-cap';
    left.textContent = `Their ships afloat: ${v.afloat.length} of 5 · Yours: ${v.myAfloat} of 5`;
    const cap = document.createElement('p');
    cap.className = 'bs-cap';
    cap.textContent = 'Your fleet';
    wrap.append(theirs, left, cap, mine);
    root.append(wrap);
  },
};

// During placing, the turn goes to a computer player first (it places
// instantly), otherwise to whoever hasn't finished.
function placeTurn(s) {
  const bots = [0, 1].filter((p) => !s.humans.includes(p) && !s.ready[p]);
  s.turn = bots.length ? bots[0] : !s.ready[s.first] ? s.first : 1 - s.first;
  return s;
}

// ----- placing ships (the selection lives on this screen only) -----
let pickShip = 0, vertical = false;
function placeUI(wrap, v, ctx) {
  const ships = v.mine;
  if (!FLEET[pickShip]) pickShip = 0;
  const grid = document.createElement('div');
  grid.className = 'bs-sea place';
  const where = new Map();
  ships.forEach((sh, k) => sh && sh.forEach((x) => where.set(x, k)));
  for (let x = 0; x < N * N; x++) {
    const b = document.createElement('button');
    const k = where.get(x);
    b.className = `bs-cell${k !== undefined ? ' ship' : ''}${k === pickShip ? ' sel' : ''}`;
    b.disabled = !ctx.canAct;
    b.setAttribute('aria-label', `${'ABCDEFGHIJ'[Math.floor(x / N)]}${(x % N) + 1}`);
    b.addEventListener('click', () => {
      if (k !== undefined && k !== pickShip) { pickShip = k; redraw(); return; }
      ctx.send({ type: 'put', ship: pickShip, cell: x, vertical });
      const next = ships.findIndex((sh, j) => !sh && j !== pickShip);
      if (next >= 0) pickShip = next;
    });
    grid.append(b);
  }
  const redraw = () => { const host = wrap.parentElement; if (host) { host.replaceChildren(); game.render(host, v, ctx); } };
  const chips = document.createElement('div');
  chips.className = 'bs-fleet';
  FLEET.forEach((f, k) => {
    const c = document.createElement('button');
    c.className = `bs-chip${k === pickShip ? ' on' : ''}${ships[k] ? ' placed' : ''}`;
    c.innerHTML = `<span>${'■'.repeat(f.len)}</span><small>${f.name}</small>`;
    c.addEventListener('click', () => { pickShip = k; redraw(); });
    chips.append(c);
  });
  const bar = document.createElement('div');
  bar.className = 'rm-bar';
  const mk = (text, fn, cls = 'btn small') => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.addEventListener('click', fn); return b; };
  const rot = mk(vertical ? '↕ Vertical' : '↔ Across', () => { vertical = !vertical; redraw(); });
  const shuf = mk('🎲 Shuffle', () => ctx.send({ type: 'shuffle' }));
  const ready = mk('Ready', () => ctx.send({ type: 'ready' }), 'btn small primary');
  ready.disabled = ships.some((x) => !x) || !ctx.canAct;
  bar.append(rot, shuf, ready);
  const tip = document.createElement('p');
  tip.className = 'muted small center';
  tip.textContent = 'Pick a ship, then tap where its first square goes. Tap a placed ship to move it.';
  wrap.append(chips, grid, bar, tip);
}

export default game;
