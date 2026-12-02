// Spectra: an original two-player shedding card game.
// Match the top card by colour or by symbol. First to empty their hand wins.

import { headerEl, tableEl, badgeEl, seatTags, youEl, bigHandEl, goButton } from './table.js';

export const COLORS = ['red', 'green', 'blue', 'yellow'];
const COLOR_NAME = { red: 'Red', green: 'Green', blue: 'Blue', yellow: 'Yellow' };
const HAND = 7;

// k: 'n' number, 'block' (opponent misses a turn), 'plus2', 'prism' (wild),
//    'prism4' (wild, opponent draws 4)
export function buildDeck() {
  const deck = [];
  let id = 0;
  for (const c of COLORS) {
    deck.push({ id: id++, c, k: 'n', n: 0 });
    for (let n = 1; n <= 9; n++) {
      deck.push({ id: id++, c, k: 'n', n }, { id: id++, c, k: 'n', n });
    }
    for (let i = 0; i < 2; i++) {
      deck.push({ id: id++, c, k: 'block' }, { id: id++, c, k: 'plus2' });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: id++, c: null, k: 'prism' }, { id: id++, c: null, k: 'prism4' });
  }
  return deck;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function canPlay(card, top, color) {
  if (card.c === null) return true;
  if (card.c === color) return true;
  if (card.k === 'n') return top.k === 'n' && top.n === card.n;
  return card.k === top.k;
}

export function label(card) {
  switch (card.k) {
    case 'n': return String(card.n);
    case 'block': return '⊘';
    case 'plus2': return '+2';
    case 'prism': return '✦';
    case 'prism4': return '+4';
  }
}

function describe(card) {
  const name = { n: card.n, block: 'Block', plus2: '+2', prism: 'Prism', prism4: 'Prism +4' }[card.k];
  return card.c ? `${COLOR_NAME[card.c]} ${name}` : name;
}

const clone = (s) => ({
  ...s,
  deck: s.deck.slice(),
  discard: s.discard.slice(),
  hands: [s.hands[0].slice(), s.hands[1].slice()],
});

// Draw n cards for player p, reshuffling the discard pile if needed.
function draw(s, p, n, rng) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!s.deck.length) {
      const top = s.discard.pop();
      s.deck = shuffle(s.discard, rng);
      s.discard = [top];
      if (!s.deck.length) break;
    }
    const card = s.deck.pop();
    s.hands[p].push(card);
    got.push(card);
  }
  return got;
}

