// Go Fish. Seven cards each. On your turn ask the other player for a rank you
// hold. If they have any, they hand them all over and you go again. If not,
// "go fish": draw a card. Draw the rank you asked for and you go again;
// otherwise it's their turn. Four of a kind make a book and go down at once.
// When every book is made, the most books wins.
import { VERSUS } from '../ai/setups.js';
import { makeDeck, shuffle, el, rankText } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl, button } from './cardtable.js';

const HAND = 7;

function takeBooks(hand) {
  const by = {};
  for (const c of hand) (by[c.r] ||= []).push(c);
  const books = Object.keys(by).filter((r) => by[r].length === 4).map(Number);
  return { hand: hand.filter((c) => !books.includes(c.r)), books };
}

function refill(s, p) {
  // An empty hand draws a card if it can.
  if (s.hands[p].length || !s.stock.length) return s;
  const hands = s.hands.slice(); hands[p] = [s.stock[0]];
  return { ...s, hands, stock: s.stock.slice(1) };
}

function finishIfDone(s) {
  const total = s.books[0].length + s.books[1].length;
  if (total < 13) return s;
  const a = s.books[0].length, b = s.books[1].length;
  return { ...s, winner: a === b ? 'draw' : a > b ? 0 : 1 };
}

// Whose turn when the player to move has nothing to ask with.
function settleTurn(s) {
  let x = refill(refill(s, 0), 1);
  x = finishIfDone(x);
  if (x.winner !== null) return x;
  if (!x.hands[x.turn].length) {
    x = { ...x, turn: 1 - x.turn };
    if (!x.hands[x.turn].length) return finishIfDone({ ...x, winner: x.books[0].length === x.books[1].length ? 'draw' : x.books[0].length > x.books[1].length ? 0 : 1 });
  }
  return x;
}

// ---------- computer ----------
// Remembers only what was said out loud: ranks the other player asked for
// (they hold some) and ranks they didn't have when asked.
export function bot(s, seat, rng = Math.random, level = 'normal') {
  const hand = s.hands[seat];
  const ranks = [...new Set(hand.map((c) => c.r))];
  if (level === 'easy') return { type: 'ask', r: ranks[Math.floor(rng() * ranks.length)] };
  const count = (r) => hand.filter((c) => c.r === r).length;
  // Normal remembers what they asked for, but nothing else.
  if (level === 'normal') {
    const known = ranks.filter((r) => s.asked[1 - seat].includes(r));
    const from = known.length ? known : ranks;
    return { type: 'ask', r: from[Math.floor(rng() * from.length)] };
  }
  const foe = 1 - seat;
  const score = (r) => {
    // Holding fewer of a rank means they may hold more of it.
    let v = -0.6 * count(r);
    const asked = s.asked[foe].lastIndexOf(r);
    const denied = s.denied[seat].lastIndexOf(r);
    if (asked >= 0) v += 5 + (level === 'superhard' ? asked / 10 : 0);
    if (denied >= 0 && denied >= s.denied[seat].length - (level === 'superhard' ? 4 : 2)) v -= 4;
    return v + rng() * 0.1;
  };
  return { type: 'ask', r: ranks.sort((a, b) => score(b) - score(a))[0] };
}

