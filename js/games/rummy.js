// Rummy (basic): draw a card, put down sets (3–4 of a rank) and runs
// (3+ in a row of one suit, ace low), add cards to any meld on the table,
// then discard one. First to get rid of every card wins the hand.
import {
  makeDeck, shuffle, sortHand, SUIT_SYM, pickRandom,
  el, cardEl, scoreTable,
} from './cards.js';
import { headerEl, tableEl, badgeEl, seatTags, youEl, bigHandEl, sortBy, suitOrder, panelEl, goButton } from './table.js';

const val = (c) => (c.r === 14 ? 1 : c.r);
const deadwood = (c) => Math.min(10, val(c));

export function meldKind(cards) {
  if (cards.length < 3) return null;
  if (cards.length <= 4 && cards.every((c) => c.r === cards[0].r)) return 'set';
  if (cards.every((c) => c.s === cards[0].s)) {
    const vs = cards.map(val).sort((a, b) => a - b);
    if (vs.every((x, i) => i === 0 || x === vs[i - 1] + 1)) return 'run';
  }
  return null;
}

const sortMeld = (cards) => cards.slice().sort((a, b) => val(a) - val(b) || a.s.localeCompare(b.s));

// Biggest meld that can be made from `hand`, or null.
export function findMeld(hand) {
  let best = null;
  const byRank = {};
  for (const c of hand) (byRank[c.r] ||= []).push(c);
  for (const cs of Object.values(byRank)) if (cs.length >= 3 && (!best || cs.length > best.length)) best = cs.slice(0, 4);
  for (const s of Object.keys(SUIT_SYM)) {
    const cs = sortMeld(hand.filter((c) => c.s === s));
    let run = [];
    for (const c of cs) {
      run = run.length && val(c) === val(run[run.length - 1]) + 1 ? [...run, c] : [c];
      if (run.length >= 3 && (!best || run.length > best.length)) best = run.slice();
    }
  }
  return best;
}

function findLayoff(hand, melds) {
  for (const c of hand) {
    const m = melds.find((m2) => meldKind([...m2.cards, c]));
    if (m) return { id: c.id, meld: m.id };
  }
  return null;
}

function refillStock(s, rng) {
  if (s.stock.length || s.discard.length < 2) return;
  const top = s.discard.pop();
  s.stock = shuffle(s.discard, rng);
  s.discard = [top];
  s.reshuffles = (s.reshuffles || 0) + 1;
}

// After the deck has run out this many times, nobody is going out: the hand
// ends and the lowest count of points left in hand wins.
const MAX_RESHUFFLES = 3;

const clone = (s) => ({
  ...s,
  stock: s.stock.slice(), discard: s.discard.slice(),
  hands: s.hands.map((h) => h.slice()), melds: s.melds.map((m) => ({ ...m, cards: m.cards.slice() })),
});

function finish(s, seat) {
  s.winner = seat;
  s.phase = 'over';
  s.lastHand = s.hands.map((h) => h.reduce((a, c) => a + deadwood(c), 0));
}

// ----- hard computer player -----
// Counts which useful cards are still unseen (not in its hand, on the table or
// in the discard pile), and avoids discarding what the next player has shown
// they want.
function hardBot(s, seat) {
  const hand = s.hands[seat];
  const seen = new Set([...hand, ...s.discard, ...s.melds.flatMap((m) => m.cards)].map((c) => c.id));
  const hidden = makeDeck().filter((c) => !seen.has(c.id));
  // How many unseen cards would turn `c` into part of a meld with our hand.
  const outs = (c, cards) => {
    const others = cards.filter((d) => d.id !== c.id);
    let n = 0;
    const sameRank = others.filter((d) => d.r === c.r).length;
    if (sameRank >= 1) n += hidden.filter((h) => h.r === c.r).length;
    const suit = others.filter((d) => d.s === c.s).map(val);
    const v = val(c);
    if (suit.includes(v - 1) || suit.includes(v + 1) || suit.includes(v - 2) || suit.includes(v + 2)) {
      n += hidden.filter((h) => h.s === c.s && Math.abs(val(h) - v) <= 2 && val(h) !== v).length;
    }
    return n;
  };

  if (s.phase === 'draw') {
    const top = s.discard[s.discard.length - 1];
    if (top) {
      const m = findMeld([...hand, top]);
      if ((m && m.includes(top)) || s.melds.some((x) => meldKind([...x.cards, top]))) return { type: 'drawDiscard' };
    }
    return s.stock.length || s.discard.length >= 2 ? { type: 'drawStock' } : { type: 'drawDiscard' };
  }

  const m = findMeld(hand);
  // (Holding melds back to go out all at once tested worse, so put them down.)
  if (m) return { type: 'meld', ids: m.map((c) => c.id) };
  const lo = findLayoff(hand, s.melds);
  if (lo) return { type: 'layoff', ...lo };

  const next = (seat + 1) % s.seats;
  const wanted = (s.pickups || []).filter((p) => p.seat === next).map((p) => ({ r: Number(p.id.slice(1)), s: p.id[0] }));
  const helpsNext = (c) => wanted.some((w) => w.r === c.r || (w.s === c.s && Math.abs((w.r === 14 ? 1 : w.r) - val(c)) <= 2));
  const fitsTable = (c) => s.melds.some((x) => meldKind([...x.cards, c]));
  const pool = hand.filter((c) => c.id !== s.took || hand.length === 1);
  const score = (c) => {
    const o = outs(c, hand);
    return deadwood(c) + (o === 0 ? 20 : 0) - 4 * o - (helpsNext(c) ? 12 : 0) - (fitsTable(c) ? 6 : 0);
  };
  const pick = pool.reduce((a, c) => (score(c) > score(a) ? c : a));
  return { type: 'discard', id: pick.id };
}