export default {
  id: 'spectra',
  name: 'Spectra',
  icon: '🃏',
  blurb: 'Match colour or symbol. Empty your hand first.',
  secret: true,

  setup(starter, rng = Math.random) {
    const deck = shuffle(buildDeck(), rng);
    const hands = [[], []];
    for (let i = 0; i < HAND; i++) { hands[0].push(deck.pop()); hands[1].push(deck.pop()); }
    // Start on a number card so the first turn is plain.
    let idx = deck.length - 1;
    while (deck[idx].k !== 'n') idx--;
    const [first] = deck.splice(idx, 1);
    return {
      deck, discard: [first], hands,
      color: first.c, turn: starter, winner: null,
      drawn: null,   // id of the card just drawn this turn, if any
      log: [],       // recent events, newest last
      seq: 0,
    };
  },

  act(state, player, action, rng = Math.random) {
    if (state.winner !== null) return { error: 'The round is over.' };
    if (player !== state.turn) return { error: 'Not your turn.' };
    const s = clone(state);
    const opp = 1 - player;
    const top = s.discard[s.discard.length - 1];
    const say = (text) => { s.seq++; s.log = [...s.log.slice(-4), { p: player, text, seq: s.seq }]; };

    if (action.type === 'draw') {
      if (s.drawn !== null) return { error: 'You already drew. Play it or pass.' };
      const [card] = draw(s, player, 1, rng);
      if (!card) { say('could not draw, so passed'); s.turn = opp; return { state: s }; }
      if (canPlay(card, top, s.color)) {
        s.drawn = card.id;
        say('drew a card');
      } else {
        say('drew a card and passed');
        s.turn = opp;
      }
      return { state: s };
    }

    if (action.type === 'pass') {
      if (s.drawn === null) return { error: 'Draw a card first.' };
      s.drawn = null;
      say('passed');
      s.turn = opp;
      return { state: s };
    }

    if (action.type === 'play') {
      const hand = s.hands[player];
      const i = hand.findIndex((c) => c.id === action.id);
      if (i < 0) return { error: 'You do not have that card.' };
      const card = hand[i];
      if (s.drawn !== null && card.id !== s.drawn) return { error: 'You can only play the card you just drew.' };
      if (!canPlay(card, top, s.color)) return { error: 'That card does not match.' };
      if (card.c === null && !COLORS.includes(action.color)) return { error: 'Pick a colour.' };

      hand.splice(i, 1);
      s.discard.push(card);
      s.color = card.c ?? action.color;
      s.drawn = null;

      let again = false;
      let note = `played ${describe(card)}`;
      if (card.c === null) note += ` → ${COLOR_NAME[s.color]}`;
      if (card.k === 'block') { again = true; note += ', blocking'; }
      if (card.k === 'plus2') { draw(s, opp, 2, rng); again = true; note += ', +2 to opponent'; }
      if (card.k === 'prism4') { draw(s, opp, 4, rng); again = true; note += ', +4 to opponent'; }

      if (hand.length === 0) {
        s.winner = player;
        say(`${note} and went out!`);
      } else {
        if (hand.length === 1) note += '. Last card!';
        say(note);
        s.turn = again ? player : opp;
      }
      return { state: s };
    }

    return { error: 'Unknown move.' };
  },

  view(s, p) {
    const top = s.discard[s.discard.length - 1];
    const mine = s.hands[p];
    const myTurn = s.turn === p && s.winner === null;
    const playable = myTurn
      ? mine.filter((c) => (s.drawn === null || c.id === s.drawn) && canPlay(c, top, s.color)).map((c) => c.id)
      : [];
    return {
      turn: s.turn,
      winner: s.winner,
      hand: mine,
      oppCount: s.hands[1 - p].length,
      oppHand: s.winner !== null ? s.hands[1 - p] : null,
      top,
      color: s.color,
      deckCount: s.deck.length,
      drawn: myTurn ? s.drawn : null,
      playable,
      log: s.log,
    };
  },

  status(v, me, names) {
    if (v.winner !== null) return v.winner === me ? 'You went out! You win 🎉' : `${names[v.winner]} wins this round`;
    if (v.turn !== me) return `${names[v.turn]}'s turn`;
    if (v.drawn !== null) return 'Play the card you drew, or pass';
    return v.playable.length ? 'Your turn: play a matching card' : 'No match. Tap the deck to draw';
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const opp = 1 - me;
    const wrap = el('div', 'spx spectra');
    const seatsView = { seats: 2, turn: v.turn, winner: v.winner };

    // Header: your cards, the colour to match, their cards.
    const head = headerEl({
      left: { value: v.hand.length, label: 'Your cards', cls: 'us' },
      center: { label: 'MATCH', value: COLOR_NAME[v.color] },
      right: { value: v.oppCount, label: `${names[opp]}'s cards`, cls: 'them' },
    });
    head.querySelector('.spx-goal').classList.add(`sp-goal-${v.color}`);
    wrap.append(head);

    const lastCard = [
      v.hand.length === 1 && v.winner === null ? badgeEl('us', 'You', 'Last!', 'one card left') : null,
      v.oppCount === 1 && v.winner === null ? badgeEl('them', 'Them', 'Last!', 'one card left') : null,
    ];
    const table = tableEl(lastCard.some(Boolean) ? lastCard : []);
    table.append(...seatTags(seatsView, { ...ctx, me }, () => ({ title: 'Cards', value: v.oppCount, cls: 'them' })));

    const center = el('div', 'spx-center');
    const fan = el('div', 'sp-fan');
    if (v.oppHand) v.oppHand.forEach((c) => fan.appendChild(cardEl(c)));
    else for (let i = 0; i < Math.min(v.oppCount, 12); i++) fan.appendChild(el('div', 'card back'));
    center.append(fan);

    const row = el('div', 'sp-table');
    const deck = el('button', 'card back deck');
    deck.dataset.o = 'deck';
    deck.setAttribute('aria-label', 'Draw a card');
    deck.appendChild(el('span', 'deck-count')).textContent = v.deckCount;
    deck.disabled = !canAct || v.drawn !== null;
    if (canAct && v.drawn === null && !v.playable.length) deck.classList.add('nudge');
    deck.addEventListener('click', () => send({ type: 'draw' }));
    const pile = cardEl(v.top);
    pile.dataset.from = `seat-${opp}`;
    pile.classList.add('pile');
    row.append(deck, pile);
    center.append(row);

    const last = v.log[v.log.length - 1];
    center.append(el('div', 'trick-cap', last ? `${last.p === me ? 'You' : names[last.p]} ${last.text}` : ''));
    if (v.drawn !== null && canAct) center.append(goButton('Keep it & pass', () => send({ type: 'pass' })));
    table.append(center);
    wrap.append(table);

    wrap.append(youEl({ turn: v.turn, winner: v.winner }, ctx, canAct ? (v.playable.length ? 'play a matching card' : 'tap the deck to draw') : ''));

    const sorted = v.hand.slice().sort((a, b) =>
      (a.c === null) - (b.c === null) || COLORS.indexOf(a.c) - COLORS.indexOf(b.c) || order(a) - order(b));
    const hand = bigHandEl(sorted, {
      playable: canAct ? v.playable : [],
      make: (c) => cardEl(c, 'button'),
      onTap: (c) => {
        if (c.c === null) pickColor(root, (color) => send({ type: 'play', id: c.id, color }));
        else send({ type: 'play', id: c.id });
      },
    });
    hand.querySelectorAll('.card').forEach((b) => { if (b.dataset.k === `sp${v.drawn}`) b.classList.add('drawn'); });
    wrap.append(hand);
    root.append(wrap);
  },
};

function order(c) {
  return c.k === 'n' ? c.n : { block: 10, plus2: 11, prism: 12, prism4: 13 }[c.k];
}

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function cardEl(c, tag = 'div') {
  const e = el(tag, `card ${c.c || 'prism'}`);
  const big = el('span', 'card-mid');
  big.textContent = label(c);
  const a = el('span', 'card-corner tl');
  const b = el('span', 'card-corner br');
  a.textContent = b.textContent = label(c);
  e.append(a, big, b);
  e.setAttribute('aria-label', describe(c));
  e.dataset.k = `sp${c.id}`;
  return e;
}

function pickColor(root, done) {
  const sheet = el('div', 'sheet');
  const box = el('div', 'sheet-box');
  const h = el('h3');
  h.textContent = 'Choose a colour';
  box.appendChild(h);
  const row = el('div', 'color-row');
  for (const c of COLORS) {
    const b = el('button', `swatch ${c}`);
    b.textContent = COLOR_NAME[c];
    b.addEventListener('click', () => { sheet.remove(); done(c); });
    row.appendChild(b);
  }
  box.appendChild(row);
  const cancel = el('button', 'btn ghost small');
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => sheet.remove());
  box.appendChild(cancel);
  sheet.appendChild(box);
  root.appendChild(sheet);
}
