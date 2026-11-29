// Spades: four seats in two partnerships (seats 0+2 vs 1+3). Spades are trump.
// Each hand players bid how many tricks they'll take; teams score for making
// their combined bid. First team to TARGET wins.
import {
  makeDeck, shuffle, followable, trickWinner, cardName,
  el, seatsEl, trickEl, handEl, scoreTable,
} from './cards.js';

const TARGET = 300;
const team = (s) => s % 2;
const others = (s) => (s + 2) % 4;

function deal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
  s.bids = [null, null, null, null];
  s.tricks = [0, 0, 0, 0];
  s.trick = [];
  s.lastTrick = null;
  s.broken = false;
  s.phase = 'bid';
  s.turn = (s.dealer + 1) % 4;
  s.handNo++;
}

export function legalCards(s, seat) {
  const hand = s.hands[seat];
  if (s.trick.length) return followable(hand, s.trick);
  if (!s.broken) {
    const non = hand.filter((c) => c.s !== 'S');
    if (non.length) return non;
  }
  return hand;
}

function scoreHand(s) {
  const lines = [];
  for (const t of [0, 1]) {
    const seats = [t, t + 2];
    let pts = 0, bags = 0;
    for (const p of seats) if (s.bids[p] === 0) pts += s.tricks[p] === 0 ? 100 : -100;
    const bid = seats.reduce((a, p) => a + (s.bids[p] || 0), 0);
    const took = seats.reduce((a, p) => a + s.tricks[p], 0);
    if (bid > 0) {
      if (took >= bid) { pts += 10 * bid + (took - bid); bags = took - bid; }
      else pts -= 10 * bid;
    } else { pts += took; bags = took; }
    s.bags[t] += bags;
    let penalty = 0;
    if (s.bags[t] >= 10) { penalty = 100; s.bags[t] -= 10; pts -= 100; }
    s.scores[t] += pts;
    lines.push({ team: t, bid, took, pts, penalty });
  }
  s.lastHand = lines;
  const [a, b] = s.scores;
  if ((a >= TARGET || b >= TARGET) && a !== b) {
    const w = a > b ? 0 : 1;
    s.winner = [w, w + 2];
    s.phase = 'over';
  } else {
    s.phase = 'handover';
    s.turn = s.humans[0];
  }
}

const clone = (s) => ({
  ...s,
  hands: s.hands.map((h) => h.slice()),
  bids: s.bids.slice(), tricks: s.tricks.slice(), trick: s.trick.slice(),
  scores: s.scores.slice(), bags: s.bags.slice(),
});

// ----- computer player -----
function botBid(hand) {
  let est = 0;
  const bySuit = (x) => hand.filter((c) => c.s === x);
  for (const x of ['H', 'C', 'D']) {
    const cs = bySuit(x);
    if (cs.some((c) => c.r === 14)) est += 1;
    if (cs.some((c) => c.r === 13) && cs.length >= 2 && cs.length <= 5) est += 0.75;
    if (cs.length <= 1) est += 0.4; // short suit lets us trump
  }
  const sp = bySuit('S');
  for (const c of sp) {
    if (c.r === 14) est += 1;
    else if (c.r === 13) est += 0.85;
    else if (c.r === 12 && sp.length >= 3) est += 0.6;
  }
  if (sp.length > 3) est += (sp.length - 3) * 0.75;
  return Math.max(1, Math.min(13, Math.round(est)));
}

const low = (cards) => cards.reduce((a, c) => (c.r < a.r ? c : a));
const lowPreferNonTrump = (cards) => {
  const non = cards.filter((c) => c.s !== 'S');
  return low(non.length ? non : cards);
};

