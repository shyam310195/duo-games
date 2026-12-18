// Blackjack against a computer dealer, for play chips. You each start with
// 100 chips and play 8 hands. Bet, then get as close to 21 as you can
// without going over: hit for another card, stand, or double your bet for
// exactly one more card. The dealer draws to 17 (and stands on soft 17).
// Beat the dealer to win your bet; a two-card 21 pays 3 to 2.
// Two of you: whoever has more chips after 8 hands wins.
// Together: you win if you end up with more chips than you started with.
import { makeDeck, shuffle, el, cardEl } from './cards.js';
import { headEl, tagEl, tableEl, button } from './cardtable.js';

const START = 100, HANDS = 8, BETS = [5, 10, 25];

const value = (cards) => {
  let t = 0, aces = 0;
  for (const c of cards) { const v = c.r === 14 ? 11 : Math.min(c.r, 10); t += v; if (c.r === 14) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { total: t, soft: aces > 0 };
};
const isBJ = (cards) => cards.length === 2 && value(cards).total === 21;
export const handValue = (cards) => value(cards).total;

const setups = [
  { id: 'duo', label: 'Us two vs the dealer', detail: 'Same table, same dealer. More chips after 8 hands wins', seats: 3, humans: [0, 1] },
  { id: 'team', label: 'Together vs the dealer', detail: 'One shared stack: finish above 100 chips to win', seats: 2, humans: [0, 0] },
];

const players = (s) => [...new Set(s.humans)];
const dealerSeat = (s) => s.seats - 1;

function deal(s, rng) {
  const shoe = shuffle([...makeDeck(), ...makeDeck()].map((c, i) => ({ ...c, id: c.id + '_' + i })), rng);
  const hands = {};
  for (const p of players(s)) hands[p] = { cards: [shoe.pop(), shoe.pop()], bet: s.bets[p], done: s.bets[p] === 0, doubled: false };
  const dealer = [shoe.pop(), shoe.pop()];
  let n = { ...s, shoe, hands, dealer, phase: 'play', turn: players(s)[0], result: null };
  for (const p of players(s)) if (isBJ(hands[p].cards)) hands[p].done = true;
  if (isBJ(dealer)) return settle({ ...n, phase: 'dealer' });
  return advance(n);
}

// Move the turn to the next player still deciding, else the dealer.
function advance(s) {
  for (const p of players(s)) if (!s.hands[p].done) return { ...s, turn: p };
  if (players(s).every((p) => s.hands[p].bet === 0 || value(s.hands[p].cards).total > 21)) return settle({ ...s, phase: 'dealer' });
  return { ...s, phase: 'dealer', turn: dealerSeat(s) };
}

function settle(s) {
  const d = value(s.dealer).total, dBJ = isBJ(s.dealer);
  const chips = { ...s.chips };
  const result = {};
  for (const p of players(s)) {
    const h = s.hands[p], v = value(h.cards).total, bj = isBJ(h.cards);
    let delta;
    if (h.bet === 0) { result[p] = { delta: 0, text: 'Sat out' }; continue; }
    if (v > 21) delta = -h.bet;
    else if (bj && !dBJ) delta = Math.floor(h.bet * 1.5);
    else if (dBJ && !bj) delta = -h.bet;
    else if (d > 21 || v > d) delta = h.bet;
    else if (v === d) delta = 0;
    else delta = -h.bet;
    chips[p] += delta;
    result[p] = { delta, text: v > 21 ? 'Bust' : bj && !dBJ ? 'Blackjack!' : delta > 0 ? 'Win' : delta === 0 ? 'Push' : 'Lose' };
  }
  const handNo = s.handNo + 1;
  const out = players(s).every((p) => chips[p] < BETS[0]);
  let winner = null;
  if (handNo >= HANDS || out) {
    const ps = players(s);
    if (ps.length === 1) winner = chips[ps[0]] > START ? ps[0] : chips[ps[0]] === START ? 'draw' : dealerSeat(s);
    else winner = chips[ps[0]] === chips[ps[1]] ? 'draw' : chips[ps[0]] > chips[ps[1]] ? ps[0] : ps[1];
  }
  return { ...s, chips, result, handNo, phase: 'handover', winner, turn: players(s)[0] };
}

// Basic strategy (for a computer sitting in for a person, and for tests).
function basic(cards, up, canDouble) {
  const { total, soft } = value(cards);
  const u = up.r === 14 ? 11 : Math.min(up.r, 10);
  if (soft) {
    if (total >= 19) return 'stand';
    if (total === 18) return u >= 9 ? 'hit' : (canDouble && u >= 3 && u <= 6 ? 'double' : 'stand');
    if (canDouble && u >= 4 && u <= 6) return 'double';
    return 'hit';
  }
  if (total >= 17) return 'stand';
  if (total >= 13) return u <= 6 ? 'stand' : 'hit';
  if (total === 12) return u >= 4 && u <= 6 ? 'stand' : 'hit';
  if (total === 11) return canDouble ? 'double' : 'hit';
  if (total === 10) return canDouble && u <= 9 ? 'double' : 'hit';
  if (total === 9) return canDouble && u >= 3 && u <= 6 ? 'double' : 'hit';
  return 'hit';
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.phase === 'handover') return { type: 'next' };
  if (seat === dealerSeat(s) && s.phase === 'dealer') return { type: 'dealer' };
  if (s.phase === 'bet') {
    const can = BETS.filter((b) => b <= s.chips[seat]);
    return { type: 'bet', amount: level === 'easy' ? can[Math.floor(rng() * can.length)] : can[Math.min(1, can.length - 1)] };
  }
  const h = s.hands[seat];
  const canDouble = h.cards.length === 2 && s.chips[seat] >= h.bet * 2;
  const v = value(h.cards).total;
  if (level === 'easy') return { type: v < 15 ? 'hit' : 'stand' };
  if (level === 'normal') return { type: v < 12 || (v < 17 && Math.min(s.dealer[0].r, 11) >= 7) ? 'hit' : 'stand' };
  return { type: basic(h.cards, s.dealer[0], canDouble) };
}

