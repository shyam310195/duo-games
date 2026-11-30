// Cribbage for two: 6 cards each, both put 2 into the dealer's crib, a starter
// is cut. Then "pegging": take turns playing cards, keeping a running count up
// to 31 and scoring 15s, 31s, pairs and runs as you go. Then each hand (and the
// crib) is counted with the starter. First to 121 wins.
import { makeDeck, shuffle, el, cardEl, rankText, SUIT_SYM } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl, selector, button } from './cardtable.js';
import { recall, keep, blend } from '../ai/memory.js';
import { VERSUS } from '../ai/setups.js';

const TARGET = 121;
const MEM = 'cribbage';
const rk = (c) => (c.r === 14 ? 1 : c.r);          // A=1 … K=13
const cv = (c) => Math.min(10, rk(c));               // count value

// ----- counting a hand -----
export function scoreHand(hand, starter, crib = false) {
  const all = starter ? [...hand, starter] : hand.slice();
  const parts = [];
  let fifteens = 0;
  const n = all.length;
  for (let m = 1; m < 1 << n; m++) {
    let sum = 0;
    for (let i = 0; i < n; i++) if (m & (1 << i)) sum += cv(all[i]);
    if (sum === 15) fifteens++;
  }
  if (fifteens) parts.push([`Fifteens ×${fifteens}`, fifteens * 2]);
  let pairs = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (all[i].r === all[j].r) pairs++;
  if (pairs) parts.push([`Pairs ×${pairs}`, pairs * 2]);
  for (let len = n; len >= 3; len--) {
    let runs = 0;
    for (let m = 1; m < 1 << n; m++) {
      const cs = all.filter((_, i) => m & (1 << i));
      if (cs.length !== len) continue;
      const vs = cs.map(rk).sort((a, b) => a - b);
      if (vs.every((v, i) => !i || v === vs[i - 1] + 1)) runs++;
    }
    if (runs) { parts.push([`Run of ${len}${runs > 1 ? ` ×${runs}` : ''}`, runs * len]); break; }
  }
  if (hand.length === 4 && hand.every((c) => c.s === hand[0].s)) {
    if (starter && starter.s === hand[0].s) parts.push(['Flush of 5', 5]);
    else if (!crib) parts.push(['Flush', 4]);
  }
  if (starter && hand.some((c) => c.r === 11 && c.s === starter.s)) parts.push(['Nobs (jack of the starter suit)', 1]);
  return { total: parts.reduce((a, p) => a + p[1], 0), parts };
}

// Points for playing `card` onto the pegging pile.
export function pegPoints(pile, count, card) {
  const p = [...pile, card];
  const c = count + cv(card);
  let pts = 0;
  const why = [];
  if (c === 15) { pts += 2; why.push('15'); }
  if (c === 31) { pts += 2; why.push('31'); }
  let same = 1;
  for (let i = p.length - 2; i >= 0 && p[i].r === card.r; i--) same++;
  if (same >= 2) { const v = [0, 0, 2, 6, 12][same]; pts += v; why.push(['', '', 'pair', 'three of a kind', 'four of a kind'][same]); }
  for (let len = p.length; len >= 3; len--) {
    const vs = p.slice(-len).map(rk).sort((a, b) => a - b);
    if (vs.every((v, i) => !i || v === vs[i - 1] + 1)) { pts += len; why.push(`run of ${len}`); break; }
  }
  return { pts, why };
}

const clone = (s) => ({
  ...s, scores: s.scores.slice(), hands: s.hands.map((h) => h.slice()), peg: s.peg.map((h) => h.slice()),
  crib: s.crib.slice(), pile: s.pile.slice(), played: s.played.slice(), gave: s.gave.slice(), pegLog: s.pegLog.slice(),
});

function add(s, seat, pts) {
  if (s.winner !== null || !pts) return;
  s.scores[seat] = Math.min(TARGET, s.scores[seat] + pts);
  if (s.scores[seat] >= TARGET) { s.winner = seat; s.phase = 'over'; }
}

function deal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.hands = [deck.splice(0, 6), deck.splice(0, 6)];
  s.deck = deck;
  s.crib = [];
  s.gave = [false, false];
  s.starter = null;
  s.peg = [[], []];
  s.pile = [];
  s.played = [];
  s.count = 0;
  s.phase = 'discard';
  s.show = null;
  s.handNo++;
  s.log = '';
  discardTurn(s);
}

function discardTurn(s) {
  const bots = [0, 1].filter((p) => !s.humans.includes(p) && !s.gave[p]);
  s.turn = bots.length ? bots[0] : !s.gave[1 - s.dealer] ? 1 - s.dealer : s.dealer;
}

