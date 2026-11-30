// Gin Rummy: 10 cards each. On your turn take the top discard or a card from
// the deck, then discard one. Melds are sets (3–4 of a rank) and runs (3+ in a
// row in one suit, ace low). Cards not in melds are deadwood (ace 1, faces 10).
// Knock when your deadwood is 10 or less; "gin" is zero deadwood (+25). The
// other player then adds cards to your melds. If they end up with as little
// deadwood as you, they undercut you (+25 to them). First to 100 wins.
import { makeDeck, shuffle, el, cardEl, scoreTable, rankText, SUIT_SYM } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl, pilesEl, selector, button } from './cardtable.js';
import { recall, keep, blend } from '../ai/memory.js';
import { VERSUS } from '../ai/setups.js';

const TARGET = 100;
const GIN = 25, UNDERCUT = 25;
const MEM = 'gin';
const val = (c) => (c.r === 14 ? 1 : c.r);
const pts = (c) => Math.min(10, val(c));

// ----- melds -----
function allMelds(hand) {
  const out = [];
  const byRank = {};
  hand.forEach((c, i) => (byRank[c.r] ||= []).push(i));
  for (const is of Object.values(byRank)) {
    if (is.length >= 3) {
      if (is.length === 4) out.push(is.slice());
      for (let a = 0; a < is.length; a++) for (let b = a + 1; b < is.length; b++) for (let c = b + 1; c < is.length; c++) out.push([is[a], is[b], is[c]]);
    }
  }
  for (const s of 'SHCD') {
    const is = hand.map((c, i) => [c, i]).filter(([c]) => c.s === s).sort((x, y) => val(x[0]) - val(y[0]));
    for (let a = 0; a < is.length; a++) {
      let run = [is[a][1]];
      for (let b = a + 1; b < is.length && val(is[b][0]) === val(is[b - 1][0]) + 1; b++) {
        run = [...run, is[b][1]];
        if (run.length >= 3) out.push(run.slice());
      }
    }
  }
  return out.map((m) => m.reduce((mask, i) => mask | (1 << i), 0));
}

// Best arrangement: { melds: [[cards]], dead: [cards], deadwood }
export function arrange(hand) {
  const melds = allMelds(hand);
  const full = (1 << hand.length) - 1;
  const cost = (mask) => hand.reduce((a, c, i) => a + (mask & (1 << i) ? pts(c) : 0), 0);
  let best = { used: [], dead: cost(full) };
  const go = (start, free, used) => {
    const d = cost(free);
    if (d < best.dead) best = { used: used.slice(), dead: d };
    for (let k = start; k < melds.length; k++) {
      if ((melds[k] & free) === melds[k]) { used.push(melds[k]); go(k + 1, free & ~melds[k], used); used.pop(); }
    }
  };
  go(0, full, []);
  const inMeld = best.used.reduce((a, m) => a | m, 0);
  return {
    melds: best.used.map((m) => hand.filter((_, i) => m & (1 << i))),
    dead: hand.filter((_, i) => !(inMeld & (1 << i))),
    deadwood: best.dead,
  };
}
export const deadwood = (hand) => arrange(hand).deadwood;

const fitsMeld = (meld, c) => {
  const all = [...meld, c];
  if (all.every((x) => x.r === all[0].r)) return all.length <= 4;
  if (!all.every((x) => x.s === all[0].s)) return false;
  const vs = all.map(val).sort((a, b) => a - b);
  return vs.every((x, i) => !i || x === vs[i - 1] + 1);
};

// The defender lays off deadwood onto the knocker's melds, as much as possible.
function layOff(melds, dead) {
  const ms = melds.map((m) => m.slice());
  let rest = dead.slice();
  let moved = true;
  while (moved) {
    moved = false;
    for (const c of rest.slice().sort((a, b) => pts(b) - pts(a))) {
      const m = ms.find((x) => fitsMeld(x, c));
      if (m) { m.push(c); rest = rest.filter((x) => x !== c); moved = true; }
    }
  }
  return { melds: ms, dead: rest, laid: dead.filter((c) => !rest.includes(c)) };
}

