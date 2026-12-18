// Cheat (also called "I doubt it"). All the cards are dealt out. Players take
// turns putting 1 to 4 cards face down, saying they are the rank whose turn it
// is: aces, then 2s, then 3s … up to kings and round again. You may lie. The
// next player either believes you or calls "Cheat!". If they call and you
// lied, you pick up the whole pile; if you told the truth, they do.
// The first to get rid of every card (and not get caught on the last play) wins.
import { makeDeck, shuffle, el, cardEl, rankText } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl, selector, button } from './cardtable.js';
import { recall, keep, blend } from '../ai/memory.js';

const setups = [
  { id: 'duo', label: 'Us two', detail: 'Just the two of you, 26 cards each', seats: 2, humans: [0, 1] },
  { id: 'four', label: 'Us + 2 computers', detail: 'Four players, 13 cards each', seats: 4, humans: [0, 2] },
  { id: 'team3', label: 'Us vs 2 computers', detail: 'You two share one hand against two computers', seats: 3, humans: [0, 0] },
];
const MAX_PLAYS = 120;
const ORDER = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const NUM = ['', 'one', 'two', 'three', 'four'];
const one = (r) => ({ 14: 'ace', 11: 'jack', 12: 'queen', 13: 'king' }[r] || String(r));
const claimText = (n, r) => `${NUM[n]} ${n === 1 ? one(r) : nameOf(r)}`;
const nameOf = (r) => ({ 14: 'aces', 11: 'jacks', 12: 'queens', 13: 'kings' }[r] || `${r}s`);
const next = (s, p) => (p + 1) % s.seats;

function deal(rng, seats) {
  const deck = shuffle(makeDeck(), rng);
  const hands = Array.from({ length: seats }, () => []);
  deck.forEach((c, i) => hands[i % seats].push(c));
  return hands;
}

// ---------- computer ----------
const model = () => recall('cheat', () => ({ n: 0, lie: 0.4 }));

function choosePlay(s, seat, rng, level) {
  const hand = s.hands[seat];
  const need = s.need;
  const real = hand.filter((c) => c.r === need);
  // How soon each rank comes round to me again: lie with cards I won't need soon.
  const dist = (r) => {
    let k = 0, i = ORDER.indexOf(need);
    while (ORDER[i] !== r) { i = (i + 1) % 13; k++; }
    return k;
  };
  // Easy often sheds its real cards one at a time.
  if (real.length) return (level === 'easy' && rng() < 0.15 ? real.slice(0, 1) : real).map((c) => c.id);
  if (level === 'easy') return [hand[Math.floor(rng() * hand.length)].id];
  const pool = hand.slice().sort((a, b) => dist(b.r) - dist(a.r));
  return pool.slice(0, 1).map((c) => c.id);
}

// Chance that a seat holding h of the u cards I can't see has at least c of
// the k of that rank I can't account for (hypergeometric).
function pAtLeast(u, k, h, c) {
  if (c > k) return 0;
  const comb = (n, r) => { if (r < 0 || r > n) return 0; let x = 1; for (let i = 0; i < r; i++) x = (x * (n - i)) / (i + 1); return x; };
  const all = comb(u, h);
  if (!all) return 0;
  let p = 0;
  for (let x = c; x <= Math.min(k, h); x++) p += (comb(k, x) * comb(u - k, h - x)) / all;
  return p;
}

function shouldCall(s, seat, rng, level) {
  const p = s.claim;
  const hand = s.hands[seat];
  const mine = hand.filter((c) => c.r === p.rank).length;
  if (mine + p.count > 4) return true; // impossible claim
  const left = s.hands[p.seat].length;
  if (left === 0) return true; // they'd win: always check
  if (level === 'easy') return rng() < 0.15;
  // Cards I can account for: my hand, and what I put in the pile myself.
  const myPile = s.pile.filter((c, i) => s.pileBy[i] === seat);
  // Cards everyone saw go into someone's hand when Cheat was called.
  const shown = Object.entries(s.shown || {}).filter(([id, at]) => at !== seat && +id.slice(1) === p.rank);
  const theirs = shown.filter(([, at]) => at === p.seat).length;
  if (theirs >= p.count) return false; // we saw them pick those up
  const elsewhere = shown.length - theirs;
  const known = mine + myPile.filter((c) => c.r === p.rank).length + elsewhere + theirs;
  const k = 4 - known;
  const u = 52 - hand.length - myPile.length - elsewhere - theirs;
  // Before they played, they held left + count cards. Weigh "they held that
  // many and played them all" against "they held fewer and bluffed".
  const h = left + p.count - theirs, c = p.count - theirs;
  const atLeast = (x) => pAtLeast(u, k, h, x);
  const exact = atLeast(c) - atLeast(c + 1);
  const fewer = 1 - atLeast(c);
  const bluffW = [0, 1, 0.3, 0.12, 0.05][p.count];
  const truthL = exact + 0.3 * atLeast(c + 1);
  const lieL = fewer * bluffW;
  let pLie = lieL + truthL > 0 ? lieL / (lieL + truthL) : 1;
  if (level === 'superhard' && s.humans.includes(p.seat)) pLie = Math.min(1, pLie * (0.6 + model().lie));
  // A wrong call costs the whole pile, so be surer when it is big.
  const bar = (level === 'normal' ? 0.7 : 0.85) + Math.min(0.25, s.pile.length * 0.012);
  // Near the end, a lie that gets through wins them the game.
  const urgency = left <= 2 ? 0.2 : left <= 4 ? 0.08 : 0;
  return pLie + urgency > bar;
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.phase === 'judge') return { type: shouldCall(s, seat, rng, level) ? 'call' : 'believe' };
  return { type: 'play', ids: choosePlay(s, seat, rng, level) };
}