function botPlay(s, seat) {
  const legal = legalCards(s, seat);
  if (!s.trick.length) {
    const aces = legal.filter((c) => c.r === 14 && c.s !== 'S');
    if (aces.length) return aces[0];
    const kings = legal.filter((c) => c.r === 13 && c.s !== 'S');
    if (kings.length) return kings[0];
    return lowPreferNonTrump(legal);
  }
  const best = trickWinner(s.trick, 'S');
  const partnerWinning = team(best) === team(seat);
  const wins = legal.filter((c) => trickWinner([...s.trick, { seat, card: c }], 'S') === seat);
  const last = s.trick.length === 3;
  if (partnerWinning && (last || s.trick.length === 2)) return lowPreferNonTrump(legal);
  if (wins.length) {
    // Win as cheaply as possible; if not last, play a strong winner.
    const nonTrumpWins = wins.filter((c) => c.s !== 'S');
    const pool = nonTrumpWins.length ? nonTrumpWins : wins;
    return last ? low(pool) : pool.reduce((a, c) => (c.r > a.r ? c : a));
  }
  return lowPreferNonTrump(legal);
}

export default {
  id: 'spades',
  name: 'Spades',
  icon: '♠',
  blurb: 'Bid and take tricks in teams. 4 seats with computer players.',
  players: '2 people + 2 computers',
  secret: true,
  botDelay: (s) => (s.phase === 'bid' ? 700 : !s.trick.length && s.lastTrick ? 1700 : 750),
  setups: [
    { id: 'partners', label: 'Partners', detail: 'You two on one team against 2 computers', seats: 4, humans: [0, 2] },
    { id: 'rivals', label: 'Rivals', detail: 'Each of you teams up with a computer', seats: 4, humans: [0, 1] },
  ],

  setup(starter, rng, setup) {
    const s = {
      seats: 4, humans: setup.humans, dealer: (starter + 3) % 4, handNo: 0,
      scores: [0, 0], bags: [0, 0], lastHand: null, winner: null,
    };
    deal(s, rng);
    return s;
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The game is over.' };
    const s = clone(state);
    if (a.type === 'next') {
      if (s.phase !== 'handover') return { error: 'The hand is not finished.' };
      if (!s.humans.includes(seat)) return { error: 'Waiting for a player.' };
      s.dealer = (s.dealer + 1) % 4;
      deal(s, rng);
      return { state: s };
    }
    if (seat !== s.turn) return { error: 'Not your turn.' };
    if (a.type === 'bid') {
      if (s.phase !== 'bid') return { error: 'Bidding is over.' };
      if (!Number.isInteger(a.n) || a.n < 0 || a.n > 13) return { error: 'Bid 0 to 13.' };
      s.bids[seat] = a.n;
      s.turn = (seat + 1) % 4;
      if (s.bids.every((b) => b !== null)) { s.phase = 'play'; s.turn = (s.dealer + 1) % 4; }
      return { state: s };
    }
    if (a.type === 'play') {
      if (s.phase !== 'play') return { error: 'Not time to play a card.' };
      const card = legalCards(s, seat).find((c) => c.id === a.id);
      if (!card) {
        return { error: s.hands[seat].some((c) => c.id === a.id) ? 'You must follow suit (spades can\'t lead until broken).' : 'You do not have that card.' };
      }
      s.hands[seat] = s.hands[seat].filter((c) => c !== card);
      if (card.s === 'S') s.broken = true;
      s.trick.push({ seat, card });
      if (s.trick.length < 4) { s.turn = (seat + 1) % 4; return { state: s }; }
      const w = trickWinner(s.trick, 'S');
      s.tricks[w]++;
      s.lastTrick = { cards: s.trick.map((t) => ({ ...t, win: t.seat === w })), winner: w };
      s.trick = [];
      s.turn = w;
      if (s.hands[w].length === 0) scoreHand(s);
      return { state: s };
    }
    return { error: 'Unknown move.' };
  },

  bot(s, seat) {
    if (s.phase === 'bid') return { type: 'bid', n: botBid(s.hands[seat]) };
    return { type: 'play', id: botPlay(s, seat).id };
  },

  view(s, p) {
    const myTurn = s.turn === p && s.phase === 'play';
    return {
      seats: 4, phase: s.phase, turn: s.turn, winner: s.winner, humans: s.humans,
      hand: s.hands[p], counts: s.hands.map((h) => h.length),
      bids: s.bids, tricks: s.tricks, trick: s.trick, lastTrick: s.lastTrick,
      scores: s.scores, bags: s.bags, lastHand: s.lastHand, handNo: s.handNo,
      legal: myTurn ? legalCards(s, p).map((c) => c.id) : [],
      broken: s.broken,
      anyone: s.phase === 'handover',
    };
  },

  status(v, me, names) {
    const teamName = (t) => `${names[t]} & ${names[t + 2]}`;
    if (v.winner !== null) return v.winner.includes(me) ? 'Your team wins! 🎉' : `${teamName(v.winner[0])} win`;
    if (v.phase === 'handover') return `Hand ${v.handNo} done. Tap Next hand`;
    const mine = v.turn === me;
    if (v.phase === 'bid') return mine ? 'Your bid: how many tricks will you take?' : `${names[v.turn]} is bidding…`;
    return mine ? 'Your turn: play a card' : `${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const wrap = el('div', 'tt');
    const us = team(me);
    const teamLabel = (t) => (t === us ? 'Your team' : 'Them');
    const scoreLine = el('div', 'tt-teams');
    for (const t of [us, 1 - us]) {
      const b = el('div', `tt-team ${t === us ? 'us' : ''}`);
      b.append(el('b', null, `${teamLabel(t)}: ${v.scores[t]}`),
        el('small', null, `${names[t]} & ${names[t + 2]} · ${v.bags[t]} bag${v.bags[t] === 1 ? '' : 's'}`));
      scoreLine.append(b);
    }
    wrap.append(scoreLine, el('div', 'tt-target', `First to ${TARGET} · Hand ${v.handNo}`));

    const info = (s) => {
      const bid = v.bids[s] === null ? (v.phase === 'bid' ? 'bidding…' : '') : v.bids[s] === 0 ? 'Nil' : `bid ${v.bids[s]}`;
      return (team(s) === us ? '🤝 ' : '') + `${bid}${v.phase === 'bid' ? '' : ` · won ${v.tricks[s]}`}`;
    };

    const table = el('div', 'tt-table');
    table.append(seatsEl(v, ctx, info));
    if (v.trick.length) table.append(trickEl(v.trick, v, ctx));
    else if (v.lastTrick) table.append(trickEl(v.lastTrick.cards, v, ctx, `${names[v.lastTrick.winner]} won the trick`));
    else table.append(trickEl([], v, ctx, v.phase === 'bid' ? 'Bidding' : ''));
    wrap.append(table);

    const mine = el('div', 'tt-me');
    mine.append(el('span', null, v.bids[me] === null ? '' : `Your bid: ${v.bids[me] === 0 ? 'Nil' : v.bids[me]} · won ${v.tricks[me]}`));
    if (!v.broken && v.phase === 'play') mine.append(el('span', 'muted', ' · spades not broken yet'));
    wrap.append(mine);

    if (v.phase === 'handover' || (v.winner !== null && v.lastHand)) {
      const rows = v.lastHand.map((l) => [teamLabel(l.team), l.bid, l.took, (l.pts > 0 ? '+' : '') + l.pts + (l.penalty ? ' (bag penalty)' : ''), v.scores[l.team]]);
      wrap.append(scoreTable(rows, ['', 'Bid', 'Took', 'Points', 'Total']));
      if (v.phase === 'handover') {
        const b = el('button', 'btn primary', 'Next hand');
        b.addEventListener('click', () => send({ type: 'next' }));
        wrap.append(b);
      }
    }

    if (v.phase === 'bid' && canAct) {
      const box = el('div', 'bidbox');
      box.append(el('p', 'muted small', 'Count your likely winners: aces, kings, and high or many spades. Nil (0) scores ±100.'));
      const grid = el('div', 'bidgrid');
      for (let n = 0; n <= 13; n++) {
        const b = el('button', 'btn small', n === 0 ? 'Nil' : String(n));
        b.addEventListener('click', () => send({ type: 'bid', n }));
        grid.append(b);
      }
      box.append(grid);
      wrap.append(box);
    }

    wrap.append(handEl(v.hand, {
      playable: canAct && v.phase === 'play' ? v.legal : [],
      onTap: (c) => send({ type: 'play', id: c.id }),
    }));
    root.append(wrap);
  },
};

export { botBid, botPlay, cardName };
