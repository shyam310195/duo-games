// Crazy Eights: 7 cards each. Play a card matching the top card's suit or
// rank. Eights are wild: play one any time and name the next suit. Can't play?
// Draw until you can (if the deck runs out, pass). First to empty their hand wins.
import { makeDeck, shuffle, el, cardEl, rankText, SUIT_SYM, SUIT_NAME } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl, pilesEl, button } from './cardtable.js';
import { recall, keep, blend } from '../ai/memory.js';
import { VERSUS } from '../ai/setups.js';

const HAND = 7;
const MEM = 'crazy8';
const SUITS = ['S', 'H', 'C', 'D'];

const playable = (c, top, suit) => c.r === 8 || c.s === suit || c.r === top.r;

function refill(s, rng) {
  if (s.stock.length || s.discard.length < 2) return;
  const top = s.discard.pop();
  s.stock = shuffle(s.discard, rng);
  s.discard = [top];
}

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), stock: s.stock.slice(), discard: s.discard.slice(),
  voids: s.voids.map((v) => v.slice()), log: s.log, history: s.history.slice(),
});

const legalFor = (s, seat) => s.hands[seat].filter((c) => playable(c, s.discard[s.discard.length - 1], s.suit));

// ----- computer players -----
// Everything here uses only my hand, the cards played, and what the other
// player has shown: when they draw, they had nothing for that suit and rank.
function unseen(s, seat) {
  const seen = new Set([...s.hands[seat], ...s.discard].map((c) => c.id));
  return makeDeck().filter((c) => !seen.has(c.id));
}

// Chance the other player can follow a given suit and rank.
function followChance(s, seat, suit, rank, model) {
  const foe = 1 - seat;
  const n = s.hands[foe].length;
  const pool = unseen(s, seat);
  const good = pool.filter((c) => c.r === 8 || (c.s === suit && !s.voids[foe].includes(suit)) || c.r === rank).length;
  if (!pool.length) return 0;
  // Chance that at least one of their n cards is good, from a pool this size.
  let miss = 1;
  for (let i = 0; i < n; i++) miss *= Math.max(0, (pool.length - good - i) / (pool.length - i));
  let p = 1 - miss;
  if (model && model.keepsSuit != null && s.declared?.[foe] === suit) p = Math.min(1, p + 0.3 * model.keepsSuit);
  return p;
}

function chooseSuit(hand, s, seat, level) {
  const counts = SUITS.map((x) => hand.filter((c) => c.s === x && c.r !== 8).length);
  let best = 0, bv = -Infinity;
  SUITS.forEach((x, i) => {
    let v = counts[i];
    if (level !== 'normal' && s.voids[1 - seat].includes(x)) v += 2.5;
    if (v > bv) { bv = v; best = i; }
  });
  return SUITS[best];
}

function botMove(s, seat, rng, level) {
  const hand = s.hands[seat];
  const legal = legalFor(s, seat);
  if (!legal.length) return s.stock.length || s.discard.length > 1 ? { type: 'draw' } : { type: 'pass' };
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  if (level === 'easy') {
    const c = pick(legal);
    return { type: 'play', id: c.id, suit: c.r === 8 ? pick(SUITS) : undefined };
  }
  const non8 = legal.filter((c) => c.r !== 8);
  const count = (x) => hand.filter((c) => c.s === x && c.r !== 8).length;
  if (level === 'normal') {
    if (non8.length) {
      const c = non8.reduce((a, b) => (count(b.s) > count(a.s) || (count(b.s) === count(a.s) && b.r > a.r) ? b : a));
      return { type: 'play', id: c.id };
    }
    const c = legal[0];
    return { type: 'play', id: c.id, suit: chooseSuit(hand.filter((x) => x !== c), s, seat, level) };
  }
  // Hard and super hard: score each option by what it leaves us and how
  // likely the other player is to be stuck after it.
  const model = level === 'superhard' ? recall(MEM, () => ({ n: 0, keepsSuit: null })) : null;
  const foeCards = s.hands[1 - seat].length;
  const options = [];
  for (const c of legal) {
    const rest = hand.filter((x) => x !== c);
    const suits = c.r === 8 ? SUITS : [c.s];
    for (const suit of suits) {
      let v = 0;
      const stuck = 1 - followChance(s, seat, suit, c.r === 8 ? 0 : c.r, model);
      v += stuck * (foeCards <= 2 ? 8 : 4);
      // Keep cards that will be playable next time: our cards in that suit.
      v += 0.8 * rest.filter((x) => x.s === suit || x.r === c.r).length;
      // Eights are precious: save them unless the other player is nearly out.
      if (c.r === 8) v -= foeCards <= 2 ? 0 : level === 'superhard' ? 3.5 + (rest.length <= 2 ? -2 : 0) : 3;
      // Get rid of high cards early (they cost points when someone else goes out).
      v += c.r === 8 ? 0 : Math.min(10, c.r) * 0.05;
      if (level === 'superhard') {
        // Two-step plan: can we follow ourselves after their likely reply?
        const follow = rest.some((x) => x.r === 8 || x.s === suit);
        if (!follow) v -= 0.8;
        if (rest.length === 1 && (rest[0].s === suit || rest[0].r === 8 || rest[0].r === c.r)) v += 3;
      }
      options.push({ c, suit, v });
    }
  }
  options.sort((a, b) => b.v - a.v);
  const o = options[0];
  return { type: 'play', id: o.c.id, suit: o.c.r === 8 ? o.suit : undefined };
}