const canPlay = (s, p) => s.peg[p].some((c) => s.count + cv(c) <= 31);

// After a play, sort out "go"s automatically: if the player to move can't
// play, the other keeps going; when neither can, the last to play scores 1
// and the count starts again.
function advance(s, last) {
  for (let guard = 0; guard < 10 && s.phase === 'peg'; guard++) {
    if (!s.peg[0].length && !s.peg[1].length) {
      if (s.count && s.count < 31) { add(s, last, 1); s.log += ` · last card: 1 to ${who(s, last)}`; }
      if (s.phase === 'peg') startShow(s);
      return;
    }
    const next = s.turn;
    if (canPlay(s, next)) return;
    if (canPlay(s, 1 - next)) { s.turn = 1 - next; if (s.peg[next].length) s.log += ` · ${who(s, next)}: go`; return; }
    // Neither can play.
    if (s.count && s.count < 31) { add(s, last, 1); s.log += ` · go: 1 to ${who(s, last)}`; }
    s.count = 0;
    s.pile = [];
    s.turn = s.peg[1 - last].length ? 1 - last : last;
  }
}
const who = (s, p) => `P${p + 1}`;

function startShow(s) {
  const pone = 1 - s.dealer;
  const a = scoreHand(s.hands[pone], s.starter);
  const b = scoreHand(s.hands[s.dealer], s.starter);
  const c = scoreHand(s.crib, s.starter, true);
  s.show = { pone, dealer: s.dealer, hands: [s.hands[pone], s.hands[s.dealer], s.crib], scores: [a, b, c] };
  add(s, pone, a.total);
  add(s, s.dealer, b.total);
  add(s, s.dealer, c.total);
  if (s.phase !== 'over') { s.phase = 'show'; s.turn = s.humans[0]; }
}

// ----- computer players -----
function combos(hand) {
  const out = [];
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) out.push([hand[i], hand[j]]);
  return out;
}

// A rough value of two cards going into a crib.
function cribGuess([a, b]) {
  let v = 4.2;
  if (a.r === b.r) v += 2;
  if (cv(a) + cv(b) === 15) v += 2;
  if (Math.abs(rk(a) - rk(b)) === 1) v += 1;
  if (Math.abs(rk(a) - rk(b)) === 2) v += 0.5;
  if (a.r === 5) v += 1.5;
  if (b.r === 5) v += 1.5;
  if (a.s === b.s) v += 0.2;
  return v;
}

function chooseCrib(s, seat, rng, level) {
  const hand = s.hands[seat];
  const cs = combos(hand);
  if (level === 'easy') return cs[Math.floor(rng() * cs.length)];
  const mine = s.dealer === seat;
  const deck = makeDeck().filter((c) => !hand.some((h) => h.id === c.id));
  let best = cs[0], bv = -Infinity;
  for (const give of cs) {
    const keepCards = hand.filter((c) => !give.includes(c));
    let v;
    if (level === 'normal') v = scoreHand(keepCards, null).total;
    else {
      let sum = 0;
      for (const st of deck) sum += scoreHand(keepCards, st).total;
      v = sum / deck.length + (mine ? 1 : -1) * cribGuess(give);
      if (level === 'superhard') {
        // Work out the crib properly: the other two cards and the starter
        // drawn many times from the cards we can't see.
        let crib = 0;
        const K = 160;
        for (let k = 0; k < K; k++) {
          const i1 = Math.floor(rng() * deck.length);
          let i2 = Math.floor(rng() * (deck.length - 1)); if (i2 >= i1) i2++;
          let i3 = Math.floor(rng() * (deck.length - 2)); if (i3 >= Math.min(i1, i2)) i3++; if (i3 >= Math.max(i1, i2)) i3++;
          crib += scoreHand([...give, deck[i1], deck[i2]], deck[i3], true).total;
        }
        v = sum / deck.length + (mine ? 1 : -1) * (crib / K);
        // Low cards are useful for pegging.
        v += 0.15 * keepCards.filter((c) => cv(c) <= 4).length;
      }
    }
    if (v > bv) { bv = v; best = give; }
  }
  return best;
}

function unseenFor(s, seat) {
  const known = new Set([...s.hands[seat], ...s.played, ...(s.starter ? [s.starter] : []), ...(s.dealer === seat ? s.crib.filter((c) => s.hands[seat].includes(c)) : [])].map((c) => c.id));
  const mineGiven = s.myGive?.[seat] || [];
  for (const c of mineGiven) known.add(c.id);
  return makeDeck().filter((c) => !known.has(c.id));
}