export default {
  id: 'gofish',
  name: 'Go Fish',
  icon: '🐟',
  blurb: 'Ask for ranks, fish from the pond, and collect the most books.',
  secret: true,
  setups: VERSUS,
  botDelay: () => 900,

  setup(starter, rng = Math.random) {
    const deck = shuffle(makeDeck(), rng);
    const h0 = takeBooks(deck.slice(0, HAND)), h1 = takeBooks(deck.slice(HAND, HAND * 2));
    return {
      hands: [h0.hand, h1.hand], stock: deck.slice(HAND * 2), books: [h0.books, h1.books], turn: starter,
      asked: [[], []], denied: [[], []], log: null, winner: null,
    };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type !== 'ask') return { error: 'Ask for a rank.' };
    const r = Number(a.r);
    const hand = s.hands[player];
    if (!hand.some((c) => c.r === r)) return { error: 'You can only ask for a rank you hold.' };
    const foe = 1 - player;
    const theirs = s.hands[foe].filter((c) => c.r === r);
    const asked = s.asked.slice(); asked[player] = [...asked[player], r];
    const hands = s.hands.slice(), books = s.books.slice();
    let stock = s.stock, again, log, denied = s.denied;
    if (theirs.length) {
      hands[foe] = s.hands[foe].filter((c) => c.r !== r);
      const t = takeBooks([...hand, ...theirs]);
      hands[player] = t.hand; books[player] = [...books[player], ...t.books];
      again = true;
      log = { seat: player, r, got: theirs.length, book: t.books.length > 0, ids: theirs.map((c) => c.id) };
    } else {
      denied = s.denied.slice(); denied[player] = [...denied[player], r];
      const drawn = stock[0];
      stock = stock.slice(1);
      let mine = hand;
      if (drawn) mine = [...hand, drawn];
      const t = takeBooks(mine);
      hands[player] = t.hand; books[player] = [...books[player], ...t.books];
      again = Boolean(drawn && drawn.r === r);
      log = { seat: player, r, got: 0, fished: Boolean(drawn), lucky: again, book: t.books.length > 0, drawnId: drawn?.id };
    }
    const n = { ...s, hands, books, stock, asked, denied, log, turn: again ? player : foe };
    return { state: settleTurn(n) };
  },

  bot,

  view(s, p) {
    return {
      ...s, hands: undefined, stock: undefined,
      hand: s.hands[p], oppCount: s.hands[1 - p].length, stockCount: s.stock.length,
      // what you drew yourself is yours to see; what they drew isn't
      log: s.log && (s.log.seat === p ? s.log : { ...s.log, drawnId: undefined }),
    };
  },

  status(v, me, names) {
    const foe = 1 - me;
    if (v.winner === 'draw') return 'Same number of books: a draw';
    if (v.winner !== null) return v.winner === me ? `You win ${v.books[me].length}–${v.books[foe].length} 🎉` : `${names[v.winner]} wins ${v.books[v.winner].length}–${v.books[1 - v.winner].length}`;
    const l = v.log;
    let said = '';
    if (l) {
      const who = l.seat === me ? 'You' : names[l.seat];
      const r = `${rankText(l.r)}s`;
      said = l.got ? `${who} got ${l.got} ${r}${l.book ? ' and made a book' : ''}. ` : `${who} asked for ${r}: go fish${l.lucky ? ' (and drew one!)' : ''}. `;
    }
    return v.turn === me ? `${said}Your turn: tap a card to ask for that rank` : `${said}${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const wrap = el('div', 'dx gf');
    wrap.append(headEl({ value: v.books[me].length, label: 'Your books' }, { value: v.books[foe].length, label: `${names[foe]}'s books` }, null));
    const pond = el('button', 'pc back gf-pond');
    pond.dataset.o = 'deck';
    pond.disabled = true;
    pond.append(el('span', 'deck-count', String(v.stockCount)));
    const books = (seat) => {
      const row = el('div', `gf-books ${seat === me ? 'us' : 'them'}`);
      for (const r of v.books[seat]) row.append(el('span', 'gf-book', rankText(r)));
      return row;
    };
    const mid = [books(foe), pond, el('small', 'dx-info', 'the pond')];
    wrap.append(tableEl(tagEl(names[foe], 'them', v.turn === foe && v.winner === null), backsEl(v.oppCount, foe), ...mid));
    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct), books(me));
    wrap.append(you);
    const mark = new Set();
    if (v.log && v.log.seat === me) { (v.log.ids || []).forEach((id) => mark.add(id)); if (v.log.drawnId) mark.add(v.log.drawnId); }
    wrap.append(bigHandEl(v.hand.slice().sort((a, b) => a.r - b.r || a.s.localeCompare(b.s)), {
      sort: false,
      playable: canAct ? v.hand.map((c) => c.id) : [],
      mark,
      onTap: canAct ? (c) => send({ type: 'ask', r: c.r }) : null,
    }));
    root.append(wrap);
  },
};