let pickSel = selector();

export default {
  id: 'cheat',
  name: 'Cheat',
  icon: '🤥',
  blurb: 'Play cards face down and bluff. Call "Cheat!" when you think they lied.',
  secret: true,
  setups,
  botDelay: (s) => (s.phase === 'judge' ? 1000 : 900),

  setup(starter, rng = Math.random, setup = setups[0]) {
    return {
      seats: setup.seats, humans: setup.humans, hands: deal(rng, setup.seats), pile: [], pileBy: [], shown: {}, need: 14, plays: 0,
      phase: 'play', turn: starter % setup.seats, claim: null, reveal: null, winner: null,
    };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (s.phase === 'play') {
      if (a.type !== 'play') return { error: 'Play 1 to 4 cards.' };
      const ids = Array.isArray(a.ids) ? [...new Set(a.ids)] : [];
      if (ids.length < 1 || ids.length > 4) return { error: 'Play 1 to 4 cards.' };
      const hand = s.hands[player];
      const cards = ids.map((id) => hand.find((c) => c.id === id));
      if (cards.some((c) => !c)) return { error: 'Those aren\'t your cards.' };
      const hands = s.hands.slice(); hands[player] = hand.filter((c) => !ids.includes(c.id));
      const claim = { seat: player, rank: s.need, count: ids.length, ids, truth: cards.every((c) => c.r === s.need) };
      return { state: { ...s, hands, pile: [...s.pile, ...cards], pileBy: [...s.pileBy, ...cards.map(() => player)], claim, phase: 'judge', turn: next(s, player), reveal: null, plays: s.plays + 1 } };
    }
    // judge
    const c = s.claim;
    const need = ORDER[(ORDER.indexOf(s.need) + 1) % 13];
    // A very long game ends with the fewest cards winning.
    const capped = (x) => {
      if (x.winner !== null || x.plays < MAX_PLAYS) return x;
      const n = x.hands.map((h) => h.length), lo = Math.min(...n);
      const best = n.map((v, i) => (v === lo ? i : -1)).filter((i) => i >= 0);
      return { ...x, winner: best.length === 1 ? best[0] : 'draw', capped: true };
    };
    if (a.type === 'believe') {
      const shown = { ...s.shown };
      let left = c.count;
      for (const id of Object.keys(shown)) if (left && shown[id] === c.seat && +id.slice(1) === c.rank) { delete shown[id]; left--; }
      s = { ...s, shown };
      if (s.hands[c.seat].length === 0) return { state: { ...s, winner: c.seat, phase: 'play', reveal: { by: player, called: false } } };
      return { state: capped({ ...s, need, phase: 'play', reveal: { by: player, called: false, seat: c.seat } }) };
    }
    if (a.type === 'call') {
      const faceUp = s.pile.slice(-c.count);
      const loser = c.truth ? player : c.seat;
      const hands = s.hands.slice(); hands[loser] = [...hands[loser], ...s.pile];
      const seen = { ...s.shown };
      for (const x of s.pile) if (seen[x.id] !== undefined) seen[x.id] = loser;
      for (const x of faceUp) seen[x.id] = loser;
      s = { ...s, shown: seen };
      const reveal = { by: player, called: true, seat: c.seat, lied: !c.truth, cards: faceUp, loser, took: s.pile.length };
      if (c.truth && s.hands[c.seat].length === 0) return { state: { ...s, hands, pile: [], pileBy: [], winner: c.seat, reveal } };
      return { state: capped({ ...s, hands, pile: [], pileBy: [], need, phase: 'play', reveal }) };
    }
    return { error: 'Believe them, or call Cheat.' };
  },

  bot,

  // Super hard learns how often people lie.
  observe(prev, next, info) {
    if (info.level !== 'superhard' || prev.phase !== 'judge' || !next.reveal?.called) return;
    if (!info.setup.humans.includes(prev.claim.seat)) return;
    const m = model(); m.n++;
    m.lie = blend(m.lie, prev.claim.truth ? 0 : 1, m.n, 40);
    keep('cheat');
  },

  view(s, p) {
    return {
      ...s, hands: undefined, pile: undefined, pileBy: undefined,
      hand: s.hands[p], counts: s.hands.map((h) => h.length), pileCount: s.pile.length,
      claim: s.claim && { seat: s.claim.seat, rank: s.claim.rank, count: s.claim.count },
    };
  },

  status(v, me, names) {
    if (v.winner === 'draw') return 'Time\'s up, and it\'s level: a draw';
    if (v.winner !== null && v.capped) return v.winner === me || (v.humans[0] === v.humans[1] && v.winner === v.humans[0]) ? 'Time\'s up: you have the fewest cards. You win 🎉' : `Time's up: ${names[v.winner]} has the fewest cards`;
    if (v.winner !== null) return v.winner === me || (v.humans[0] === v.humans[1] && v.winner === v.humans[0]) ? 'Out of cards! You win 🎉' : `${names[v.winner]} is out of cards and wins`;
    const r = v.reveal;
    let said = '';
    if (r?.called) {
      const caller = r.by === me ? 'You' : names[r.by];
      const liar = r.seat === me ? 'you' : names[r.seat];
      said = r.lied ? `${caller} caught ${liar} cheating! ` : `${caller} called Cheat, but ${liar} told the truth. `;
    }
    if (v.phase === 'judge') {
      const c = v.claim;
      const who = c.seat === me ? 'You' : names[c.seat];
      return v.turn === me ? `${who} played ${claimText(c.count, c.rank)}. Believe it?` : `${who} played ${claimText(c.count, c.rank)}. ${names[v.turn]} is deciding…`;
    }
    return v.turn === me ? `${said}Your turn: play 1–4 ${nameOf(v.need)} (or bluff)` : `${said}${names[v.turn]} is playing ${nameOf(v.need)}`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const wrap = el('div', 'dx ch');
    const sel = pickSel(v.hand);
    const redraw = () => { root.replaceChildren(); this.render(root, v, ctx); };
    const others = [];
    for (let k = 1; k < v.seats; k++) { const p = (me + k) % v.seats; if (!(v.humans[0] === v.humans[1] && p === v.humans[0])) others.push(p); }
    const opp = others[0];
    wrap.append(headEl({ value: v.hand.length, label: 'Your cards' }, { value: v.counts[opp], label: `${names[opp]}'s cards` }, { label: 'PLAY', value: nameOf(v.need) }));
    const seatsRow = el('div', 'ch-seats');
    for (const p of others) {
      const t = tagEl(names[p], 'them', v.turn === p, `${v.counts[p]} cards`);
      t.dataset.o = `seat-${p}`;
      seatsRow.append(t);
    }
    const pile = el('div', 'ch-pile');
    pile.dataset.o = 'pile';
    for (let i = 0; i < Math.min(v.pileCount, 6); i++) { const b = cardEl(null); b.style.setProperty('--i', i); pile.append(b); }
    pile.append(el('span', 'deck-count', String(v.pileCount)));
    const mid = [seatsRow, pile];
    if (v.claim && v.phase === 'judge') mid.push(el('div', 'ch-claim', `${v.claim.seat === me ? 'You' : names[v.claim.seat]}: "${claimText(v.claim.count, v.claim.rank)}"`));
    if (v.reveal?.called) {
      const row = el('div', 'ch-reveal');
      v.reveal.cards.forEach((c) => row.append(cardEl(c)));
      mid.push(row, el('div', `ch-verdict ${v.reveal.lied ? 'lie' : 'truth'}`, v.reveal.lied ? 'CHEAT!' : 'TRUTH'));
    }
    wrap.append(tableEl(null, ...mid));

    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct));
    wrap.append(you);
    if (canAct && v.phase === 'judge') {
      const bar = el('div', 'he-actions');
      bar.append(button('Believe', 'spx-go', () => send({ type: 'believe' })), button('Cheat!', 'spx-go alt', () => send({ type: 'call' })));
      wrap.append(bar);
    } else if (canAct && v.phase === 'play') {
      const bar = el('div', 'he-actions');
      bar.append(button(sel.size ? `Play ${sel.size} as ${nameOf(v.need)}` : `Pick 1–4 cards`, 'spx-go', () => { const ids = [...sel]; sel.clear(); send({ type: 'play', ids }); }, sel.size < 1 || sel.size > 4));
      wrap.append(bar);
    }
    // Sorted by rank, in up to two rows so a big hand stays readable.
    const sorted = v.hand.slice().sort((a, b) => ORDER.indexOf(a.r) - ORDER.indexOf(b.r) || a.s.localeCompare(b.s));
    const rows = sorted.length > 14 ? [sorted.slice(0, Math.ceil(sorted.length / 2)), sorted.slice(Math.ceil(sorted.length / 2))] : [sorted];
    const handBox = el('div', 'ch-hand');
    for (const part of rows) {
      handBox.append(bigHandEl(part, {
        sort: false,
        playable: canAct && v.phase === 'play' ? part.map((c) => c.id) : [],
        selected: sel,
        onTap: canAct && v.phase === 'play' ? (c) => { if (sel.has(c.id)) sel.delete(c.id); else if (sel.size < 4) sel.add(c.id); redraw(); } : null,
      }));
    }
    wrap.append(handBox);
    root.append(wrap);
  },
};