const game = {
  id: 'crazy8',
  name: 'Crazy Eights',
  icon: '8️⃣',
  blurb: 'Match suit or rank; eights are wild. Empty your hand first.',
  secret: true,
  setups: VERSUS,
  botDelay: (s) => (s.last === 'draw' ? 500 : 850),

  setup(starter, rng, setup) {
    const deck = shuffle(makeDeck(), rng);
    const hands = [deck.splice(0, HAND), deck.splice(0, HAND)];
    // The first card turned up must not be an eight.
    let i = deck.findIndex((c) => c.r !== 8);
    const [top] = deck.splice(i, 1);
    return {
      humans: (setup || VERSUS[0]).humans, hands, stock: deck, discard: [top], suit: top.s, turn: starter,
      winner: null, voids: [[], []], declared: [null, null], last: null, log: '', logBy: null, history: [],
    };
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The hand is over.' };
    if (seat !== state.turn) return { error: 'Not your turn.' };
    const s = clone(state);
    s.declared = s.declared.slice();
    const hand = s.hands[seat];
    const top = s.discard[s.discard.length - 1];
    s.logBy = seat;
    if (a.type === 'draw') {
      if (legalFor(s, seat).length) return { error: 'You have a card you can play.' };
      refill(s, rng);
      if (!s.stock.length) return { error: 'The deck is empty: pass.' };
      if (!s.voids[seat].includes(s.suit)) s.voids[seat].push(s.suit);
      hand.push(s.stock.pop());
      s.last = 'draw';
      s.log = 'drew a card';
      return { state: s };
    }
    if (a.type === 'pass') {
      refill(s, rng);
      if (legalFor(s, seat).length || s.stock.length) return { error: 'You can still play or draw.' };
      s.turn = 1 - seat;
      s.last = 'pass';
      s.log = 'passed';
      s.passes = (s.passes || 0) + 1;
      if (s.passes >= 2) {
        // Nobody can move: fewest cards wins (a tie is a draw).
        const [a, b] = s.hands.map((h) => h.length);
        s.winner = a === b ? 'draw' : a < b ? 0 : 1;
        s.blocked = true;
      }
      return { state: s };
    }
    if (a.type !== 'play') return { error: 'Unknown move.' };
    const c = hand.find((x) => x.id === a.id);
    if (!c) return { error: 'You don\'t have that card.' };
    if (!playable(c, top, s.suit)) return { error: `Play a ${SUIT_NAME[s.suit].slice(0, -1)}, a ${rankText(top.r)}, or an eight.` };
    if (c.r === 8 && !SUITS.includes(a.suit)) return { error: 'Choose a suit.' };
    s.hands[seat] = hand.filter((x) => x !== c);
    s.discard.push(c);
    // Learning: did the last suit this player named match what they played next?
    if (s.declared[seat]) s.history.push({ seat, kept: c.s === s.declared[seat] && c.r !== 8 });
    s.declared[seat] = c.r === 8 ? a.suit : null;
    s.suit = c.r === 8 ? a.suit : c.s;
    s.last = 'play';
    s.passes = 0;
    s.log = c.r === 8 ? `played an eight: ${SUIT_NAME[a.suit]}` : `played the ${rankText(c.r)}${SUIT_SYM[c.s]}`;
    if (!s.hands[seat].length) { s.winner = seat; return { state: s }; }
    s.turn = 1 - seat;
    return { state: s };
  },

  bot: (s, seat, rng = Math.random, level = 'normal') => botMove(s, seat, rng, level),

  // People often name the suit they hold the most of. Learn how often that is
  // true here, from what they play after naming one.
  learn(s) {
    const m = recall(MEM, () => ({ n: 0, keepsSuit: null }));
    for (const h of s.history) if (s.humans.includes(h.seat)) { m.n++; m.keepsSuit = blend(m.keepsSuit, h.kept ? 1 : 0, m.n); }
    keep(MEM);
  },

  view(s, p) {
    const top = s.discard[s.discard.length - 1];
    return {
      turn: s.turn, winner: s.winner, blocked: !!s.blocked, hand: s.hands[p], oppCount: s.hands[1 - p].length, top, suit: s.suit,
      stock: s.stock.length + Math.max(0, s.discard.length - 1), log: s.log, logBy: s.logBy, last: s.last,
      legal: s.turn === p ? legalFor(s, p).map((c) => c.id) : [],
      oppHand: s.winner !== null ? s.hands[1 - p] : null,
    };
  },

  status(v, me, names) {
    if (v.winner === 'draw') return 'Nobody can play: a draw';
    if (v.winner !== null && v.blocked) return v.winner === me ? 'Nobody can play: you have fewer cards and win 🎉' : `Nobody can play: ${names[v.winner]} has fewer cards and wins`;
    if (v.winner !== null) return v.winner === me ? 'You went out! 🎉' : `${names[v.winner]} went out`;
    if (v.turn !== me) return `${names[v.turn]}'s turn`;
    if (!v.legal.length) return v.stock ? 'Nothing to play: draw a card' : 'Nothing to play and no cards left: pass';
    return `Your turn: play a ${SUIT_SYM[v.suit]}, a ${rankText(v.top.r)} or an 8`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const wrap = el('div', 'dx');
    const stuck = canAct && !v.legal.length;
    const piles = pilesEl({
      stock: v.stock, top: v.top, from: v.logBy !== null ? `seat-${v.logBy}` : null,
      stockOk: stuck && v.stock > 0, topOk: false, onStock: () => send({ type: 'draw' }),
    });
    const suit = el('div', `dx-suit ${v.suit === 'H' || v.suit === 'D' ? 'red' : ''}`, `${SUIT_SYM[v.suit]} ${SUIT_NAME[v.suit]}`);
    const mid = [piles, suit];
    if (v.log && v.logBy === foe) mid.push(el('div', 'dx-log', `${names[foe]} ${v.log}`));
    if (v.oppHand) {
      const row = el('div', 'rm-row');
      v.oppHand.forEach((c) => row.append(cardEl(c)));
      mid.push(row);
    }
    wrap.append(tableEl(tagEl(names[foe], 'them', v.turn === foe && v.winner === null), backsEl(v.oppCount, foe), ...mid));
    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct), el('span', 'dx-info', `${v.hand.length} card${v.hand.length === 1 ? '' : 's'}`));
    wrap.append(you);
    if (stuck && !v.stock) wrap.append(button('Pass', 'btn primary', () => send({ type: 'pass' })));
    wrap.append(bigHandEl(v.hand, {
      playable: canAct ? v.legal : [],
      onTap: canAct ? (c) => {
        if (c.r !== 8) return send({ type: 'play', id: c.id });
        suitSheet((x) => send({ type: 'play', id: c.id, suit: x }));
      } : null,
    }));
    root.append(wrap);
  },
};

function suitSheet(onPick) {
  const sheet = el('div', 'sheet');
  const box = el('div', 'sheet-box');
  box.append(el('h3', null, 'Name the next suit'));
  const row = el('div', 'color-row');
  for (const x of SUITS) {
    const b = el('button', `swatch suit-${x}`, `${SUIT_SYM[x]} ${SUIT_NAME[x]}`);
    b.addEventListener('click', () => { sheet.remove(); onPick(x); });
    row.append(b);
  }
  box.append(row, button('Cancel', 'btn ghost small', () => sheet.remove()));
  sheet.append(box);
  document.body.append(sheet);
}

export default game;
