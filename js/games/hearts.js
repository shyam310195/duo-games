// Hearts: four players, every player for themselves. Avoid taking hearts
// (1 point each) and the Queen of spades (13). Take them all to "shoot the
// moon" and everyone else gets 26. When someone reaches TARGET, lowest wins.
import {
  makeDeck, shuffle, followable, trickWinner,
  el, trickEl, lastTrickThen, scoreTable,
  resetMemory, remember, unseen, isBoss, pickRandom,
} from './cards.js';
import { headerEl, tableEl, badgeEl, seatTags, youEl, bigHandEl, sortBy, suitOrder, panelEl, goButton } from './table.js';

const TARGET = 50;
const PASS_DIR = [1, 3, 2, 0]; // left, right, across, keep
const PASS_TEXT = ['to the left', 'to the right', 'across', ''];
const points = (c) => (c.s === 'H' ? 1 : c.id === 'S12' ? 13 : 0);

function deal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
  s.taken = [0, 0, 0, 0];
  s.trick = [];
  s.lastTrick = null;
  s.broken = false;
  resetMemory(s);
  s.first = true;
  s.passes = [null, null, null, null];
  s.received = null;
  s.passDir = PASS_DIR[s.passIdx++ % 4];
  s.handNo++;
  if (s.passDir) { s.phase = 'pass'; s.turn = 0; }
  else startPlay(s);
}

function startPlay(s) {
  s.phase = 'play';
  s.turn = s.hands.findIndex((h) => h.some((c) => c.id === 'C2'));
}

export function legalCards(s, seat) {
  const hand = s.hands[seat];
  if (s.first && !s.trick.length) return hand.filter((c) => c.id === 'C2');
  let ok = followable(hand, s.trick);
  if (!s.trick.length && !s.broken) {
    const non = ok.filter((c) => c.s !== 'H');
    if (non.length) ok = non;
  }
  if (s.first) {
    const clean = ok.filter((c) => !points(c));
    if (clean.length) ok = clean;
  }
  return ok;
}

function endHand(s) {
  const moon = s.taken.findIndex((t) => t === 26);
  const add = moon >= 0 ? s.taken.map((_, i) => (i === moon ? 0 : 26)) : s.taken.slice();
  s.lastHand = { taken: s.taken.slice(), add, moon };
  s.scores = s.scores.map((x, i) => x + add[i]);
  if (Math.max(...s.scores) >= TARGET) {
    const lo = Math.min(...s.scores);
    s.winner = [0, 1, 2, 3].filter((i) => s.scores[i] === lo);
    s.phase = 'over';
  } else {
    s.phase = 'handover';
    s.turn = s.humans[0];
  }
}

const clone = (s) => ({
  ...s,
  hands: s.hands.map((h) => h.slice()), taken: s.taken.slice(), trick: s.trick.slice(),
  scores: s.scores.slice(), passes: s.passes.slice(),
});

// ----- computer player -----
const danger = (c) => (c.id === 'S12' ? 100 : c.s === 'S' && c.r > 12 ? 90 : c.s === 'H' ? 40 + c.r : c.r);
const high = (cs) => cs.reduce((a, c) => (c.r > a.r ? c : a));
const low = (cs) => cs.reduce((a, c) => (c.r < a.r ? c : a));

export function botPass(hand) {
  return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3).map((c) => c.id);
}

export function botPlay(s, seat) {
  const legal = legalCards(s, seat);
  if (legal.length === 1) return legal[0];
  if (!s.trick.length) {
    const non = legal.filter((c) => c.s !== 'H' && !(c.s === 'S' && c.r >= 12));
    return low(non.length ? non : legal);
  }
  const led = s.trick[0].card.s;
  if (legal[0].s === led) {
    const top = high(s.trick.filter((t) => t.card.s === led).map((t) => t.card));
    const under = legal.filter((c) => c.r < top.r);
    if (under.length) return high(under);
    const pts = s.trick.reduce((a, t) => a + points(t.card), 0);
    if (s.trick.length === 3 && !pts && !legal.some((c) => c.id === 'S12')) return high(legal);
    return low(legal);
  }
  return legal.slice().sort((a, b) => danger(b) - danger(a))[0];
}

function shuffleIds(hand, rng) {
  return shuffle(hand.slice(), rng).slice(0, 3).map((c) => c.id);
}

// ----- hard computer player -----
// Uses only cards already played, who is out of which suit, and its own hand.

