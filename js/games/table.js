// The shared card-table look used by every card game: a score header, a dark
// table with name tags around the edges and badges in the top corners, a
// "you" tag, and a big overlapping hand across the bottom.
// Styles are the .spx-* rules in css/app.css.
import { el, cardEl, seatPositions, SUITS } from './cards.js';
import { pressable } from '../press.js';

// parts: { left: {value, label, cls}, center: {label, value}, right: {...} }
export function headerEl({ left, center, right }) {
  const head = el('div', 'spx-head');
  const side = (x, cls) => {
    const b = el('div', `spx-score ${x.cls || cls}`);
    b.append(el('b', null, String(x.value)), el('small', null, x.label));
    return b;
  };
  const mid = el('div', 'spx-goal');
  mid.append(el('small', null, center.label), el('b', null, String(center.value)));
  head.append(side(left, 'us'), mid, side(right, 'them'));
  return head;
}

// A coloured badge for a table corner. cls: 'us' | 'them' | 'neutral'
export function badgeEl(cls, title, value, sub) {
  const b = el('div', `spx-badge ${cls}`);
  b.append(el('span', 'spx-badge-t', title), el('b', null, String(value)));
  if (sub) b.append(el('small', null, sub));
  return b;
}

// The table, with optional corner badges [left, right].
export function tableEl(badges = []) {
  const table = el('div', 'spx-table');
  if (badges.length) {
    const row = el('div', 'spx-badges');
    row.append(...badges.map((b) => b || el('span')));
    table.append(row);
  }
  return table;
}

// Name tags for every other seat. info(seat) -> { title, value, sub, cls }
// where cls is 'us' (partner, coral) or 'them' (cyan).
export function seatTags(v, ctx, info) {
  const pos = seatPositions(ctx.me, v.seats);
  const out = [];
  for (let s = 0; s < v.seats; s++) {
    if (s === ctx.me) continue;
    const i = info(s);
    const t = el('div', `spx-seat ${pos[s]} ${i.cls || 'them'} ${v.turn === s && v.winner === null ? 'active' : ''}`);
    t.dataset.o = `seat-${s}`;
    const box = el('div', 'spx-seat-bid');
    box.append(el('small', null, i.title), el('b', null, String(i.value)));
    if (i.sub) box.append(el('small', 'won', i.sub));
    t.append(box, el('div', 'spx-name', ctx.names[s]));
    out.push(t);
  }
  return out;
}

export function youEl(v, ctx, ...notes) {
  const you = el('div', `spx-you ${v.turn === ctx.me && v.winner === null ? 'active' : ''}`);
  you.append(el('span', 'spx-name', 'You'));
  for (const n of notes) if (n) you.append(el('span', `spx-you-bid ${n.dim ? 'dim' : ''}`, n.text || n));
  return you;
}

// Big overlapping hand. Order suits so colours alternate; `last` suit goes
// rightmost (spades in Spades, hearts in Hearts).
export function suitOrder(last) {
  const alt = { S: ['D', 'C', 'H', 'S'], H: ['C', 'D', 'S', 'H'], D: ['S', 'H', 'C', 'D'], C: ['H', 'S', 'D', 'C'] };
  return alt[last] || SUITS;
}

export function sortBy(hand, order, aceLow = false) {
  const v = (c) => (aceLow && c.r === 14 ? 1 : c.r);
  return hand.slice().sort((a, b) => order.indexOf(a.s) - order.indexOf(b.s) || v(a) - v(b));
}

// cards: already sorted. opts: { playable: ids|null (null = all), selected: Set,
//   onTap(card), make(card) -> element (defaults to a playing card) }
export function bigHandEl(cards, { playable = [], selected = null, onTap, make = (c) => cardEl(c, 'button') } = {}) {
  const select = playable === null || selected !== null;
  const hand = el('div', `spx-hand ${select ? 'select' : ''}`);
  hand.style.setProperty('--n', Math.max(cards.length, 1));
  for (const c of cards) {
    const b = make(c);
    b.classList.add('big');
    b.dataset.from = 'deck';
    b.setAttribute('data-enter', '');
    const ok = playable === null || playable.includes(c.id);
    b.disabled = !ok;
    if (ok && playable !== null) b.classList.add('ok');
    else if (!ok && playable && playable.length) b.classList.add('dim');
    if (selected && selected.has(c.id)) b.classList.add('sel');
    b.dataset.id = c.id;
    hand.append(b);
  }
  if (onTap) pressable(hand, {
    playable: playable && playable.map(String), // ids are read back from data-id, as text
    select,
    onTap: (id) => onTap(cards.find((c) => String(c.id) === id)),
  });
  return hand;
}

// A panel in the middle of the table (bids, results, choices).
export function panelEl(title, ...kids) {
  const p = el('div', 'spx-panel');
  if (title) p.append(el('h4', null, title));
  p.append(...kids.filter(Boolean));
  return p;
}

export function goButton(text, onClick, disabled = false) {
  const b = el('button', 'spx-go', text);
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}
