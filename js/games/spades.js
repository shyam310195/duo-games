// Spades: four seats in two partnerships (seats 0+2 vs 1+3). Spades are trump.
// Each hand players bid how many tricks they'll take; teams score for making
// their combined bid. First team to TARGET wins.
import {
  makeDeck, shuffle, followable, trickWinner, cardName, sortHand, cardEl,
  el, trickEl, scoreTable,
  resetMemory, remember, unseen, isBoss, pickRandom,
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
  resetMemory(s);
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

// ----- hard computer player -----
// Uses only what is on the table: cards played so far, who has run out of
// which suit, the bids, and its own hand.

function hardBid(s, seat) {
  const hand = s.hands[seat];
  const by = (x) => hand.filter((c) => c.s === x).sort((a, b) => b.r - a.r);
  let est = 0;
  const sp = by('S');
  for (const x of ['H', 'C', 'D']) {
    const cs = by(x);
    if (cs[0]?.r === 14) est += cs.length <= 5 ? 1 : 0.7;
    if (cs.some((c) => c.r === 13) && cs.length >= 2 && cs.length <= 4) est += cs[0].r === 14 ? 0.8 : 0.55;
    if (cs.some((c) => c.r === 12) && cs.length >= 3 && cs.length <= 4 && cs[0].r === 14 && cs[1].r === 13) est += 0.4;
    // short suits let spades win tricks, if we have spades to spare
    const spare = Math.max(0, sp.length - 2);
    if (cs.length === 0) est += Math.min(spare, 2) * 0.8;
    else if (cs.length === 1) est += Math.min(spare, 1) * 0.6;
  }
  for (const c of sp) {
    if (c.r === 14) est += 1;
    else if (c.r === 13) est += sp.length >= 2 ? 0.9 : 0.5;
    else if (c.r === 12) est += sp.length >= 3 ? 0.7 : 0.25;
    else if (c.r === 11) est += sp.length >= 4 ? 0.5 : 0;
  }
  if (sp.length >= 5) est += (sp.length - 4) * 0.8;
  // +0.75: tuned by simulation; this hand estimate runs slightly low.
  let bid = Math.round(est + 0.75);
  // Leave room for what the others have already bid.
  const others = s.bids.reduce((a, b, i) => a + (i === seat || b === null ? 0 : b), 0);
  if (others + bid > 13) bid = Math.max(1, 13 - others);
  return Math.max(1, Math.min(13, bid));
}

function hardPlay(s, seat) {
  const legal = legalCards(s, seat);
  if (legal.length === 1) return legal[0];
  const hidden = unseen(s, seat);
  const me = team(seat);
  const partner = others(seat);
  const teamBid = (s.bids[seat] || 0) + (s.bids[partner] || 0);
  const teamTook = s.tricks[seat] + s.tricks[partner];
  const theirBid = (s.bids[(seat + 1) % 4] || 0) + (s.bids[(seat + 3) % 4] || 0);
  const theirTook = s.tricks[(seat + 1) % 4] + s.tricks[(seat + 3) % 4];
  // Once our bid is safe, stop collecting bags, unless we can still set them.
  // (They are set if we take more than 13 minus their bid.)
  const canSet = theirTook < theirBid && teamTook <= 13 - theirBid;
  const wantTricks = teamTook < teamBid || canSet;
  const asc = (cs) => cs.slice().sort((a, b) => a.r - b.r);
  const lowest = (cs) => {
    const non = cs.filter((c) => c.s !== 'S');
    return asc(non.length ? non : cs)[0];
  };
  const shortSuitLow = (cs) => {
    // Discard from our shortest side suit to make a void for later.
    const non = cs.filter((c) => c.s !== 'S');
    if (!non.length) return asc(cs)[0];
    const count = (x) => s.hands[seat].filter((c) => c.s === x).length;
    return non.slice().sort((a, b) => count(a.s) - count(b.s) || a.r - b.r)[0];
  };
  const oppVoid = (x) => [(seat + 1) % 4, (seat + 3) % 4].some((o) => s.voids[o].includes(x) && !s.voids[o].includes('S'));

  if (!s.trick.length) {
    if (wantTricks) {
      const boss = legal.filter((c) => isBoss(c, hidden) && (c.s === 'S' || !oppVoid(c.s)));
      if (boss.length) return boss.sort((a, b) => (a.s === 'S') - (b.s === 'S') || b.r - a.r)[0];
      // Lead a suit our partner can trump.
      const forPartner = legal.filter((c) => c.s !== 'S' && s.voids[partner].includes(c.s) && !s.voids[partner].includes('S') && !oppVoid(c.s));
      if (forPartner.length) return asc(forPartner)[0];
    }
    const safe = legal.filter((c) => c.s !== 'S' && !oppVoid(c.s));
    return lowest(safe.length ? safe : legal);
  }

  const best = trickWinner(s.trick, 'S');
  const bestCard = s.trick.find((t) => t.seat === best).card;
  const last = s.trick.length === 3;
  const wins = legal.filter((c) => trickWinner([...s.trick, { seat, card: c }], 'S') === seat);
  const partnerWinning = best === partner;
  // Will partner's card hold? Yes if last to play, or nothing unseen can beat it.
  const partnerSafe = partnerWinning && (last || (
    bestCard.s === 'S' ? isBoss(bestCard, hidden) : isBoss(bestCard, hidden) && !(s.voids[(seat + 1) % 4].includes(bestCard.s) && !s.voids[(seat + 1) % 4].includes('S'))));

  if (!wantTricks) {
    // Duck: play the highest card that still loses, else the cheapest.
    const losers = legal.filter((c) => !wins.includes(c));
    if (losers.length) return losers.slice().sort((a, b) => (a.s === 'S') - (b.s === 'S') || b.r - a.r)[0];
    return lowest(legal);
  }
  if (partnerSafe) return legal[0].s === s.trick[0].card.s ? asc(legal)[0] : shortSuitLow(legal);
  if (!wins.length) return legal[0].s === s.trick[0].card.s ? asc(legal)[0] : shortSuitLow(legal);
  // Second seat: only win with a sure thing; otherwise play low.
  if (s.trick.length === 1) {
    const sure = wins.filter((c) => isBoss(c, hidden) && c.s === s.trick[0].card.s);
    if (sure.length) return asc(sure)[0];
    if (partnerWinning) return lowest(legal);
    const cheap = wins.filter((c) => c.s === 'S');
    if (cheap.length && legal[0].s !== s.trick[0].card.s) return asc(cheap)[0];
    return asc(legal)[0];
  }
  if (partnerWinning && !last) {
    // Third seat: only overtake partner if their card is likely to lose.
    const strong = wins.filter((c) => isBoss(c, hidden));
    return strong.length ? asc(strong)[0] : asc(legal)[0];
  }
  // Win as cheaply as possible; in third seat prefer a card that can't be beaten.
  const sure = wins.filter((c) => isBoss(c, hidden));
  const pool = last ? wins : (sure.length ? sure : wins);
  return pool.slice().sort((a, b) => (a.s === 'S') - (b.s === 'S') || a.r - b.r)[0];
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
      remember(s, seat, card);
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

  bot(s, seat, rng = Math.random, level = 'normal') {
    if (level === 'easy') {
      if (s.phase === 'bid') return { type: 'bid', n: Math.max(1, botBid(s.hands[seat]) + Math.floor(rng() * 3) - 1) };
      const legal = legalCards(s, seat);
      return { type: 'play', id: (rng() < 0.6 ? pickRandom(legal, rng) : botPlay(s, seat)).id };
    }
    if (level === 'hard') {
      if (s.phase === 'bid') return { type: 'bid', n: hardBid(s, seat) };
      return { type: 'play', id: hardPlay(s, seat).id };
    }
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
    const us = team(me);
    const partner = others(me);
    const left = (me + 1) % 4, right = (me + 3) % 4;
    const bidText = (b) => (b === null ? '–' : b === 0 ? 'Nil' : String(b));
    const teamBid = (t) => {
      const a = v.bids[t], b = v.bids[t + 2];
      return a === null && b === null ? '–' : String((a || 0) + (b || 0));
    };
    const teamWon = (t) => v.tricks[t] + v.tricks[t + 2];
    const wrap = el('div', 'spx');

    // Score header: our score, the goal, their score.
    const head = el('div', 'spx-head');
    const score = (t, cls, label) => {
      const b = el('div', `spx-score ${cls}`);
      b.append(el('b', null, String(v.scores[t])), el('small', null, `${label} · ${v.bags[t]} bag${v.bags[t] === 1 ? '' : 's'}`));
      return b;
    };
    const goal = el('div', 'spx-goal');
    goal.append(el('small', null, 'GOAL'), el('b', null, String(TARGET)));
    head.append(score(us, 'us', 'Us'), goal, score(1 - us, 'them', 'Them'));
    wrap.append(head);

    // Bid badges.
    const badges = el('div', 'spx-badges');
    const badge = (cls, title, value, sub) => {
      const b = el('div', `spx-badge ${cls}`);
      b.append(el('span', 'spx-badge-t', title), el('b', null, value));
      if (sub) b.append(el('small', null, sub));
      return b;
    };
    const playing = v.phase !== 'bid';
    badges.append(
      badge('us', 'Our bid', teamBid(us), playing ? `won ${teamWon(us)}` : ''),
      badge('them', 'Their bid', teamBid(1 - us), playing ? `won ${teamWon(1 - us)}` : ''),
    );

    // The table: partner on top, opponents on the sides, you at the bottom.
    const table = el('div', 'spx-table');
    table.append(badges);
    const tag = (seat, where) => {
      const t = el('div', `spx-seat ${where} ${team(seat) === us ? 'us' : 'them'} ${v.turn === seat && v.winner === null ? 'active' : ''}`);
      t.dataset.o = `seat-${seat}`;
      const bid = el('div', 'spx-seat-bid');
      bid.append(el('small', null, where === 'top' ? 'Partner bid' : 'Bid'), el('b', null, v.bids[seat] === null && v.phase === 'bid' ? '…' : bidText(v.bids[seat])));
      if (playing) bid.append(el('small', 'won', `won ${v.tricks[seat]}`));
      t.append(bid, el('div', 'spx-name', names[seat]));
      return t;
    };
    table.append(tag(partner, 'top'), tag(left, 'left'), tag(right, 'right'));

    const center = el('div', 'spx-center');
    if (v.phase === 'bid' && canAct) {
      center.append(bidPanel(v, send));
    } else if (v.phase === 'handover' || (v.winner !== null && v.lastHand)) {
      const panel = el('div', 'spx-panel');
      panel.append(el('h4', null, v.winner !== null ? 'Final hand' : `Hand ${v.handNo} done`));
      const rows = v.lastHand.map((l) => [l.team === us ? 'Us' : 'Them', l.bid, l.took, (l.pts > 0 ? '+' : '') + l.pts + (l.penalty ? ' ⚠︎' : ''), v.scores[l.team]]);
      panel.append(scoreTable(rows, ['', 'Bid', 'Took', 'Pts', 'Total']));
      if (v.lastHand.some((l) => l.penalty)) panel.append(el('small', 'spx-note', '⚠︎ 10 bags: −100'));
      if (v.phase === 'handover') {
        const b = el('button', 'spx-go', 'Next hand');
        b.addEventListener('click', () => send({ type: 'next' }));
        panel.append(b);
      }
      center.append(panel);
    } else if (v.trick.length) {
      center.append(trickEl(v.trick, v, ctx));
    } else if (v.lastTrick) {
      center.append(trickEl(v.lastTrick.cards, v, ctx, `${names[v.lastTrick.winner]} won the trick`, v.lastTrick.winner));
    } else {
      const wait = el('div', 'spx-wait');
      wait.append(el('b', null, `Hand ${v.handNo}`), el('span', null, v.phase === 'bid' ? `${names[v.turn]} is bidding…` : ''));
      center.append(wait);
    }
    table.append(center);
    wrap.append(table);

    // You.
    const you = el('div', `spx-you ${v.turn === me && v.winner === null ? 'active' : ''}`);
    you.append(el('span', 'spx-name', 'You'));
    if (v.bids[me] !== null) you.append(el('span', 'spx-you-bid', `bid ${bidText(v.bids[me])} · won ${v.tricks[me]}`));
    if (!v.broken && v.phase === 'play') you.append(el('span', 'spx-you-bid dim', '♠ not broken'));
    wrap.append(you);

    // Your hand: big cards overlapping across the full width.
    const hand = el('div', 'spx-hand');
    const sorted = sortHand(v.hand);
    hand.style.setProperty('--n', Math.max(sorted.length, 1));
    const playable = canAct && v.phase === 'play' ? v.legal : [];
    for (const c of sorted) {
      const b = cardEl(c, 'button');
      b.classList.add('big');
      b.dataset.from = 'deck';
      b.setAttribute('data-enter', '');
      const ok = playable.includes(c.id);
      b.disabled = !ok;
      if (ok) b.classList.add('ok');
      else if (playable.length) b.classList.add('dim');
      b.addEventListener('click', () => send({ type: 'play', id: c.id }));
      hand.append(b);
    }
    wrap.append(hand);
    root.append(wrap);
  },
};

// The bid picker: choose a number, then confirm.
let bidPick = { key: '', n: null };
function bidPanel(v, send) {
  const key = `${v.handNo}:${v.hand.map((c) => c.id).join()}`;
  if (bidPick.key !== key) bidPick = { key, n: null };
  const panel = el('div', 'spx-panel bid');
  panel.append(el('h4', null, `Hand ${v.handNo}`), el('div', 'spx-rule'), el('p', 'spx-ask', 'Select your bid'), el('small', 'spx-note', 'Count aces, kings and spades · nil = no tricks (±100)'));
  const grid = el('div', 'spx-bidgrid');
  const go = el('button', 'spx-go', 'Place bid');
  const draw = () => {
    grid.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === bidPick.n));
    go.disabled = bidPick.n === null;
    go.textContent = bidPick.n === null ? 'Place bid' : `Place bid: ${bidPick.n === 0 ? 'Nil' : bidPick.n}`;
  };
  for (let n = 0; n <= 13; n++) {
    const b = el('button', 'spx-bid', n === 0 ? 'nil' : String(n));
    b.dataset.n = n;
    b.addEventListener('click', () => { bidPick.n = n; draw(); });
    grid.append(b);
  }
  go.addEventListener('click', () => { if (bidPick.n !== null) send({ type: 'bid', n: bidPick.n }); });
  panel.append(grid, go);
  draw();
  return panel;
}

export { botBid, botPlay, hardBid, hardPlay, cardName };
