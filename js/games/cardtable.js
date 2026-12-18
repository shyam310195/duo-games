// The card-table look shared by the newer two-player card games, matching the
// Spades table: a dark score header, a navy table with name tags, a "YOU" tag
// and a large overlapping hand.
import { el, cardEl } from './cards.js';

// Score header. items: [{ label, value, cls }] with an optional middle goal.
export function headEl(left, right, goal) {
  const h = el('div', `dx-head${goal ? ' has-goal' : ''}`);
  const side = (x, cls) => { const d = el('div', `dx-score ${cls}`); d.append(el('b', null, String(x.value)), el('small', null, x.label)); return d; };
  h.append(side(left, 'us'));
  // goal: a value shown under GOAL, or { label, value } for another heading.
  if (goal) {
    const [label, value] = typeof goal === 'object' ? [goal.label, goal.value] : ['GOAL', goal];
    const g = el('div', 'dx-goal'); g.append(el('small', null, label), el('b', null, String(value))); h.append(g);
  }
  else h.append(el('span'));
  h.append(side(right, 'them'));
  return h;
}

// A name tag. cls 'us' (coral) or 'them' (blue).
export function tagEl(name, cls, active, sub) {
  const t = el('div', `dx-tag ${cls}${active ? ' active' : ''}`);
  t.append(el('span', 'dx-name', name));
  if (sub) t.append(el('small', 'dx-sub', sub));
  return t;
}

// The navy table holding the opponent's tag on top and whatever goes in the middle.
export function tableEl(top, ...middle) {
  const t = el('div', 'dx-table');
  if (top) { top.classList.add('dx-top'); t.append(top); }
  const mid = el('div', 'dx-mid');
  mid.append(...middle.filter(Boolean));
  t.append(mid);
  return t;
}

// The opponent's cards, face down, in a small fan.
export function backsEl(n, seat) {
  const f = el('div', 'dx-backs');
  f.dataset.o = `seat-${seat}`;
  for (let i = 0; i < Math.min(n, 12); i++) f.append(cardEl(null));
  if (n) f.append(el('span', 'dx-count', String(n)));
  return f;
}

// Alternate colours by suit so neighbouring suits are easy to tell apart.
const ORDER = ['S', 'H', 'C', 'D'];
export function sortCards(hand, aceLow = false) {
  const v = (c) => (aceLow && c.r === 14 ? 1 : c.r);
  return hand.slice().sort((a, b) => ORDER.indexOf(a.s) - ORDER.indexOf(b.s) || v(a) - v(b));
}

// My hand: big overlapping cards. opts: { playable: ids | null (all), selected: Set,
// onTap(card), aceLow, sort: false to keep the given order, mark: Set of ids to outline }
export function bigHandEl(hand, opts = {}) {
  const row = el('div', 'dx-hand');
  const cards = opts.sort === false ? hand : sortCards(hand, opts.aceLow);
  row.style.setProperty('--n', cards.length);
  for (const c of cards) {
    const b = cardEl(c, 'button');
    b.dataset.from = 'deck';
    b.setAttribute('data-enter', '');
    const ok = !opts.playable || opts.playable.includes(c.id);
    b.disabled = !ok || !opts.onTap;
    if (ok && opts.playable && opts.onTap) b.classList.add('ok');
    if (opts.selected && opts.selected.has(c.id)) b.classList.add('sel');
    if (opts.mark && opts.mark.has(c.id)) b.classList.add('got');
    if (opts.onTap) b.addEventListener('click', () => opts.onTap(c));
    row.append(b);
  }
  return row;
}

// Stock and discard piles.
export function pilesEl({ stock, top, onStock, onTop, stockOk, topOk, from }) {
  const p = el('div', 'dx-piles');
  const s = cardEl(null, 'button');
  s.dataset.o = 'deck';
  s.classList.add('dx-stock');
  s.append(el('span', 'deck-count', String(stock)));
  s.disabled = !stockOk;
  if (stockOk) s.classList.add('ok');
  s.setAttribute('aria-label', `Draw from the deck (${stock} left)`);
  if (onStock) s.addEventListener('click', onStock);
  const d = top ? cardEl(top, 'button') : el('button', 'pc empty');
  if (top && from != null) d.dataset.from = from;
  d.disabled = !topOk;
  if (topOk) d.classList.add('ok');
  d.setAttribute('aria-label', top ? 'Discard pile' : 'Empty discard pile');
  if (onTop) d.addEventListener('click', onTop);
  p.append(s, d);
  return p;
}

// Selection of cards that survives redraws while the hand stays the same.
export function selector() {
  let key = '', set = new Set();
  return (hand) => {
    const k = hand.map((c) => c.id).sort().join();
    if (k !== key) { const keep = new Set(hand.map((c) => c.id)); set = new Set([...set].filter((id) => keep.has(id))); key = k; }
    return set;
  };
}

export function button(text, cls, onClick, disabled = false) {
  const b = el('button', cls, text);
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}