const rummy = {
  id: 'rummy',
  name: 'Rummy',
  icon: '🂡',
  blurb: 'Make sets and runs, then go out. Add computers if you like.',
  secret: true,
  botDelay: (s) => (s.phase === 'draw' ? 900 : 1100),
  setups: [
    { id: 'duo', label: 'Just us two', detail: '10 cards each', seats: 2, humans: [0, 1] },
    { id: 'three', label: 'Us + 1 computer', detail: '7 cards each', seats: 3, humans: [0, 1] },
    { id: 'four', label: 'Us + 2 computers', detail: '7 cards each', seats: 4, humans: [0, 2] },
  ],

  setup(starter, rng, setup) {
    const n = setup.seats;
    const deck = shuffle(makeDeck(), rng);
    const size = n === 2 ? 10 : 7;
    const hands = Array.from({ length: n }, () => deck.splice(0, size));
    return {
      seats: n, humans: setup.humans, stock: deck, discard: [deck.pop()], hands,
      melds: [], nextMeld: 1, turn: setup.humans[starter] ?? 0, phase: 'draw', took: null,
      winner: null, lastHand: null, log: '',
    };
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The hand is over.' };
    if (seat !== state.turn) return { error: 'Not your turn.' };
    const s = clone(state);
    const hand = s.hands[seat];
    s.logBy = seat;
    const take = (ids) => ids.map((id) => hand.find((c) => c.id === id));

    if (a.type === 'drawStock' || a.type === 'drawDiscard') {
      if (s.phase !== 'draw') return { error: 'You already drew this turn.' };
      if (a.type === 'drawStock') {
        if (!s.stock.length && (s.reshuffles || 0) >= MAX_RESHUFFLES) {
          const pts = s.hands.map((h) => h.reduce((a, c) => a + deadwood(c), 0));
          const lo = Math.min(...pts);
          finish(s, pts.indexOf(lo));
          s.stalled = true;
          return { state: s };
        }
        refillStock(s, rng);
        if (!s.stock.length) return { error: 'The deck is empty. Take the discard.' };
        hand.push(s.stock.pop());
        s.took = null;
        s.log = 'drew from the deck';
      } else {
        if (!s.discard.length) return { error: 'The discard pile is empty.' };
        const c = s.discard.pop();
        hand.push(c);
        s.took = c.id;
        s.pickups = [...(s.pickups || []), { seat, id: c.id }];
        s.log = `took the ${c.r === 14 ? 'A' : c.r > 10 ? 'JQK'[c.r - 11] : c.r}${SUIT_SYM[c.s]}`;
      }
      s.phase = 'play';
      return { state: s };
    }
    if (s.phase !== 'play') return { error: 'Draw a card first.' };

    if (a.type === 'meld') {
      const ids = Array.isArray(a.ids) ? [...new Set(a.ids)] : [];
      const cards = take(ids);
      if (cards.some((c) => !c)) return { error: 'You do not have those cards.' };
      const kind = meldKind(cards);
      if (!kind) return { error: 'That is not a set (3–4 of a kind) or a run (3+ in a row, same suit).' };
      s.hands[seat] = hand.filter((c) => !ids.includes(c.id));
      s.melds.push({ id: s.nextMeld++, owner: seat, cards: sortMeld(cards) });
      s.log = `put down a ${kind}`;
      if (!s.hands[seat].length) finish(s, seat);
      return { state: s };
    }

    if (a.type === 'layoff') {
      const [card] = take([a.id]);
      const m = s.melds.find((x) => x.id === a.meld);
      if (!card || !m) return { error: 'Pick one of your cards, then a meld on the table.' };
      if (!meldKind([...m.cards, card])) return { error: 'That card does not fit that meld.' };
      m.cards = sortMeld([...m.cards, card]);
      s.hands[seat] = hand.filter((c) => c !== card);
      s.log = 'added a card to a meld';
      if (!s.hands[seat].length) finish(s, seat);
      return { state: s };
    }

    if (a.type === 'discard') {
      const [card] = take([a.id]);
      if (!card) return { error: 'You do not have that card.' };
      if (card.id === s.took && hand.length > 1) return { error: 'You can\'t discard the card you just picked up.' };
      s.hands[seat] = hand.filter((c) => c !== card);
      s.discard.push(card);
      s.log = 'discarded';
      if (!s.hands[seat].length) { finish(s, seat); return { state: s }; }
      s.turn = (seat + 1) % s.seats;
      s.phase = 'draw';
      s.took = null;
      return { state: s };
    }
    return { error: 'Unknown move.' };
  },

  bot(s, seat, rng = Math.random, level = 'normal') {
    if (level === 'hard') return hardBot(s, seat);
    if (level === 'easy' && rng() < 0.6) {
      const hand = s.hands[seat];
      if (s.phase === 'draw') return { type: s.stock.length || s.discard.length >= 2 ? 'drawStock' : 'drawDiscard' };
      const m = findMeld(hand);
      if (m && rng() < 0.6) return { type: 'meld', ids: m.map((c) => c.id) };
      const pool = hand.filter((c) => c.id !== s.took || hand.length === 1);
      return { type: 'discard', id: pickRandom(pool, rng).id };
    }
    const hand = s.hands[seat];
    if (s.phase === 'draw') {
      const top = s.discard[s.discard.length - 1];
      if (top) {
        const m = findMeld([...hand, top]);
        const fits = (m && m.includes(top)) || s.melds.some((x) => meldKind([...x.cards, top]));
        if (fits) return { type: 'drawDiscard' };
      }
      return s.stock.length || s.discard.length >= 2 ? { type: 'drawStock' } : { type: 'drawDiscard' };
    }
    const m = findMeld(hand);
    if (m) return { type: 'meld', ids: m.map((c) => c.id) };
    const lo = findLayoff(hand, s.melds);
    if (lo) return { type: 'layoff', ...lo };
    // Discard the highest card that isn't close to forming a meld.
    const near = (c) => hand.some((d) => d !== c && (d.r === c.r || (d.s === c.s && Math.abs(val(d) - val(c)) <= 2)));
    const pool = hand.filter((c) => c.id !== s.took || hand.length === 1);
    const pick = pool.reduce((a, c) => ((near(c) ? 0 : 100) + deadwood(c) > (near(a) ? 0 : 100) + deadwood(a) ? c : a));
    return { type: 'discard', id: pick.id };
  },

  view(s, p) {
    return {
      seats: s.seats, humans: s.humans, turn: s.turn, phase: s.phase, winner: s.winner,
      hand: s.hands[p], counts: s.hands.map((h) => h.length),
      melds: s.melds, top: s.discard[s.discard.length - 1] || null, stockCount: s.stock.length,
      took: s.turn === p ? s.took : null, stalled: !!s.stalled, lastHand: s.lastHand, log: s.log, logBy: s.logBy ?? null,
      hands: s.winner !== null ? s.hands : null,
    };
  },

  status(v, me, names) {
    if (v.winner !== null && v.stalled) return v.winner === me ? 'Deck ran out: you win with the fewest points 🎉' : `Deck ran out: ${names[v.winner]} wins with the fewest points`;
    if (v.winner !== null) return v.winner === me ? 'You went out! 🎉' : `${names[v.winner]} went out`;
    if (v.turn !== me) return `${names[v.turn]}'s turn`;
    return v.phase === 'draw' ? 'Your turn: draw from the deck or take the discard' : 'Meld if you can, then discard one card';
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const sel = selection(v.hand);
    const redraw = () => { root.replaceChildren(); rummy.render(root, v, ctx); };
    const wrap = el('div', 'spx rummy');
    const rivals = Array.from({ length: v.seats }, (_, i) => i).filter((s) => s !== me);
    const closest = rivals.reduce((a, s) => (v.counts[s] < v.counts[a] ? s : a));
    const meldsOf = (s) => v.melds.filter((m) => m.owner === s).length;

    // Header: your cards, the deck, the rival closest to going out.
    wrap.append(headerEl({
      left: { value: v.counts[me], label: 'Your cards', cls: 'us' },
      center: { label: 'DECK', value: v.stockCount },
      right: { value: v.counts[closest], label: `${names[closest]}'s cards`, cls: 'them' },
    }));

    const table = tableEl([
      badgeEl('us', 'Your melds', meldsOf(me)),
      badgeEl('them', 'Their melds', rivals.reduce((a, s) => a + meldsOf(s), 0)),
    ]);
    table.classList.add('rm-felt');
    table.append(...seatTags(v, ctx, (s) => ({ title: 'Cards', value: v.counts[s], sub: `${meldsOf(s)} meld${meldsOf(s) === 1 ? '' : 's'}`, cls: 'them' })));

    const center = el('div', 'spx-center rm-center');
    const piles = el('div', 'rm-piles');
    const stock = cardEl(null, 'button');
    stock.dataset.o = 'deck';
    stock.classList.add('rm-stock');
    stock.append(el('span', 'deck-count', String(v.stockCount)));
    stock.disabled = !(canAct && v.phase === 'draw');
    stock.setAttribute('aria-label', 'Draw from the deck');
    stock.addEventListener('click', () => send({ type: 'drawStock' }));
    const disc = v.top ? cardEl(v.top, 'button') : el('button', 'pc empty');
    if (v.top && v.logBy !== null) disc.dataset.from = `seat-${v.logBy}`;
    disc.disabled = !(canAct && v.phase === 'draw' && v.top);
    disc.setAttribute('aria-label', 'Take the discard');
    disc.addEventListener('click', () => send({ type: 'drawDiscard' }));
    if (canAct && v.phase === 'draw') { stock.classList.add('ok'); if (v.top) disc.classList.add('ok'); }
    piles.append(stock, disc);
    center.append(piles);
    center.append(el('div', 'trick-cap', v.log && v.logBy !== null && v.logBy !== me ? `${names[v.logBy]} ${v.log}`
      : canAct && v.phase === 'draw' ? 'Tap the deck or the discard' : ''));

    const melds = el('div', 'rm-melds');
    if (!v.melds.length) melds.append(el('p', 'spx-note', 'No melds on the table yet'));
    for (const m of v.melds) {
      const b = el('button', `rm-meld ${m.owner === me ? 'mine' : ''}`);
      b.append(el('small', null, m.owner === me ? 'You' : names[m.owner]));
      const row = el('div', 'rm-row');
      m.cards.forEach((c) => { const e = cardEl(c); e.dataset.from = `seat-${m.owner}`; row.append(e); });
      b.append(row);
      const one = sel.size === 1 ? v.hand.find((c) => sel.has(c.id)) : null;
      b.disabled = !(canAct && v.phase === 'play' && one && meldKind([...m.cards, one]));
      if (!b.disabled) b.classList.add('ok');
      b.addEventListener('click', () => { const id = [...sel][0]; sel.clear(); send({ type: 'layoff', id, meld: m.id }); });
      melds.append(b);
    }
    center.append(melds);

    if (v.winner !== null) {
      const rows = v.lastHand.map((pts, s) => [s === me ? 'You' : names[s], s === v.winner && !v.stalled ? 'went out' : `${pts}`]);
      center.append(panelEl(v.stalled ? 'Deck ran out' : 'Hand over', scoreTable(rows, ['', 'Points left'])));
    }
    table.append(center);
    wrap.append(table);

    wrap.append(youEl(v, ctx, canAct ? (v.phase === 'draw' ? 'draw a card' : 'meld, then discard 1') : ''));

    if (canAct && v.phase === 'play') {
      const picked = v.hand.filter((c) => sel.has(c.id));
      const bar = el('div', 'rm-bar');
      bar.append(
        goButton('Put down', () => { sel.clear(); send({ type: 'meld', ids: picked.map((c) => c.id) }); }, !meldKind(picked)),
        goButton('Discard', () => { sel.clear(); send({ type: 'discard', id: picked[0].id }); }, picked.length !== 1),
      );
      bar.lastChild.classList.add('alt');
      wrap.append(bar, el('p', 'muted small center',
        'Select 3+ cards for a set or run, or 1 card then tap a meld to add it, or 1 card to discard.'));
    }

    wrap.append(bigHandEl(sortBy(v.hand, suitOrder('D'), true), {
      playable: canAct && v.phase === 'play' ? null : [],
      selected: sel,
      onTap: (c) => { if (sel.has(c.id)) sel.delete(c.id); else sel.add(c.id); redraw(); },
    }));
    root.append(wrap);
  },
};

let selKey = '', selSet = new Set();
function selection(hand) {
  const key = hand.map((c) => c.id).sort().join();
  if (key !== selKey) {
    const keep = new Set(hand.map((c) => c.id));
    selSet = new Set([...selSet].filter((id) => keep.has(id)));
    selKey = key;
  }
  return selSet;
}

export default rummy;