function pegChoice(s, seat, rng, level) {
  const opts = s.peg[seat].filter((c) => s.count + cv(c) <= 31);
  if (level === 'easy') return opts[Math.floor(rng() * opts.length)];
  const now = (c) => pegPoints(s.pile, s.count, c).pts;
  if (level === 'normal') return opts.reduce((a, c) => (now(c) > now(a) || (now(c) === now(a) && cv(c) > cv(a)) ? c : a));
  const unseen = unseenFor(s, seat);
  const theirN = s.peg[1 - seat].length;
  const m = level === 'superhard' ? recall(MEM, () => ({ n: 0, pairRate: null })) : null;
  const pairRate = m && m.pairRate != null ? m.pairRate : 0.7;
  if (level === 'superhard') return lookAhead(s, seat, opts, unseen, theirN, pairRate);
  let best = opts[0], bv = -Infinity;
  for (const c of opts) {
    const pile = [...s.pile, c];
    const count = s.count + cv(c);
    let v = now(c);
    // Expected points the other player can answer with.
    if (theirN && count < 31) {
      let risk = 0;
      const byRank = {};
      for (const u of unseen) (byRank[u.r] ||= []).push(u);
      for (const us of Object.values(byRank)) {
        const u = us[0];
        if (count + cv(u) > 31) continue;
        const pr = Math.min(1, (us.length * theirN) / Math.max(unseen.length, 1));
        let p = pegPoints(pile, count, u).pts;
        if (u.r === c.r && level === 'superhard') p *= pairRate / 0.7;
        risk = Math.max(risk, 0) + pr * p * 0.5;
      }
      v -= risk;
      if (level === 'superhard') {
        // Lead from a pair (hoping they pair it, so we make three of a kind),
        // and keep a card that can follow up.
        if (!s.pile.length && s.peg[seat].filter((x) => x.r === c.r).length >= 2) v += 1.2 * pairRate;
        const back = s.peg[seat].filter((x) => x !== c && count + cv(x) <= 31);
        v += 0.2 * back.length;
      }
    }
    if (count === 5 || count === 21) v -= 0.8;
    if (!s.pile.length && c.r === 5) v -= 1;
    if (!s.pile.length && cv(c) <= 4) v += 0.4;
    v += cv(c) * 0.01;
    if (v > bv) { bv = v; best = c; }
  }
  return best;
}

// Super hard pegging: for each card, work out the other player's best answer
// (weighing how likely they hold each rank, and how often people here pair a
// card when they can), then our best reply to that.
function lookAhead(s, seat, opts, unseen, theirN, pairRate) {
  const byRank = {};
  for (const u of unseen) (byRank[u.r] ||= []).push(u);
  let best = opts[0], bv = -Infinity;
  for (const c of opts) {
    const now = pegPoints(s.pile, s.count, c).pts;
    let pile = [...s.pile, c], count = s.count + cv(c);
    if (count === 31) { pile = []; count = 0; }
    const rest = s.peg[seat].filter((x) => x !== c);
    let v = now;
    if (theirN) {
      const replies = [];
      for (const us of Object.values(byRank)) {
        const u = us[0];
        if (count + cv(u) > 31) continue;
        let has = Math.min(0.95, (us.length * theirN) / Math.max(unseen.length, 1));
        if (u.r === c.r) has *= pairRate / 0.7;
        const their = pegPoints(pile, count, u).pts;
        let pile2 = [...pile, u], count2 = count + cv(u);
        if (count2 === 31) { pile2 = []; count2 = 0; }
        const mine = rest.filter((x) => count2 + cv(x) <= 31).reduce((a, x) => Math.max(a, pegPoints(pile2, count2, x).pts), 0);
        replies.push({ has, net: their - 0.7 * mine, their });
      }
      // They play their best-scoring card among the ranks they hold.
      replies.sort((a, b) => b.their - a.their || b.net - a.net);
      let none = 1;
      for (const r of replies) { v -= none * r.has * r.net; none *= 1 - r.has; }
      // If they can't play, we get to keep going (and likely score the go).
      v += none * (rest.some((x) => count + cv(x) <= 31) ? 1 : 0.8);
    }
    if (!s.pile.length && cv(c) <= 4) v += 0.3;
    v += cv(c) * 0.01;
    if (v > bv) { bv = v; best = c; }
  }
  return best;
}