function deal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.hands = [deck.splice(0, 10), deck.splice(0, 10)];
  s.discard = [deck.pop()];
  s.stock = deck;
  s.phase = 'draw';
  s.turn = s.dealer === 0 ? 1 : 0;
  s.took = null;
  s.seen = [[], []];       // cards each player took from the discard pile
  s.passed = [[], []];     // discards each player chose not to take
  s.turns = 0;
  s.result = null;
  s.handNo++;
}

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), stock: s.stock.slice(), discard: s.discard.slice(),
  scores: s.scores.slice(), seen: s.seen.map((x) => x.slice()), passed: s.passed.map((x) => x.slice()),
});

function endHand(s, knocker, gin) {
  const kArr = arrange(s.hands[knocker]);
  const def = 1 - knocker;
  const dArr = arrange(s.hands[def]);
  const lo = gin ? { melds: kArr.melds, dead: dArr.dead, laid: [] } : layOff(kArr.melds, dArr.dead);
  const dDead = lo.dead.reduce((a, c) => a + pts(c), 0);
  let who, points, kind;
  if (gin) { who = knocker; points = GIN + dDead; kind = 'gin'; }
  else if (dDead <= kArr.deadwood) { who = def; points = UNDERCUT + kArr.deadwood - dDead; kind = 'undercut'; }
  else { who = knocker; points = dDead - kArr.deadwood; kind = 'knock'; }
  s.scores[who] += points;
  s.hist = [...(s.hist || []), { knocker, turns: s.turns, dw: knocker === 0 ? [kArr.deadwood, dArr.deadwood] : [dArr.deadwood, kArr.deadwood] }];
  s.result = {
    knocker, kind, who, points, turns: s.turns,
    knockerMelds: lo.melds, knockerDead: kArr.dead, knockerDeadwood: kArr.deadwood,
    defMelds: dArr.melds, defDead: lo.dead, defDeadwood: dDead, laid: lo.laid,
  };
  finishOrNext(s);
}

function finishOrNext(s) {
  if (Math.max(...s.scores) >= TARGET && s.scores[0] !== s.scores[1]) {
    s.winner = s.scores[0] > s.scores[1] ? 0 : 1;
    s.phase = 'over';
  } else {
    s.phase = 'handover';
    s.turn = s.humans[0];
  }
}

// ----- computer players -----
// Unseen cards: not in my hand, not in the discard pile, not known in theirs.
function unseenFor(s, seat) {
  const known = new Set([...s.hands[seat], ...s.discard, ...s.seen[1 - seat].filter((c) => !s.discard.includes(c))].map((c) => c.id));
  return makeDeck().filter((c) => !known.has(c.id));
}

// How much the other player seems to want a card: they took cards near it,
// and they passed up cards like it.
function danger(s, seat, c) {
  const foe = 1 - seat;
  let d = 0;
  for (const x of s.seen[foe]) {
    if (s.discard.some((y) => y.id === x.id)) continue;
    if (x.r === c.r) d += 3;
    if (x.s === c.s && Math.abs(val(x) - val(c)) <= 2) d += 2;
  }
  for (const x of s.passed[foe]) {
    if (x.r === c.r) d -= 1;
    if (x.s === c.s && Math.abs(val(x) - val(c)) === 1) d -= 0.5;
  }
  return d;
}

function bestDiscard(s, seat, hand, level) {
  const pool = hand.filter((c) => c.id !== s.took);
  const unseen = level === 'superhard' ? unseenFor(s, seat) : null;
  let best = pool[0], bv = Infinity;
  for (const c of pool) {
    const rest = hand.filter((x) => x !== c);
    let v = deadwood(rest);
    if (level === 'hard' || level === 'superhard') v += 1.5 * danger(s, seat, c);
    if (unseen) {
      // Keep cards with live outs: average deadwood after the next draw.
      let sum = 0;
      const sample = unseen.filter((_, i) => i % 2 === 0);
      for (const u of sample) {
        const eleven = [...rest, u];
        let bestAfter = v;
        for (const d of eleven) bestAfter = Math.min(bestAfter, deadwood(eleven.filter((x) => x !== d)));
        sum += bestAfter;
      }
      v = 0.55 * v + 0.45 * (sum / sample.length) + 1.5 * danger(s, seat, c);
    }
    v -= pts(c) * 0.01; // ties: throw the higher card
    if (v < bv) { bv = v; best = c; }
  }
  return best;
}