export function hardPass(hand) {
  const pick = [];
  const has = (id) => hand.some((c) => c.id === id);
  const spades = hand.filter((c) => c.s === 'S');
  const lowSpades = spades.filter((c) => c.r < 12).length;
  // The queen and her escorts are only safe with plenty of low spades.
  if (lowSpades < 4) for (const id of ['S12', 'S14', 'S13']) if (has(id)) pick.push(id);
  // Try to empty a short minor suit, so we can dump points later.
  for (const x of ['D', 'C']) {
    const cs = hand.filter((c) => c.s === x && c.id !== 'C2');
    if (cs.length && cs.length <= 3 - pick.length) pick.push(...cs.map((c) => c.id));
  }
  const rest = hand.filter((c) => !pick.includes(c.id))
    .sort((a, b) => danger(b) - danger(a));
  for (const c of rest) if (pick.length < 3) pick.push(c.id);
  return pick.slice(0, 3);
}

export function hardPlay(s, seat) {
  const legal = legalCards(s, seat);
  if (legal.length === 1) return legal[0];
  const hidden = unseen(s, seat);
  const queenOut = !hidden.some((c) => c.id === 'S12') && !s.hands[seat].some((c) => c.id === 'S12');
  const iHaveQueen = s.hands[seat].some((c) => c.id === 'S12');
  const count = (x) => s.hands[seat].filter((c) => c.s === x).length;
  const asc = (cs) => cs.slice().sort((a, b) => a.r - b.r);
  const desc = (cs) => cs.slice().sort((a, b) => b.r - a.r);

  if (!s.trick.length) {
    // Lead spades below the queen to flush her out, if we don't hold her or her escorts.
    if (!queenOut && !iHaveQueen) {
      const lowS = legal.filter((c) => c.s === 'S' && c.r < 12);
      const highS = s.hands[seat].some((c) => c.s === 'S' && c.r > 12);
      if (lowS.length && !highS) return desc(lowS)[0];
    }
    // Otherwise lead a card that is likely to lose: the lowest card in a suit
    // others still hold, from our shortest suit.
    const scored = legal.filter((c) => !(c.s === 'S' && c.r >= 12 && !queenOut))
      .map((c) => {
        const lower = hidden.filter((h) => h.s === c.s && h.r < c.r).length;
        const others = hidden.filter((h) => h.s === c.s).length;
        return { c, risk: others ? lower / others : 1, len: count(c.s) };
      })
      .sort((a, b) => a.risk - b.risk || a.len - b.len || a.c.r - b.c.r);
    return (scored[0] || { c: asc(legal)[0] }).c;
  }

  const led = s.trick[0].card.s;
  const pts = s.trick.reduce((a, t) => a + points(t.card), 0);
  const last = s.trick.length === 3;
  if (legal[0].s === led) {
    const top = Math.max(...s.trick.filter((t) => t.card.s === led).map((t) => t.card.r));
    const under = legal.filter((c) => c.r < top);
    if (under.length) return desc(under)[0];
    // We must win this trick. Win it with our highest card if it's safe.
    const notQueen = legal.filter((c) => c.id !== 'S12');
    if (last) return desc(notQueen.length ? notQueen : legal)[0];
    // Still others to play: if nobody behind us can still have points to dump, go high.
    const behind = [1, 2, 3].slice(0, 3 - s.trick.length).map((k) => (seat + k) % 4);
    const safe = !pts && behind.every((b) => !s.voids[b].includes(led));
    if (safe && led !== 'S') return desc(notQueen.length ? notQueen : legal)[0];
    return asc(notQueen.length ? notQueen : legal)[0];
  }
  // Can't follow: dump the worst card we have.
  const q = legal.find((c) => c.id === 'S12');
  if (q) return q;
  if (!queenOut) {
    const big = legal.filter((c) => c.s === 'S' && c.r > 12);
    if (big.length) return desc(big)[0];
  }
  const hearts = legal.filter((c) => c.s === 'H');
  if (hearts.length) return desc(hearts)[0];
  // Highest card from our shortest suit, to empty it.
  return legal.slice().sort((a, b) => count(a.s) - count(b.s) || b.r - a.r)[0];
}

