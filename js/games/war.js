// War, two ways.
// Classic: flip the top cards of your piles; higher card takes both. A tie
// means war: three cards face down and one up, winner takes the lot. Pure luck.
// Tactical: hold 5 cards from your pile and secretly choose one each battle.
// Higher takes both; ties carry the cards over to the next battle. After all
// 26 battles, whoever captured more cards wins. Here the computer can think.
import { makeDeck, shuffle, el, cardEl, rankText, SUIT_SYM } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl, button } from './cardtable.js';
import { recall, keep } from '../ai/memory.js';

const HAND = 5;
const CLASSIC_LIMIT = 300; // flips before a classic game is called on card count
const MEM = 'war';
const LAMBDA = 7; // how much a high card is worth keeping (tuned by simulation)

const setups = [
  { id: 'duo', label: 'Tactical: us two', detail: 'Choose your card each battle', seats: 2, humans: [0, 1], mode: 'tactical' },
  { id: 'team', label: 'Tactical: us vs the computer', detail: 'Team up against a computer player', seats: 2, humans: [0, 0], mode: 'tactical' },
  { id: 'classic', label: 'Classic War', detail: 'Flip and see. Pure luck', seats: 2, humans: [0, 1], mode: 'classic' },
];

const clone = (s) => ({
  ...s, piles: s.piles.map((p) => p.slice()), hands: s.hands.map((h) => h.slice()), won: s.won.slice(),
  pot: s.pot.slice(), pick: s.pick.slice(), played: s.played.slice(), choices: s.choices.slice(),
});

function refill(s) {
  for (const p of [0, 1]) while (s.hands[p].length < HAND && s.piles[p].length) s.hands[p].push(s.piles[p].pop());
}

// ----- tactical computer players -----
// Uses its own hand and the cards already played. The other player's cards
// are somewhere among the rest.
function unseen(s, seat) {
  const seen = new Set([...s.hands[seat], ...s.played].map((c) => c.id));
  return makeDeck().filter((c) => !seen.has(c.id));
}

const defaultPolicy = () => [[1, 1, 1], [1, 1, 1]]; // [pot empty | pot], [low, mid, high]

function theirCard(hand, policy, rng) {
  const sorted = hand.slice().sort((a, b) => a.r - b.r);
  const t = policy[0] + policy[1] + policy[2];
  const x = rng() * t;
  const band = x < policy[0] ? 0 : x < policy[0] + policy[1] ? 1 : 2;
  const n = sorted.length;
  const i = band === 0 ? Math.floor(rng() * Math.ceil(n / 3)) : band === 2 ? n - 1 - Math.floor(rng() * Math.ceil(n / 3)) : Math.floor(n / 3 + rng() * Math.max(1, n / 3));
  return sorted[Math.max(0, Math.min(n - 1, i))];
}

function tacticalBot(s, seat, rng, level) {
  const hand = s.hands[seat];
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const asc = hand.slice().sort((a, b) => a.r - b.r);
  const stake = 2 + s.pot.length;
  if (level === 'easy') return pick(hand);
  if (level === 'normal') return s.pot.length ? asc[asc.length - 1] : pick(hand);
  const pool = unseen(s, seat);
  const foeN = s.hands[1 - seat].length;
  if (level === 'hard') {
    // Big pot: play the best card. Otherwise win cheaply if a middling card
    // probably wins, else throw away the lowest.
    if (s.pot.length >= 2) return asc[asc.length - 1];
    const avg = pool.reduce((a, c) => a + c.r, 0) / Math.max(1, pool.length);
    const cheap = asc.find((c) => c.r > avg + 2);
    return cheap && rng() < 0.6 ? cheap : asc[0];
  }
  // Super hard: imagine many possible hands for the other player, have them
  // play the way people here have played before, and pick the card with the
  // best result, counting what each card is worth for later battles.
  const m = recall(MEM, () => ({ n: 0, policy: defaultPolicy() }));
  const policy = m.policy[s.pot.length ? 1 : 0];
  const later = (c) => (c.r - 2) / 12; // value of keeping a card for later
  const score = new Map(hand.map((c) => [c.id, 0]));
  const N = 160;
  for (let k = 0; k < N; k++) {
    const sample = shuffle(pool.slice(), rng).slice(0, Math.max(1, foeN));
    const theirs = theirCard(sample, policy, rng);
    for (const c of hand) {
      const r = c.r > theirs.r ? stake : c.r < theirs.r ? -stake : 0;
      score.set(c.id, score.get(c.id) + r / N);
    }
  }
  const left = s.piles[seat].length + hand.length;
  let best = hand[0], bv = -Infinity;
  for (const c of hand) {
    const v = score.get(c.id) - (left > 1 ? LAMBDA * later(c) : 0);
    if (v > bv) { bv = v; best = c; }
  }
  return best;
}