// When to knock. Super hard learns how quickly people here tend to reach a low
// count, and knocks sooner against fast players (to avoid being undercut later)
// and holds out for gin against slow ones.
function shouldKnock(s, seat, dw, level, rng) {
  if (dw === 0) return true;
  if (dw > 10) return false;
  if (level === 'easy') return rng() < 0.5;
  if (level === 'normal') return true;
  const turn = s.turns / 2;
  if (level === 'hard') return true; // knocking early wins most hands
  const m = recall(MEM, () => ({ n: 0, dw: null, knockTurn: null }));
  // Expected deadwood the other player holds now.
  const theirs = m.n >= 3 && m.dw != null ? m.dw : Math.max(6, 40 - turn * 3);
  // Knock now unless we risk an undercut: people here usually hold more than
  // us by now, so knock; if they are typically very low, hold for a lower count.
  if (s.stock.length < 8 || dw <= 3) return true;
  return theirs > dw + 3 || (m.knockTurn != null && turn >= m.knockTurn - 1);
}

function botMove(s, seat, rng, level) {
  const hand = s.hands[seat];
  const top = s.discard[s.discard.length - 1];
  if (s.phase === 'draw') {
    if (level === 'easy') return { type: top && rng() < 0.3 ? 'take' : 'stock' };
    if (top && level === 'superhard' && s.stock.length > 2) {
      // Compare: best count after taking the discard, against the average
      // best count after a card from the deck (any card we haven't seen).
      const bestAfter = (cards) => Math.min(...cards.filter((c) => c.id !== top.id || cards.length < 11).map((d) => deadwood(cards.filter((x) => x !== d))));
      const take = bestAfter([...hand, top]);
      const pool = unseenFor(s, seat);
      let sum = 0;
      for (const u of pool) sum += Math.min(...[...hand, u].map((d) => deadwood([...hand, u].filter((x) => x !== d))));
      return { type: take < sum / pool.length - 0.5 ? 'take' : 'stock' };
    }
    if (top) {
      const now = deadwood(hand);
      const withTop = arrange([...hand, top]);
      const usesTop = withTop.melds.some((m) => m.includes(top));
      const after = Math.min(...[...hand].map((c) => deadwood([...hand, top].filter((x) => x !== c))));
      if (usesTop && after < now) return { type: 'take' };
      if (level !== 'normal' && after <= now - 4) return { type: 'take' };
    }
    return { type: s.stock.length > 2 ? 'stock' : 'take' };
  }
  let c;
  if (level === 'easy') {
    const pool = hand.filter((x) => x.id !== s.took);
    c = rng() < 0.5 ? pool[Math.floor(rng() * pool.length)] : bestDiscard(s, seat, hand, 'normal');
  } else c = bestDiscard(s, seat, hand, level);
  const dw = deadwood(hand.filter((x) => x !== c));
  if (shouldKnock(s, seat, dw, level, rng)) return { type: 'knock', id: c.id };
  return { type: 'discard', id: c.id };
}