export default {
  id: 'hearts',
  name: 'Hearts',
  icon: '♥',
  blurb: 'Dodge hearts and the Queen of spades. You two + 2 computers.',
  secret: true,
  botDelay: (s) => (s.phase === 'pass' ? 250 : !s.trick.length && s.lastTrick ? 1500 : 750),
  setups: [
    { id: 'four', label: 'You two + 2 computers', detail: 'Everyone plays for themselves', seats: 4, humans: [0, 2] },
  ],

  setup(starter, rng, setup) {
    const s = { seats: 4, humans: setup.humans, handNo: 0, passIdx: starter, scores: [0, 0, 0, 0], lastHand: null, winner: null };
    deal(s, rng);
    return s;
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The game is over.' };
    const s = clone(state);
    if (a.type === 'next') {
      if (s.phase !== 'handover') return { error: 'The hand is not finished.' };
      if (!s.humans.includes(seat)) return { error: 'Waiting for a player.' };
      deal(s, rng);
      return { state: s };
    }
    if (seat !== s.turn) return { error: 'Not your turn.' };

    if (a.type === 'pass') {
      if (s.phase !== 'pass') return { error: 'Not time to pass.' };
      const ids = Array.isArray(a.ids) ? [...new Set(a.ids)] : [];
      if (ids.length !== 3 || !ids.every((id) => s.hands[seat].some((c) => c.id === id))) return { error: 'Pick exactly 3 of your cards.' };
      s.passes[seat] = ids;
      if (seat < 3) { s.turn = seat + 1; return { state: s }; }
      const moving = s.passes.map((ids2, p) => s.hands[p].filter((c) => ids2.includes(c.id)));
      s.hands = s.hands.map((h, p) => h.filter((c) => !s.passes[p].includes(c.id)));
      moving.forEach((cards, p) => { s.hands[(p + s.passDir) % 4].push(...cards); });
      s.received = moving.map((_, p) => moving[(p - s.passDir + 4) % 4].map((c) => c.id));
      startPlay(s);
      return { state: s };
    }

    if (a.type === 'play') {
      if (s.phase !== 'play') return { error: 'Not time to play a card.' };
      const card = legalCards(s, seat).find((c) => c.id === a.id);
      if (!card) return { error: s.hands[seat].some((c) => c.id === a.id) ? 'You can\'t play that card now.' : 'You do not have that card.' };
      s.hands[seat] = s.hands[seat].filter((c) => c !== card);
      remember(s, seat, card);
      if (card.s === 'H') s.broken = true;
      s.trick.push({ seat, card });
      if (s.trick.length < 4) { s.turn = (seat + 1) % 4; return { state: s }; }
      const w = trickWinner(s.trick, null);
      s.taken[w] += s.trick.reduce((t, x) => t + points(x.card), 0);
      s.lastTrick = { cards: s.trick.map((t) => ({ ...t, win: t.seat === w })), winner: w };
      s.trick = [];
      s.first = false;
      s.turn = w;
      if (s.hands[w].length === 0) endHand(s);
      return { state: s };
    }
    return { error: 'Unknown move.' };
  },

  bot(s, seat, rng = Math.random, level = 'normal') {
    if (level === 'easy') {
      if (s.phase === 'pass') return { type: 'pass', ids: rng() < 0.5 ? botPass(s.hands[seat]) : shuffleIds(s.hands[seat], rng) };
      return { type: 'play', id: (rng() < 0.6 ? pickRandom(legalCards(s, seat), rng) : botPlay(s, seat)).id };
    }
    if (level === 'hard') {
      if (s.phase === 'pass') return { type: 'pass', ids: hardPass(s.hands[seat]) };
      return { type: 'play', id: hardPlay(s, seat).id };
    }
    if (s.phase === 'pass') return { type: 'pass', ids: botPass(s.hands[seat]) };
    return { type: 'play', id: botPlay(s, seat).id };
  },

  view(s, p) {
    const myTurn = s.turn === p && s.phase === 'play';
    return {
      seats: 4, phase: s.phase, turn: s.turn, winner: s.winner, humans: s.humans,
      hand: s.hands[p], counts: s.hands.map((h) => h.length),
      taken: s.taken, scores: s.scores, trick: s.trick, lastTrick: s.lastTrick,
      lastHand: s.lastHand, handNo: s.handNo, passDir: s.passDir,
      received: s.phase === 'play' && s.received && s.hands[p].length === 13 ? s.received[p] : null,
      legal: myTurn ? legalCards(s, p).map((c) => c.id) : [],
      anyone: s.phase === 'handover',
    };
  },

  status(v, me, names) {
    if (v.winner !== null) return v.winner.includes(me) ? 'You win with the lowest score! 🎉' : `${v.winner.map((s) => names[s]).join(' & ')} wins`;
    if (v.phase === 'handover') return `Hand ${v.handNo} done. Tap Next hand`;
    const mine = v.turn === me;
    if (v.phase === 'pass') return mine ? `Pick 3 cards to pass ${PASS_TEXT[PASS_DIR.indexOf(v.passDir)]}` : `${names[v.turn]} is choosing cards to pass…`;
    return mine ? 'Your turn: play a card' : `${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const wrap = el('div', 'spx own-score');
    const rivals = [0, 1, 2, 3].filter((s) => s !== me);
    const best = rivals.reduce((a, s) => (v.scores[s] < v.scores[a] ? s : a));

    // Header: your score, where the game ends, the best rival (lowest score wins).
    wrap.append(headerEl({
      left: { value: v.scores[me], label: `You · +${v.taken[me]} this hand`, cls: 'us' },
      center: { label: 'ENDS AT', value: TARGET },
      right: { value: v.scores[best], label: `Best: ${names[best]}`, cls: 'them' },
    }));

    const passing = v.phase === 'pass';
    const dir = PASS_TEXT[PASS_DIR.indexOf(v.passDir)];
    const table = tableEl([
      badgeEl('us', 'This hand', v.taken[me], 'your points'),
      badgeEl('them', passing ? 'Pass' : 'Hearts', passing ? '3 →' : v.broken ? '♥ open' : '♥ shut', passing ? dir : `hand ${v.handNo}`),
    ]);
    table.append(...seatTags(v, ctx, (s) => ({ title: 'Score', value: v.scores[s], sub: `+${v.taken[s]} hand`, cls: 'them' })));

    const tookText = () => `${v.lastTrick.winner === me ? 'You' : names[v.lastTrick.winner]} took the trick`;
    const center = el('div', 'spx-center');
    center.dataset.o = 'deck'; // new hands are dealt from the middle
    if (v.phase === 'handover' || (v.winner !== null && v.lastHand)) {
      const rows = [0, 1, 2, 3].map((s) => [s === me ? 'You' : names[s], v.lastHand.taken[s], '+' + v.lastHand.add[s], v.scores[s]]);
      const panel = panelEl(v.winner !== null ? 'Final hand' : `Hand ${v.handNo} done`,
        v.lastHand.moon >= 0 ? el('p', 'spx-ask', `🌙 ${v.lastHand.moon === me ? 'You' : names[v.lastHand.moon]} shot the moon!`) : null,
        scoreTable(rows, ['', 'Took', 'Added', 'Total']),
        v.phase === 'handover' ? goButton('Next hand', () => send({ type: 'next' })) : null);
      if (v.lastTrick) lastTrickThen(center, panel, v.lastTrick, v, ctx, tookText());
      else center.append(panel);
    } else if (passing && canAct) {
      const sel = passSel(v.hand);
      center.append(panelEl(`Hand ${v.handNo}`, el('div', 'spx-rule'),
        el('p', 'spx-ask', `Pick 3 cards to pass ${dir}`),
        el('small', 'spx-note', 'Good to pass: Q♠, A♠, K♠ and high hearts'),
        goButton(`Pass ${sel.size}/3`, () => { const ids = [...sel]; sel.clear(); send({ type: 'pass', ids }); }, sel.size !== 3)));
    } else if (v.trick.length) {
      center.append(trickEl(v.trick, v, ctx));
    } else if (v.lastTrick) {
      center.append(trickEl(v.lastTrick.cards, v, ctx, tookText(), v.lastTrick.winner));
    } else {
      const wait = el('div', 'spx-wait');
      wait.append(el('b', null, `Hand ${v.handNo}`), el('span', null, passing ? `${names[v.turn]} is choosing cards…` : ''));
      center.append(wait);
    }
    table.append(center);
    wrap.append(table);

    wrap.append(youEl(v, ctx,
      `${v.counts[me]} cards`,
      v.received ? { text: 'passed-in cards are outlined', dim: true } : null));

    const cards = sortBy(v.hand, suitOrder('H'));
    if (passing && canAct) {
      const sel = passSel(v.hand);
      wrap.append(bigHandEl(cards, {
        playable: null,
        selected: sel,
        onTap: (c) => {
          if (sel.has(c.id)) sel.delete(c.id); else if (sel.size < 3) sel.add(c.id);
          root.replaceChildren(); this.render(root, v, ctx);
        },
      }));
    } else {
      const hand = bigHandEl(cards, {
        playable: canAct && v.phase === 'play' ? v.legal : [],
        onTap: (c) => send({ type: 'play', id: c.id }),
      });
      if (v.received) hand.querySelectorAll('.pc').forEach((b) => { if (v.received.includes(b.dataset.id)) b.classList.add('got'); });
      wrap.append(hand);
    }
    root.append(wrap);
  },
};

// Cards picked for passing survive re-draws while the hand is unchanged.
let selKey = '', selSet = new Set();
function passSel(hand) {
  const key = hand.map((c) => c.id).sort().join();
  if (key !== selKey) { selKey = key; selSet = new Set(); }
  return selSet;
}