const game = {
  id: 'cribbage',
  name: 'Cribbage',
  icon: '🎴',
  blurb: 'Fifteens, pairs and runs. Peg your way to 121.',
  secret: true,
  setups: VERSUS,
  botDelay: (s) => (s.phase === 'discard' ? 400 : 1000),

  setup(starter, rng, setup) {
    const s = { humans: (setup || VERSUS[0]).humans, scores: [0, 0], dealer: 1 - starter, handNo: 0, winner: null, log: '', pegLog: [] };
    deal(s, rng);
    return s;
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The game is over.' };
    const s = clone(state);
    if (a.type === 'next') {
      if (s.phase !== 'show') return { error: 'Not yet.' };
      s.dealer = 1 - s.dealer;
      deal(s, rng);
      return { state: s };
    }
    if (s.phase === 'discard') {
      if (s.gave[seat]) return { error: 'Waiting for the other player.' };
      if (a.type !== 'crib' || !Array.isArray(a.ids) || new Set(a.ids).size !== 2) return { error: 'Pick two cards for the crib.' };
      const give = a.ids.map((id) => s.hands[seat].find((c) => c.id === id));
      if (give.some((c) => !c)) return { error: 'You don\'t have those cards.' };
      s.hands[seat] = s.hands[seat].filter((c) => !give.includes(c));
      s.crib.push(...give);
      s.myGive = { ...(s.myGive || {}), [seat]: give };
      s.gave[seat] = true;
      if (s.gave[0] && s.gave[1]) {
        s.starter = s.deck[Math.floor(rng() * s.deck.length)];
        s.peg = s.hands.map((h) => h.slice());
        s.phase = 'peg';
        s.turn = 1 - s.dealer;
        s.log = '';
        if (s.starter.r === 11) { add(s, s.dealer, 2); s.log = `Starter is a jack: 2 to the dealer`; }
      } else discardTurn(s);
      return { state: s };
    }
    if (s.phase !== 'peg') return { error: 'Wait for the next hand.' };
    if (seat !== s.turn) return { error: 'Not your turn.' };
    if (a.type !== 'peg') return { error: 'Play a card.' };
    const c = s.peg[seat].find((x) => x.id === a.id);
    if (!c) return { error: 'You don\'t have that card.' };
    if (s.count + cv(c) > 31) return { error: 'That would take the count past 31.' };
    const res = pegPoints(s.pile, s.count, c);
    // For learning: could they have paired the last card, and did they?
    if (s.pile.length) {
      const top = s.pile[s.pile.length - 1];
      const could = s.peg[seat].some((x) => x.r === top.r && s.count + cv(x) <= 31);
      if (could) s.pegLog.push({ seat, paired: c.r === top.r });
    }
    s.peg[seat] = s.peg[seat].filter((x) => x !== c);
    s.pile.push(c);
    s.played.push(c);
    s.count += cv(c);
    s.lastBy = seat;
    s.log = `${who(s, seat)} played ${rankText(c.r)}${SUIT_SYM[c.s]} (${s.count})${res.pts ? `: ${res.why.join(', ')} for ${res.pts}` : ''}`;
    add(s, seat, res.pts);
    if (s.phase !== 'peg') return { state: s };
    if (s.count === 31) { s.count = 0; s.pile = []; }
    s.turn = 1 - seat;
    advance(s, seat);
    return { state: s };
  },

  bot(s, seat, rng = Math.random, level = 'normal') {
    if (s.phase === 'show') return { type: 'next' };
    if (s.phase === 'discard') return { type: 'crib', ids: chooseCrib(s, seat, rng, level).map((c) => c.id) };
    return { type: 'peg', id: pegChoice(s, seat, rng, level).id };
  },

  // Learn how often people here pair a card when they can (so super hard
  // knows whether leading from a pair will set up three of a kind).
  learn(s) {
    const m = recall(MEM, () => ({ n: 0, pairRate: null }));
    for (const x of s.pegLog) if (s.humans.includes(x.seat)) { m.n++; m.pairRate = blend(m.pairRate, x.paired ? 1 : 0, m.n, 60); }
    keep(MEM);
  },

  view(s, p) {
    return {
      phase: s.phase, turn: s.turn, winner: s.winner, anyone: (s.phase === 'discard' && !s.gave[p]) || s.phase === 'show',
      scores: s.scores, dealer: s.dealer, gave: s.gave, hand: s.phase === 'discard' ? s.hands[p] : s.peg[p],
      kept: s.hands[p], oppCount: s.phase === 'discard' ? s.hands[1 - p].length : s.peg[1 - p].length,
      starter: s.starter, pile: s.pile, count: s.count, log: (s.log || '').replace(/P(\d)/g, (_, n) => `@${n - 1}`),
      show: s.phase === 'show' || s.phase === 'over' ? s.show : null, lastBy: s.lastBy ?? null,
      cribCount: s.crib.length,
    };
  },

  status(v, me, names) {
    if (v.winner !== null) return v.winner === me ? 'You reached 121! 🎉' : `${names[v.winner]} reached 121`;
    if (v.phase === 'discard') return v.gave[me] ? 'Waiting for the crib…' : `Put 2 cards in ${v.dealer === me ? 'your' : 'their'} crib`;
    if (v.phase === 'show') return 'Counting the hands';
    return v.turn === me ? `Count ${v.count}: your turn` : `Count ${v.count}: ${names[v.turn]}'s turn`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const sel = pick(v.hand);
    const redraw = () => { root.replaceChildren(); game.render(root, v, ctx); };
    const wrap = el('div', 'dx');
    wrap.append(headEl({ value: v.scores[me], label: 'You' }, { value: v.scores[foe], label: names[foe] }, TARGET));
    wrap.append(pegTrack(v.scores, me));
    const say = (t) => t.replace(/@(\d)/g, (_, n) => (Number(n) === me ? 'You' : names[n]));
    const mid = [];
    const centre = el('div', 'cb-centre');
    const st = v.starter ? cardEl(v.starter) : cardEl(null);
    st.classList.add('cb-starter');
    const crib = el('div', 'cb-crib');
    crib.append(el('small', null, v.dealer === me ? 'Your crib' : 'Their crib'), el('b', null, String(v.cribCount)));
    centre.append(crib, st);
    mid.push(centre);
    if (v.phase === 'peg' || v.pile.length) {
      const pile = el('div', 'cb-pile');
      v.pile.forEach((c, i) => { const e = cardEl(c); e.style.setProperty('--i', i); pile.append(e); });
      mid.push(pile, el('div', 'cb-count', `Count ${v.count}`));
    }
    if (v.log) mid.push(el('div', 'dx-log', say(v.log)));
    if (v.show) mid.push(showPanel(v, me, names));
    wrap.append(tableEl(tagEl(names[foe], 'them', v.turn === foe && v.phase === 'peg', v.dealer === foe ? 'dealer' : null), backsEl(v.oppCount, foe), ...mid));
    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct && v.phase === 'peg', v.dealer === me ? 'dealer' : null));
    wrap.append(you);
    if (v.phase === 'discard' && !v.gave[me] && canAct) {
      wrap.append(button(`To the crib (${sel.size}/2)`, 'btn primary', () => { const ids = [...sel]; sel.clear(); send({ type: 'crib', ids }); }, sel.size !== 2));
    }
    if (v.phase === 'show' && canAct) wrap.append(button('Next hand', 'btn primary', () => send({ type: 'next' })));
    const playableIds = v.phase === 'peg' && canAct ? v.hand.filter((c) => v.count + cv(c) <= 31).map((c) => c.id) : [];
    wrap.append(bigHandEl(v.hand, {
      selected: sel,
      playable: v.phase === 'discard' ? (v.gave[me] ? [] : null) : playableIds,
      onTap: v.phase === 'discard' && !v.gave[me] && canAct
        ? (c) => { if (sel.has(c.id)) sel.delete(c.id); else if (sel.size < 2) sel.add(c.id); redraw(); }
        : v.phase === 'peg' && canAct ? (c) => send({ type: 'peg', id: c.id }) : null,
    }));
    root.append(wrap);
  },
};

