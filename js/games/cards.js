// Shared pieces for games played with a standard 52-card deck:
// deck building, sorting, trick helpers and the drawing of cards and seats.

import { trickAge, TRICK_MS } from '../anim.js';

export const SUITS = ['S', 'H', 'C', 'D'];
export const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const RANK_TXT = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

// r: 2..14 (ace high)
export function makeDeck() {
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ id: s + r, s, r });
  return deck;
}

export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const rankText = (r) => RANK_TXT[r] || (r === 1 ? 'A' : String(r));
export const cardName = (c) => rankText(c.r) + SUIT_SYM[c.s];

export function sortHand(hand, aceLow = false) {
  const v = (c) => (aceLow && c.r === 14 ? 1 : c.r);
  return hand.slice().sort((a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || v(a) - v(b));
}

// ----- trick taking -----

// Cards in `hand` that may be played to `trick` (array of {seat, card}).
export function followable(hand, trick) {
  if (!trick.length) return hand;
  const led = trick[0].card.s;
  const same = hand.filter((c) => c.s === led);
  return same.length ? same : hand;
}

// Seat that wins a complete trick. trump: suit letter or null.
export function trickWinner(trick, trump) {
  const led = trick[0].card.s;
  let best = trick[0];
  for (const t of trick.slice(1)) {
    const c = t.card, b = best.card;
    if (c.s === b.s ? c.r > b.r : c.s === trump && b.s !== trump) best = t;
  }
  return best.seat;
}

// ----- drawing -----

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
export { el };

export function cardEl(c, tag = 'div') {
  if (!c) return el(tag, 'pc back');
  const red = c.s === 'H' || c.s === 'D';
  const e = el(tag, `pc ${red ? 'red' : 'black'}`);
  const corner = el('span', 'pc-corner');
  corner.append(el('b', null, rankText(c.r)), el('i', null, SUIT_SYM[c.s]));
  e.append(corner, el('span', 'pc-mid', SUIT_SYM[c.s]));
  e.setAttribute('aria-label', cardName(c));
  e.dataset.id = c.id;
  e.dataset.k = c.id; // lets the card glide between redraws (see anim.js)
  return e;
}

// Where each seat sits on screen, relative to `me` at the bottom.
// Play goes clockwise: the next seat is on your left.
export function seatPositions(me, seats) {
  const pos = {};
  const order = seats === 2 ? ['top'] : seats === 3 ? ['left', 'right'] : ['left', 'top', 'right'];
  order.forEach((p, i) => { pos[(me + 1 + i) % seats] = p; });
  pos[me] = 'bottom';
  return pos;
}

// Other players around the table. info(seat) -> short text under the name.
export function seatsEl(v, ctx, info) {
  const pos = seatPositions(ctx.me, v.seats);
  const wrap = el('div', `seats seats-${v.seats}`);
  for (let s = 0; s < v.seats; s++) {
    if (s === ctx.me) continue;
    const box = el('div', `seat ${pos[s]} ${v.turn === s && v.winner === null ? 'active' : ''}`);
    box.dataset.o = `seat-${s}`;
    box.append(el('b', null, ctx.names[s]));
    const sub = info(s);
    if (sub) box.append(el('small', null, sub));
    wrap.append(box);
  }
  return wrap;
}

// The cards on the table in the middle, placed by seat.
// trick: [{seat, card}]; caption: text under it.
// winner: seat that took this (finished) trick; the cards then drift to them.
export function trickEl(trick, v, ctx, caption, winner = null) {
  const pos = seatPositions(ctx.me, v.seats);
  const box = el('div', 'trick');
  for (const t of trick) {
    const c = cardEl(t.card);
    c.dataset.from = `seat-${t.seat}`;
    c.classList.add(`at-${pos[t.seat]}`);
    if (t.win) c.classList.add('won');
    box.append(c);
  }
  const wrap = el('div', 'trick-wrap');
  wrap.append(box, el('div', 'trick-cap', caption || ''));
  if (winner !== null) {
    wrap.dataset.winner = winner;
    wrap.dataset.sig = trick.map((t) => t.card.id).join();
  }
  return wrap;
}

// The end of a hand: the last trick is shown like any other, and the result
// panel fades in once it has been gathered.
export function lastTrickThen(center, panel, trick, v, ctx, caption) {
  const cards = trickEl(trick.cards, v, ctx, caption, trick.winner);
  center.classList.add('stacked');
  panel.classList.add('after-trick');
  panel.style.animationDelay = `${TRICK_MS - trickAge(cards.dataset.sig)}ms`;
  center.append(cards, panel);
}

// My hand as buttons. playable: ids that may be tapped. selected: Set of ids.
export function handEl(hand, { playable, selected, onTap, aceLow = false }) {
  const row = el('div', 'pc-hand');
  for (const c of sortHand(hand, aceLow)) {
    const b = cardEl(c, 'button');
    b.dataset.from = 'deck';   // new cards fly in from the deck (or pop in when dealt)
    b.setAttribute('data-enter', '');
    const ok = !playable || playable.includes(c.id);
    b.disabled = !ok;
    if (ok && playable) b.classList.add('ok');
    if (selected && selected.has(c.id)) b.classList.add('sel');
    b.addEventListener('click', () => onTap(c));
    row.append(b);
  }
  return row;
}

// A simple table of running scores, used between hands.
export function scoreTable(rows, head) {
  const t = el('table', 'scores');
  const tr = el('tr');
  head.forEach((h) => tr.append(el('th', null, h)));
  t.append(tr);
  for (const r of rows) {
    const row = el('tr');
    r.forEach((x) => row.append(el('td', null, String(x))));
    t.append(row);
  }
  return t;
}

// ----- public memory for smarter computer players -----
// Everything here is information every player at the table has seen: the
// cards already played and which players have shown they are out of a suit.
// Computer players never look at anyone else's hand.

export function resetMemory(s) {
  s.played = [];
  s.voids = ['', '', '', ''];
}

// Call when `seat` plays `card` to s.trick (before pushing it).
export function remember(s, seat, card) {
  s.played = [...(s.played || []), card.id];
  const led = s.trick.length ? s.trick[0].card.s : null;
  if (led && card.s !== led && !(s.voids[seat] || '').includes(led)) {
    s.voids = s.voids.map((v, i) => (i === seat ? v + led : v));
  }
}

// Cards this seat has not seen yet (in other players' hands).
export function unseen(s, seat) {
  const seen = new Set([...(s.played || []), ...s.hands[seat].map((c) => c.id), ...s.trick.map((t) => t.card.id)]);
  return makeDeck().filter((c) => !seen.has(c.id));
}

// True if no unseen card of the same suit outranks `card`.
export const isBoss = (card, hidden) => !hidden.some((c) => c.s === card.s && c.r > card.r);

export const LEVELS = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'superhard', label: 'Super hard' },
];

export function pickRandom(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}