const game = {
  id: 'gin',
  name: 'Gin Rummy',
  icon: '🂮',
  blurb: 'Build melds, cut your deadwood, knock or go gin.',
  secret: true,
  setups: VERSUS,
  botDelay: (s) => (s.phase === 'draw' ? 800 : 900),

  setup(starter, rng, setup) {
    const s = { humans: (setup || VERSUS[0]).humans, scores: [0, 0], dealer: 1 - starter, handNo: 0, winner: null, log: '', logBy: null };
    deal(s, rng);
    return s;
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The game is over.' };
    const s = clone(state);
    if (a.type === 'next') {
      if (s.phase !== 'handover') return { error: 'Finish the hand first.' };
      s.dealer = 1 - s.dealer;
      deal(s, rng);
      s.log = ''; s.logBy = null;
      return { state: s };
    }
    if (seat !== s.turn) return { error: 'Not your turn.' };
    const hand = s.hands[seat];
    s.logBy = seat;
    if (s.phase === 'draw') {
      const top = s.discard[s.discard.length - 1];
      if (a.type === 'stock') {
        if (s.stock.length <= 2) {
          // Only two cards left: the hand is a draw.
          s.result = { kind: 'dead' };
          finishOrNext(s);
          return { state: s };
        }
        if (top) s.passed[seat].push(top);
        hand.push(s.stock.pop());
        s.took = null;
        s.log = 'drew from the deck';
      } else if (a.type === 'take') {
        if (!top) return { error: 'The discard pile is empty.' };
        hand.push(s.discard.pop());
        s.took = top.id;
        s.seen[seat].push(top);
        s.log = `took the ${rankText(top.r)}${SUIT_SYM[top.s]}`;
      } else return { error: 'Draw first: the deck or the discard.' };
      s.phase = 'discard';
      return { state: s };
    }
    if (s.phase !== 'discard') return { error: 'Wait for the next hand.' };
    if (a.type !== 'discard' && a.type !== 'knock') return { error: 'Discard a card.' };
    const card = hand.find((c) => c.id === a.id);
    if (!card) return { error: 'You don\'t have that card.' };
    if (card.id === s.took) return { error: 'You can\'t discard the card you just took.' };
    const rest = hand.filter((c) => c !== card);
    if (a.type === 'knock') {
      const dw = deadwood(rest);
      if (dw > 10) return { error: `You can knock with 10 or less deadwood (you'd have ${dw}).` };
      s.hands[seat] = rest;
      s.discard.push(card);
      s.turns++;
      endHand(s, seat, dw === 0);
      return { state: s };
    }
    s.hands[seat] = rest;
    s.discard.push(card);
    s.log = `discarded the ${rankText(card.r)}${SUIT_SYM[card.s]}`;
    s.phase = 'draw';
    s.turn = 1 - seat;
    s.took = null;
    s.turns++;
    return { state: s };
  },

  bot: (s, seat, rng = Math.random, level = 'normal') => (s.phase === 'handover' ? { type: 'next' } : botMove(s, seat, rng, level)),

  // Learn from people: how low their deadwood usually is when a hand ends,
  // and how many turns they take to knock.
  learn(s) {
    const m = recall(MEM, () => ({ n: 0, dw: null, knockTurn: null }));
    for (const h of s.hist || []) {
      for (const p of new Set(s.humans)) {
        m.n++;
        m.dw = blend(m.dw, h.dw[p], m.n);
        if (h.knocker === p) m.knockTurn = blend(m.knockTurn, h.turns / 2, m.n);
      }
    }
    keep(MEM);
  },

  view(s, p) {
    const dwNow = s.phase === 'discard' && s.turn === p ? null : deadwood(s.hands[p]);
    return {
      phase: s.phase, turn: s.turn, winner: s.winner, anyone: s.phase === 'handover',
      hand: s.hands[p], oppCount: s.hands[1 - p].length, top: s.discard[s.discard.length - 1] || null,
      stock: s.stock.length, took: s.turn === p ? s.took : null, scores: s.scores, result: s.result,
      log: s.log, logBy: s.logBy, deadwood: dwNow, handNo: s.handNo,
    };
  },

  status(v, me, names) {
    if (v.winner !== null) return v.winner === me ? 'You win the game! 🎉' : `${names[v.winner]} wins the game`;
    if (v.phase === 'handover') return resultText(v.result, me, names);
    if (v.turn !== me) return `${names[v.turn]}'s turn`;
    return v.phase === 'draw' ? 'Your turn: take the discard or draw from the deck' : 'Discard a card, or knock';
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const sel = pick(v.hand);
    const redraw = () => { root.replaceChildren(); game.render(root, v, ctx); };
    const wrap = el('div', 'dx');
    wrap.append(headEl({ value: v.scores[me], label: 'You' }, { value: v.scores[foe], label: names[foe] }, TARGET));
    const piles = pilesEl({
      stock: v.stock, top: v.top, from: v.logBy !== null ? `seat-${v.logBy}` : null,
      stockOk: canAct && v.phase === 'draw', topOk: canAct && v.phase === 'draw' && !!v.top,
      onStock: () => send({ type: 'stock' }), onTop: () => send({ type: 'take' }),
    });
    const mid = [piles];
    if (v.log && v.logBy === foe && v.phase !== 'handover') mid.push(el('div', 'dx-log', `${names[foe]} ${v.log}`));
    if (v.phase === 'handover' || v.phase === 'over') mid.push(showdown(v, me, names));
    wrap.append(tableEl(tagEl(names[foe], 'them', v.turn === foe && v.phase !== 'handover'), backsEl(v.oppCount, foe), ...mid));

    const arr = arrange(v.hand);
    const inMeld = new Set(arr.melds.flat().map((c) => c.id));
    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct && v.phase !== 'handover'), el('span', 'dx-info', `deadwood ${arr.deadwood}`));
    wrap.append(you);
    if (canAct && v.phase === 'discard') {
      const one = sel.size === 1 ? v.hand.find((c) => sel.has(c.id)) : null;
      const after = one ? deadwood(v.hand.filter((c) => c !== one)) : null;
      const bar = el('div', 'rm-bar');
      bar.append(
        button('Discard', 'btn small', () => { sel.clear(); send({ type: 'discard', id: one.id }); }, !one || one.id === v.took),
        button(after === 0 ? 'Gin!' : after !== null && after <= 10 ? `Knock (${after})` : 'Knock', 'btn small primary',
          () => { sel.clear(); send({ type: 'knock', id: one.id }); }, !one || one.id === v.took || after > 10));
      wrap.append(bar);
    }
    if (canAct && v.phase === 'handover') wrap.append(button('Next hand', 'btn primary', () => send({ type: 'next' })));
    wrap.append(bigHandEl(meldOrder(v.hand, arr), {
      sort: false, selected: sel, mark: inMeld,
      playable: canAct && v.phase === 'discard' ? v.hand.filter((c) => c.id !== v.took).map((c) => c.id) : [],
      onTap: canAct && v.phase === 'discard' ? (c) => { if (sel.has(c.id)) sel.clear(); else { sel.clear(); sel.add(c.id); } redraw(); } : null,
    }));
    wrap.append(el('p', 'muted small center', 'Cards outlined in green are in melds. Pick a card to discard; knock when deadwood is 10 or less.'));
    root.append(wrap);
  },
};