export default {
  id: 'blackjack',
  name: 'Blackjack',
  icon: '🂱',
  blurb: 'Get closer to 21 than the dealer without going over.',
  secret: false,
  setups,
  fixedBot: 'The dealer always follows the house rules: it draws to 17.',
  botDelay: (s) => (s.phase === 'handover' ? 1800 : 700),

  setup(starter, rng, setup = setups[0]) {
    const humans = setup.humans;
    const chips = {};
    for (const p of new Set(humans)) chips[p] = START;
    const ps = [...new Set(humans)];
    return { seats: setup.seats, humans, chips, bets: {}, hands: {}, dealer: [], handNo: 0, phase: 'bet', turn: ps.length > 1 ? ps[starter % 2] : ps[0], first: starter, result: null, winner: null };
  },

  act(s, player, a, rng = Math.random) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (s.phase === 'handover') {
      if (a.type !== 'next') return { error: 'Tap Next hand.' };
      const ps = players(s);
      const bets = {};
      for (const p of ps) if (s.chips[p] < BETS[0]) bets[p] = 0;
      const order = [...ps.slice((s.first + s.handNo) % ps.length), ...ps.slice(0, (s.first + s.handNo) % ps.length)];
      return { state: { ...s, phase: 'bet', bets, hands: {}, dealer: [], result: null, turn: order.find((p) => bets[p] === undefined) } };
    }
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (s.phase === 'bet') {
      if (a.type !== 'bet' || !BETS.includes(a.amount)) return { error: 'Pick a bet.' };
      if (a.amount > s.chips[player]) return { error: 'Not enough chips.' };
      const bets = { ...s.bets, [player]: a.amount };
      const waiting = players(s).filter((p) => bets[p] === undefined && s.chips[p] >= BETS[0]);
      // Anyone out of chips sits the hand out with no bet.
      for (const p of players(s)) if (bets[p] === undefined && s.chips[p] < BETS[0]) bets[p] = 0;
      if (waiting.length) return { state: { ...s, bets, turn: waiting[0] } };
      return { state: deal({ ...s, bets }, rng) };
    }
    if (s.phase === 'dealer') {
      if (player !== dealerSeat(s) || a.type !== 'dealer') return { error: 'The dealer is playing.' };
      const v = value(s.dealer);
      if (v.total < 17) {
        const shoe = s.shoe.slice();
        return { state: { ...s, shoe, dealer: [...s.dealer, shoe.pop()] } };
      }
      return { state: settle(s) };
    }
    if (s.phase === 'play') {
      const h = s.hands[player];
      if (h.bet === 0) return { error: 'You\'re sitting this hand out.' };
      const shoe = s.shoe.slice();
      let nh;
      if (a.type === 'hit') nh = { ...h, cards: [...h.cards, shoe.pop()] };
      else if (a.type === 'stand') nh = { ...h, done: true };
      else if (a.type === 'double') {
        if (h.cards.length !== 2) return { error: 'You can only double on your first two cards.' };
        if (s.chips[player] < h.bet * 2) return { error: 'Not enough chips to double.' };
        nh = { ...h, cards: [...h.cards, shoe.pop()], bet: h.bet * 2, doubled: true, done: true };
      } else return { error: 'Bad move.' };
      if (value(nh.cards).total >= 21) nh.done = true;
      return { state: advance({ ...s, shoe, hands: { ...s.hands, [player]: nh } }) };
    }
    return { error: 'Bad move.' };
  },

  bot,

  view(s) {
    const hide = s.phase === 'play' || s.phase === 'bet';
    return {
      ...s, shoe: undefined,
      dealer: hide && s.dealer.length ? [s.dealer[0], null] : s.dealer,
      dealerTotal: hide ? null : s.dealer.length ? value(s.dealer).total : null,
      anyone: s.phase === 'handover' && s.winner === null,
    };
  },

  status(v, me, names) {
    const ps = [...new Set(v.humans)];
    if (v.winner === 'draw') return 'Level on chips: a draw';
    if (v.winner !== null) {
      if (ps.length === 1) return v.winner === ps[0] ? `You beat the dealer: ${v.chips[ps[0]]} chips 🎉` : `The dealer wins: you ended on ${v.chips[ps[0]]}`;
      return v.winner === me ? `You win with ${v.chips[me]} chips 🎉` : `${names[v.winner]} wins with ${v.chips[v.winner]} chips`;
    }
    if (v.phase === 'handover') {
      const r = v.result?.[me] ?? v.result?.[ps[0]];
      return r ? `${r.text} (${r.delta > 0 ? '+' : ''}${r.delta}) · hand ${v.handNo} of ${HANDS}` : 'Next hand';
    }
    if (v.phase === 'dealer') return 'The dealer is playing…';
    if (v.turn !== me) return `${names[v.turn]}'s turn`;
    return v.phase === 'bet' ? `Place your bet (hand ${v.handNo + 1} of ${HANDS})` : 'Hit, stand or double?';
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const ps = [...new Set(v.humans)];
    const other = ps.find((p) => p !== me);
    const dealer = v.seats - 1;
    const wrap = el('div', 'dx bj');
    wrap.append(other !== undefined
      ? headEl({ value: v.chips[me], label: 'Your chips' }, { value: v.chips[other], label: `${names[other]}'s chips` }, { label: 'HAND', value: `${Math.min(v.handNo + 1, HANDS)}/${HANDS}` })
      : headEl({ value: v.chips[ps[0]], label: 'Your chips' }, { value: START, label: 'To beat' }, { label: 'HAND', value: `${Math.min(v.handNo + 1, HANDS)}/${HANDS}` }));

    const handEl = (cards, from) => {
      const row = el('div', 'bj-cards');
      cards.forEach((c, i) => {
        const e = cardEl(c);
        if (c) { e.dataset.from = from; e.setAttribute('data-enter', ''); } else e.dataset.k = 'bjhole';
        e.style.setProperty('--i', i);
        row.append(e);
      });
      return row;
    };
    const dealerBox = el('div', 'bj-dealer');
    dealerBox.dataset.o = 'deck';
    dealerBox.append(handEl(v.dealer, 'deck'));
    if (v.dealerTotal !== null) dealerBox.append(el('b', `bj-total${v.dealerTotal > 21 ? ' bust' : ''}`, v.dealerTotal > 21 ? 'Bust' : String(v.dealerTotal)));
    const mid = [dealerBox];
    if (other !== undefined && v.hands[other]) {
      const h = v.hands[other];
      const box = el('div', 'bj-other');
      box.append(el('small', null, `${names[other]} · bet ${h.bet}`), handEl(h.cards, 'deck'), el('b', 'bj-total small', String(handValue(h.cards))));
      if (v.result?.[other]) box.append(el('span', `bj-res ${v.result[other].delta > 0 ? 'win' : v.result[other].delta < 0 ? 'lose' : ''}`, v.result[other].text));
      mid.push(box);
    }
    wrap.append(tableEl(tagEl('Dealer', 'them', v.phase === 'dealer'), ...mid));

    const seat = ps.includes(me) ? me : ps[0];
    const h = v.hands[seat];
    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct && v.turn === seat, h ? `bet ${h.bet}${h.doubled ? ' (doubled)' : ''}` : null));
    if (v.result?.[seat]) you.append(el('span', `bj-res ${v.result[seat].delta > 0 ? 'win' : v.result[seat].delta < 0 ? 'lose' : ''}`, `${v.result[seat].text} ${v.result[seat].delta > 0 ? '+' : ''}${v.result[seat].delta}`));
    wrap.append(you);
    if (h) {
      const mine = el('div', 'bj-mine');
      mine.append(handEl(h.cards, 'deck'));
      const t = handValue(h.cards);
      mine.append(el('b', `bj-total${t > 21 ? ' bust' : ''}`, t > 21 ? 'Bust' : String(t)));
      wrap.append(mine);
    }
    const bar = el('div', 'he-actions');
    if (v.phase === 'handover' && v.winner === null) bar.append(button('Next hand', 'spx-go', () => send({ type: 'next' })));
    else if (canAct && v.phase === 'bet' && v.turn === seat) {
      for (const b of BETS) bar.append(button(`Bet ${b}`, 'spx-go', () => send({ type: 'bet', amount: b }), b > v.chips[seat]));
    } else if (canAct && v.phase === 'play' && v.turn === seat && h) {
      bar.append(button('Hit', 'spx-go', () => send({ type: 'hit' })), button('Stand', 'spx-go alt', () => send({ type: 'stand' })));
      if (h.cards.length === 2) bar.append(button('Double', 'spx-go gold', () => send({ type: 'double' }), v.chips[seat] < h.bet * 2));
    }
    wrap.append(bar);
    root.append(wrap);
  },
};