const game = {
  id: 'war',
  name: 'War',
  icon: '⚔️',
  blurb: 'Classic flip-and-see, or Tactical War where you pick your card.',
  secret: true,
  setups,
  botDelay: () => 900,

  setup(starter, rng, setup) {
    const st = setup || setups[0];
    const deck = shuffle(makeDeck(), rng);
    const s = {
      mode: st.mode || 'tactical', humans: st.humans, piles: [deck.slice(0, 26), deck.slice(26)], hands: [[], []],
      won: [0, 0], pot: [], pick: [null, null], played: [], last: null, turn: starter, first: starter,
      winner: null, battles: 0, choices: [],
    };
    if (s.mode === 'tactical') refill(s);
    else s.won = [26, 26];
    return s;
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The game is over.' };
    const s = clone(state);
    if (s.mode === 'classic') return flipClassic(s, rng);
    if (seat !== s.turn) return { error: 'Not your turn.' };
    if (a.type !== 'choose') return { error: 'Choose a card.' };
    const c = s.hands[seat].find((x) => x.id === a.id);
    if (!c) return { error: 'You don\'t have that card.' };
    // Learning: where in their hand (low, middle, high) people pick from.
    if (s.humans.includes(seat)) {
      const sorted = s.hands[seat].slice().sort((x, y) => x.r - y.r);
      const i = sorted.indexOf(c);
      const band = sorted.length < 3 ? (i === 0 ? 0 : 2) : i < sorted.length / 3 ? 0 : i >= (2 * sorted.length) / 3 ? 2 : 1;
      s.choices.push({ pot: s.pot.length ? 1 : 0, band });
    }
    s.hands[seat] = s.hands[seat].filter((x) => x !== c);
    s.pick[seat] = c;
    if (s.pick[1 - seat] === null) { s.turn = 1 - seat; return { state: s }; }
    // Both chosen: reveal.
    const [a0, a1] = s.pick;
    s.played.push(a0, a1);
    s.pot.push(a0, a1);
    s.battles++;
    let w = null;
    if (a0.r !== a1.r) w = a0.r > a1.r ? 0 : 1;
    if (w !== null) { s.won[w] += s.pot.length; s.pot = []; }
    s.last = { cards: [a0, a1], winner: w };
    s.pick = [null, null];
    refill(s);
    if (!s.hands[0].length || !s.hands[1].length) {
      s.winner = s.won[0] === s.won[1] ? 'draw' : s.won[0] > s.won[1] ? 0 : 1;
      return { state: s };
    }
    // Take turns choosing first.
    s.first = 1 - s.first;
    s.turn = s.first;
    return { state: s };
  },

  bot(s, seat, rng = Math.random, level = 'normal') {
    if (s.mode === 'classic') return { type: 'flip' };
    return { type: 'choose', id: tacticalBot(s, seat, rng, level).id };
  },

  learn(s) {
    if (s.mode !== 'tactical' || !s.choices.length) return;
    const m = recall(MEM, () => ({ n: 0, policy: defaultPolicy() }));
    for (const c of s.choices) { m.policy[c.pot][c.band] += 1; m.n++; }
    // Let old habits fade.
    for (const row of m.policy) { const t = row.reduce((a, b) => a + b, 0); if (t > 200) for (let i = 0; i < 3; i++) row[i] = (row[i] * 200) / t; }
    keep(MEM);
  },

  view(s, p) {
    return {
      mode: s.mode, turn: s.turn, winner: s.winner, anyone: s.mode === 'classic',
      hand: s.hands[p], oppCount: s.hands[1 - p].length, piles: s.piles.map((x) => x.length), won: s.won,
      pot: s.pot.length, chosen: s.pick.map((x) => x !== null), myPick: s.pick[p], last: s.last, battles: s.battles,
    };
  },

  status(v, me, names) {
    const foe = 1 - me;
    if (v.winner === 'draw') return "It's a draw!";
    if (v.winner !== null) return v.winner === me ? 'You win the war! 🎉' : `${names[v.winner]} wins the war`;
    if (v.mode === 'classic') return 'Tap Flip!';
    if (v.turn === me) return v.chosen[foe] ? `${names[foe]} has chosen. Your pick` : 'Choose a card to battle';
    return `${names[foe]} is choosing…`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const wrap = el('div', 'dx');
    const classic = v.mode === 'classic';
    wrap.append(headEl({ value: classic ? v.piles[me] : v.won[me], label: classic ? 'Your cards' : 'You captured' },
      { value: classic ? v.piles[foe] : v.won[foe], label: names[foe] }, null));
    const battle = el('div', 'wr-battle');
    const slot = (seat) => {
      const box = el('div', 'wr-slot');
      const c = v.last ? v.last.cards[seat] : null;
      const e = c ? cardEl(c) : el('div', 'pc empty');
      if (c && v.last.winner === seat) e.classList.add('won');
      if (c) e.dataset.from = seat === me ? 'deck' : `seat-${seat}`;
      box.append(e);
      if (!classic && v.chosen[seat] && v.winner === null) { const b = cardEl(null); b.classList.add('wr-chosen'); box.append(b); }
      return box;
    };
    battle.append(slot(foe), slot(me));
    const cap = v.last
      ? v.last.winner === null ? (v.last.war ? 'War! It goes on…' : 'Tie! The cards carry over')
        : `${v.last.winner === me ? 'You take' : names[v.last.winner] + ' takes'} ${v.last.taken || 2} cards`
      : classic ? 'Flip to start' : 'Choose a card';
    const mid = [battle, el('div', 'dx-log', cap + (v.pot ? ` · ${v.pot} waiting` : ''))];
    wrap.append(tableEl(tagEl(names[foe], 'them', !classic && v.turn === foe && v.winner === null),
      classic ? el('div', 'dx-info', `${v.piles[foe]} cards`) : backsEl(v.oppCount, foe), ...mid));
    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct), el('span', 'dx-info', classic ? `${v.piles[me]} cards` : `${v.piles[me]} left in your pile`));
    wrap.append(you);
    if (classic) wrap.append(button('Flip!', 'btn primary big', () => send({ type: 'flip' }), v.winner !== null));
    else wrap.append(bigHandEl(v.hand, {
      playable: canAct ? v.hand.map((c) => c.id) : [],
      onTap: canAct ? (c) => send({ type: 'choose', id: c.id }) : null,
    }));
    if (!classic && v.myPick) wrap.append(el('p', 'muted small center', `You chose ${rankText(v.myPick.r)}${SUIT_SYM[v.myPick.s]}. Waiting…`));
    root.append(wrap);
  },
};

function flipClassic(s, rng) {
  const [p0, p1] = s.piles;
  if (!p0.length || !p1.length) return { error: 'The game is over.' };
  const pot = [];
  let w = null, war = false, shown;
  for (;;) {
    if (!p0.length || !p1.length) { w = p0.length ? 0 : 1; break; }
    const a = p0.shift(), b = p1.shift();
    pot.push(a, b);
    shown = [a, b];
    if (a.r !== b.r) { w = a.r > b.r ? 0 : 1; break; }
    war = true;
    for (let k = 0; k < 3; k++) { if (p0.length > 1) pot.push(p0.shift()); if (p1.length > 1) pot.push(p1.shift()); }
  }
  s.piles[w].push(...shuffle(pot, rng));
  s.won = [s.piles[0].length, s.piles[1].length];
  s.battles++;
  s.last = { cards: shown, winner: w, war, taken: pot.length };
  if (!s.piles[0].length || !s.piles[1].length) s.winner = s.piles[0].length ? 0 : 1;
  else if (s.battles >= CLASSIC_LIMIT) s.winner = s.piles[0].length === s.piles[1].length ? 'draw' : s.piles[0].length > s.piles[1].length ? 0 : 1;
  return { state: s };
}

export default game;