// Melds first (in order), then deadwood low to high.
function meldOrder(hand, arr) {
  const dead = arr.dead.slice().sort((a, b) => 'SHCD'.indexOf(a.s) - 'SHCD'.indexOf(b.s) || val(a) - val(b));
  return [...arr.melds.flatMap((m) => m.slice().sort((a, b) => val(a) - val(b))), ...dead];
}

function resultText(r, me, names) {
  if (!r) return '';
  if (r.kind === 'dead') return 'The deck ran low: no score this hand';
  const who = r.who === me ? 'You' : names[r.who];
  if (r.kind === 'gin') return `${who} went gin: +${r.points}`;
  if (r.kind === 'undercut') return `${who} undercut the knock: +${r.points}`;
  return `${who} knocked and scored ${r.points}`;
}

function showdown(v, me, names) {
  const r = v.result;
  const box = el('div', 'dx-panel');
  box.append(el('h4', null, resultText(r, me, names)));
  if (r && r.kind !== 'dead') {
    const row = (label, melds, dead) => {
      const line = el('div', 'dx-show');
      line.append(el('small', null, label));
      const cards = el('div', 'rm-row');
      for (const m of melds) { for (const c of m) cards.append(cardEl(c)); cards.append(el('span', 'gap')); }
      for (const c of dead) { const e = cardEl(c); e.classList.add('dead'); cards.append(e); }
      line.append(cards);
      return line;
    };
    const kn = r.knocker === me ? 'You' : names[r.knocker];
    const df = r.knocker === me ? names[1 - me] : 'You';
    box.append(row(`${kn} · deadwood ${r.knockerDeadwood}`, r.knockerMelds, r.knockerDead));
    box.append(row(`${df} · deadwood ${r.defDeadwood}${r.laid.length ? ` (laid off ${r.laid.length})` : ''}`, r.defMelds, r.defDead));
  }
  box.append(scoreTable([[`You`, v.scores[me]], [names[1 - me], v.scores[1 - me]]], ['', 'Score']));
  return box;
}

const pick = selector();
export default game;