function pegTrack(scores, me) {
  const t = el('div', 'cb-track');
  for (const [p, cls] of [[me, 'us'], [1 - me, 'them']]) {
    const lane = el('div', `cb-lane ${cls}`);
    const peg = el('i');
    peg.style.width = `${(scores[p] / TARGET) * 100}%`;
    lane.append(peg);
    t.append(lane);
  }
  return t;
}

function showPanel(v, me, names) {
  const box = el('div', 'dx-panel');
  const sh = v.show;
  const label = (p, crib) => `${p === me ? 'Your' : names[p] + "'s"} ${crib ? 'crib' : 'hand'}`;
  [[sh.pone, false, 0], [sh.dealer, false, 1], [sh.dealer, true, 2]].forEach(([p, crib, i]) => {
    const line = el('div', 'dx-show');
    line.append(el('small', null, `${label(p, crib)}: ${sh.scores[i].total}`));
    const row = el('div', 'rm-row');
    sh.hands[i].forEach((c) => row.append(cardEl(c)));
    line.append(row);
    if (sh.scores[i].parts.length) line.append(el('small', 'cb-parts', sh.scores[i].parts.map(([t, n]) => `${t}: ${n}`).join(' · ')));
    box.append(line);
  });
  return box;
}

const pick = selector();
export default game;
