// Heads-up Texas Hold'em, played for chips only (no money). Each of you starts
// with 200 chips. You get two cards of your own; five shared cards come out in
// three steps (the flop, the turn and the river), with a round of betting
// before and after each. Best five-card hand from your two plus the five wins
// the pot. Blinds double every 8 hands. Take all the chips to win.
import { VERSUS } from '../ai/setups.js';
import { makeDeck, shuffle, el, cardEl, rankText } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, button } from './cardtable.js';
import { recall, keep, blend } from '../ai/memory.js';

const START = 200, SB0 = 2, LEVEL_EVERY = 8, MAX_HANDS = 80;

// ---------- hand strength ----------
// A comparable number for the best 5 cards out of up to 7.
const CAT_NAME = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const pack = (cat, ks) => [...ks, 0, 0, 0, 0, 0].slice(0, 5).reduce((a, k) => a * 15 + k, cat);
function straightTop(mask) {
  // mask: bit r set for rank r (2..14); ace also counts as 1
  const m = mask | ((mask >> 14) & 1) << 1;
  for (let top = 14; top >= 5; top--) {
    let ok = true;
    for (let k = 0; k < 5; k++) if (!(m & (1 << (top - k)))) { ok = false; break; }
    if (ok) return top;
  }
  return 0;
}
export function evalHand(cards) {
  const cnt = new Array(15).fill(0);
  const bySuit = { S: [], H: [], D: [], C: [] };
  let mask = 0;
  for (const c of cards) { cnt[c.r]++; bySuit[c.s].push(c.r); mask |= 1 << c.r; }
  for (const s in bySuit) {
    if (bySuit[s].length >= 5) {
      let sm = 0;
      for (const r of bySuit[s]) sm |= 1 << r;
      const sf = straightTop(sm);
      if (sf) return pack(8, [sf]);
    }
  }
  const groups = [];
  for (let r = 14; r >= 2; r--) if (cnt[r]) groups.push([cnt[r], r]);
  groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const ranks = (skip) => { const out = []; for (let r = 14; r >= 2; r--) if (cnt[r] && !skip.includes(r)) out.push(r); return out; };
  if (groups[0][0] === 4) return pack(7, [groups[0][1], ...ranks([groups[0][1]])]);
  if (groups[0][0] === 3 && groups[1] && groups[1][0] >= 2) return pack(6, [groups[0][1], groups[1][1]]);
  for (const s in bySuit) if (bySuit[s].length >= 5) return pack(5, bySuit[s].slice().sort((a, b) => b - a));
  const st = straightTop(mask);
  if (st) return pack(4, [st]);
  if (groups[0][0] === 3) return pack(3, [groups[0][1], ...ranks([groups[0][1]])]);
  if (groups[0][0] === 2 && groups[1] && groups[1][0] === 2) return pack(2, [groups[0][1], groups[1][1], ...ranks([groups[0][1], groups[1][1]])]);
  if (groups[0][0] === 2) return pack(1, [groups[0][1], ...ranks([groups[0][1]])]);
  return pack(0, ranks([]));
}
export const handName = (score) => CAT_NAME[Math.floor(score / 15 ** 5)];

// ---------- betting helpers ----------
const blinds = (s) => { const sb = SB0 * 2 ** Math.floor(s.handNo / LEVEL_EVERY); return [sb, sb * 2]; };
const maxBet = (s) => Math.max(s.bets[0], s.bets[1]);
// Most a seat can put in this street in total (can't bet more than the other can match).
const cap = (s, p) => Math.min(s.bets[p] + s.chips[p], s.bets[1 - p] + s.chips[1 - p]);

function newHand(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  const btn = s.handNo === 0 ? s.first : 1 - s.button;
  const [sb, bb] = blinds(s);
  const chips = s.chips.slice();
  const bets = [0, 0];
  const post = (p, x) => { const a = Math.min(x, chips[p]); chips[p] -= a; bets[p] += a; };
  post(btn, sb); post(1 - btn, bb);
  const n = {
    ...s, deck: deck.slice(4), holes: [[deck[0], deck[2]], [deck[1], deck[3]]], board: [], pot: 0, bets, chips,
    button: btn, street: 0, turn: btn, acted: [false, false], lastRaise: bb, phase: 'bet', folded: null, shown: false, result: null, log: [],
  };
  // Someone all-in from the blinds: deal it out.
  if (chips[0] === 0 || chips[1] === 0) return settleStreet({ ...n, acted: [true, true] }, true);
  return n;
}

function nextStreet(s) {
  const pot = s.pot + s.bets[0] + s.bets[1];
  const deal = s.street === 0 ? 3 : 1;
  const board = [...s.board, ...s.deck.slice(0, deal)];
  return { ...s, pot, bets: [0, 0], board, deck: s.deck.slice(deal), street: s.street + 1, acted: [false, false], lastRaise: blinds(s)[1], turn: 1 - s.button };
}

function showdown(s) {
  let x = s;
  while (x.board.length < 5) x = nextStreet(x);
  const pot = x.pot + x.bets[0] + x.bets[1];
  const v = [evalHand([...x.holes[0], ...x.board]), evalHand([...x.holes[1], ...x.board])];
  const chips = x.chips.slice();
  let won;
  if (v[0] === v[1]) { chips[0] += Math.floor(pot / 2); chips[1] += pot - Math.floor(pot / 2); won = 'split'; }
  else { won = v[0] > v[1] ? 0 : 1; chips[won] += pot; }
  return endHand({ ...x, pot: 0, bets: [0, 0], chips, shown: true, result: { won, pot, names: [handName(v[0]), handName(v[1])] } });
}

function endHand(s) {
  const handNo = s.handNo + 1;
  let winner = null;
  if (s.chips[0] === 0) winner = 1; else if (s.chips[1] === 0) winner = 0;
  else if (handNo >= MAX_HANDS) winner = s.chips[0] === s.chips[1] ? 'draw' : s.chips[0] > s.chips[1] ? 0 : 1;
  return { ...s, handNo, phase: 'handover', winner, turn: s.turn };
}

// Called when betting on a street may be finished.
function settleStreet(s, force = false) {
  const allIn = s.chips[0] === 0 || s.chips[1] === 0;
  const even = s.bets[0] === s.bets[1] || (allIn && s.bets[s.chips[0] === 0 ? 0 : 1] <= s.bets[s.chips[0] === 0 ? 1 : 0]);
  if (!force && !(s.acted[0] && s.acted[1] && even)) return s;
  // A short all-in call: give back what couldn't be matched.
  let x = s;
  if (x.bets[0] !== x.bets[1]) {
    const hi = x.bets[0] > x.bets[1] ? 0 : 1;
    const extra = x.bets[hi] - x.bets[1 - hi];
    const chips = x.chips.slice(); chips[hi] += extra;
    const bets = x.bets.slice(); bets[hi] -= extra;
    x = { ...x, chips, bets };
  }
  if (x.chips[0] === 0 || x.chips[1] === 0 || x.street === 3) return showdown(x);
  return nextStreet(x);
}

function legal(s, p) {
  const toCall = maxBet(s) - s.bets[p];
  const out = { fold: toCall > 0, check: toCall === 0, call: toCall > 0 ? Math.min(toCall, s.chips[p]) : 0, minTo: 0, maxTo: 0 };
  const top = cap(s, p);
  const minTo = maxBet(s) + Math.max(s.lastRaise, blinds(s)[1]);
  if (top > maxBet(s) && s.chips[p] > toCall) { out.minTo = Math.min(minTo, top); out.maxTo = top; }
  return out;
}

// ---------- computer ----------
function equity(hole, board, sims, rng, oppFilter) {
  const used = new Set([...hole, ...board].map((c) => c.id));
  const rest = makeDeck().filter((c) => !used.has(c.id));
  let win = 0, n = 0;
  for (let k = 0; k < sims; k++) {
    for (let i = 0; i < 7 - board.length; i++) { const j = i + Math.floor(rng() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    const opp = [rest[0], rest[1]];
    if (oppFilter && !oppFilter(opp, rng)) { k--; if (++n > sims * 6) break; continue; }
    const full = [...board, ...rest.slice(2, 2 + 5 - board.length)];
    const a = evalHand([...hole, ...full]), b = evalHand([...opp, ...full]);
    win += a > b ? 1 : a === b ? 0.5 : 0;
  }
  return win / sims;
}
// Rough pre-flop strength 0..1 of two cards.
function preflop(h) {
  const [a, b] = h[0].r >= h[1].r ? h : [h[1], h[0]];
  let v = a.r * 2 + b.r;
  if (a.r === b.r) v += 22 + a.r;
  if (a.s === b.s) v += 4;
  if (a.r - b.r === 1) v += 3; else if (a.r - b.r === 2) v += 1;
  return Math.min(1, (v - 12) / 50);
}

const model = () => recall('holdem', () => ({ n: 0, foldToBet: 0.35, aggr: 0.3 }));

export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.phase === 'handover') return { type: 'next' };
  const L = legal(s, seat);
  const hole = s.holes[seat];
  const pot = s.pot + s.bets[0] + s.bets[1];
  const toCall = L.call;
  const odds = toCall ? toCall / (pot + toCall) : 0;
  const raiseTo = (frac) => {
    if (!L.maxTo) return null;
    const want = maxBet(s) + Math.round(frac * (pot + toCall));
    return Math.max(L.minTo, Math.min(L.maxTo, want));
  };
  const act = (kind, to) => {
    if (kind === 'raise' && to) return { type: 'raise', to };
    if (kind === 'fold' && L.fold) return { type: 'fold' };
    return L.check ? { type: 'check' } : { type: 'call' };
  };
  if (level === 'easy') {
    const eq = s.board.length ? equity(hole, s.board, 60, rng) : preflop(hole);
    if (eq > 0.75 && rng() < 0.5) return act('raise', raiseTo(0.5));
    if (toCall && eq < 0.25 && rng() < 0.6) return act('fold');
    return act('call');
  }
  const sims = { normal: 150, hard: 400, superhard: 700 }[level] || 150;
  const m = model();
  // Facing a raise, assume they hold something: drop the weakest hands they might have.
  const opp = 1 - seat;
  const theyRaised = s.bets[opp] > s.bets[seat] && s.bets[opp] > (s.street === 0 ? blinds(s)[1] : 0);
  const filter = level !== 'normal' && theyRaised
    ? (h, r) => preflop(h) > (level === 'superhard' ? 0.25 + 0.25 * (1 - m.aggr) : 0.3) || r() < 0.3 : null;
  const eq = s.board.length || level !== 'normal' ? equity(hole, s.board, sims, rng, filter) : preflop(hole) * 0.6 + 0.3;
  const short = s.chips[seat] < blinds(s)[1] * 6;
  if (level === 'normal') {
    if (eq > 0.7) return act('raise', raiseTo(0.6));
    if (toCall && eq < odds + 0.02) return act('fold');
    return act('call');
  }
  // Hard / Super hard
  const bluffRate = level === 'superhard' ? Math.min(0.35, m.foldToBet * 0.6) : 0.12;
  if (eq > 0.8) return act('raise', short ? L.maxTo : raiseTo(rng() < 0.3 ? 1 : 0.75));
  if (eq > 0.68 && !theyRaised) return act('raise', raiseTo(0.6));
  if (!toCall && s.street >= 1 && rng() < bluffRate) return act('raise', raiseTo(0.5));
  if (toCall && eq < odds + (level === 'superhard' ? 0.01 : 0.03)) {
    if (short && eq > 0.4) return act('call');
    return act('fold');
  }
  return act('call');
}

// ---------- the game ----------
let raisePick = { key: '', to: 0 };

export default {
  id: 'holdem',
  name: "Hold'em",
  icon: '🂡',
  blurb: "Heads-up Texas Hold'em for play chips. Take all the chips to win.",
  secret: true,
  setups: VERSUS,
  botDelay: (s) => (s.phase === 'handover' ? 1600 : 900),

  setup(starter, rng = Math.random) {
    return newHand({ chips: [START, START], handNo: 0, first: starter, button: starter, winner: null }, rng);
  },

  act(s, player, a, rng = Math.random) {
    if (s.winner !== null) return { error: 'The game is over.' };
    if (s.phase === 'handover') {
      if (a.type !== 'next') return { error: 'Tap Next hand.' };
      return { state: newHand(s, rng) };
    }
    if (player !== s.turn) return { error: 'Not your turn.' };
    const L = legal(s, player);
    const say = (t) => [...s.log, { seat: player, t }].slice(-6);
    const acted = s.acted.slice(); acted[player] = true;
    if (a.type === 'fold') {
      if (!L.fold) return { error: 'You can check for free.' };
      const pot = s.pot + s.bets[0] + s.bets[1];
      const chips = s.chips.slice(); chips[1 - player] += pot;
      return { state: endHand({ ...s, chips, pot: 0, bets: [0, 0], folded: player, log: say('folds'), result: { won: 1 - player, pot, fold: true } }) };
    }
    if (a.type === 'check') {
      if (!L.check) return { error: 'You need to call or fold.' };
      return { state: settleStreet({ ...s, acted, turn: 1 - player, log: say('checks') }) };
    }
    if (a.type === 'call') {
      if (!L.call) return { error: 'Nothing to call.' };
      const chips = s.chips.slice(), bets = s.bets.slice();
      chips[player] -= L.call; bets[player] += L.call;
      return { state: settleStreet({ ...s, chips, bets, acted, turn: 1 - player, log: say(`calls ${L.call}`) }) };
    }
    if (a.type === 'raise') {
      if (!L.maxTo) return { error: 'You can\'t raise now.' };
      const to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(a.to)));
      const add = to - s.bets[player];
      if (add <= 0 || add > s.chips[player]) return { error: 'Bad amount.' };
      const chips = s.chips.slice(), bets = s.bets.slice();
      chips[player] -= add; bets[player] = to;
      const raised = to - maxBet(s);
      const allIn = chips[player] === 0;
      return { state: settleStreet({ ...s, chips, bets, acted: [player === 0, player === 1], lastRaise: Math.max(raised, s.lastRaise), turn: 1 - player,
        log: say(allIn ? `all in (${to})` : maxBet(s) ? `raises to ${to}` : `bets ${to}`) }) };
    }
    return { error: 'Bad move.' };
  },

  bot,

  // Super hard learns how often the other player folds to a bet, and how often they raise.
  observe(prev, next, info) {
    if (prev.phase !== 'bet' || info.level !== 'superhard') return;
    const p = prev.turn;
    if (!info.setup.humans.includes(p) || info.setup.humans[0] === info.setup.humans[1] && false) return;
    const m = model();
    const facing = maxBet(prev) > prev.bets[p];
    const last = next.log?.[next.log.length - 1]?.t || '';
    if (facing) { m.n++; m.foldToBet = blend(m.foldToBet, last === 'folds' ? 1 : 0, m.n, 60); }
    m.aggr = blend(m.aggr, /raises|bets|all in/.test(last) ? 1 : 0, m.n + 1, 80);
    keep('holdem');
  },

  view(s, p) {
    const showOpp = s.phase === 'handover' && s.shown;
    return {
      ...s, deck: undefined,
      holes: undefined,
      hole: s.holes[p],
      oppHole: showOpp ? s.holes[1 - p] : null,
      legal: s.phase === 'bet' && s.turn === p ? legal(s, p) : null,
      blinds: blinds(s),
      anyone: s.phase === 'handover' && s.winner === null,
    };
  },

  status(v, me, names) {
    if (v.winner === 'draw') return 'Out of time with equal chips: a draw';
    if (v.winner !== null) return v.winner === me ? 'You took every chip! You win 🎉' : `${names[v.winner]} takes every chip`;
    if (v.phase === 'handover') {
      const r = v.result;
      if (!r) return 'Next hand';
      if (r.won === 'split') return `Split pot (${r.names[0]})`;
      const who = r.won === me ? 'You win' : `${names[r.won]} wins`;
      return r.fold ? `${who} ${r.pot} (${names[1 - r.won] === names[me] ? 'you' : names[1 - r.won]} folded)` : `${who} ${r.pot} with ${r.names[r.won].toLowerCase()}`;
    }
    if (v.turn !== me) return `${names[v.turn]} is thinking…`;
    return v.legal?.call ? `Your turn: ${v.legal.call} to call` : 'Your turn: check or bet';
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const wrap = el('div', 'dx he');
    wrap.append(headEl({ value: v.chips[me], label: 'Your chips' }, { value: v.chips[foe], label: `${names[foe]}'s chips` }, { label: 'BLINDS', value: `${v.blinds[0]}/${v.blinds[1]}` }));
    const lastSay = (seat) => [...v.log].reverse().find((x) => x.seat === seat)?.t;
    const oppTag = tagEl(names[foe], 'them', v.turn === foe && v.phase === 'bet', v.button === foe ? 'Dealer' : lastSay(foe));
    let opp;
    if (v.oppHole) { opp = el('div', 'he-hole'); v.oppHole.forEach((c) => opp.append(cardEl(c))); }
    else { opp = backsEl(v.folded === foe ? 0 : 2, foe); }
    const board = el('div', 'he-board');
    for (let i = 0; i < 5; i++) {
      const c = v.board[i];
      const e = c ? cardEl(c) : el('div', 'pc empty');
      if (c) { e.dataset.from = 'deck'; e.setAttribute('data-enter', ''); }
      board.append(e);
    }
    board.dataset.o = 'deck';
    const pot = el('div', 'he-pot');
    const total = v.pot + v.bets[0] + v.bets[1];
    pot.append(el('b', null, `Pot ${total}`));
    const betRow = el('div', 'he-bets');
    if (v.bets[foe]) betRow.append(el('span', 'he-chip them', `${v.bets[foe]}`));
    if (v.bets[me]) betRow.append(el('span', 'he-chip us', `${v.bets[me]}`));
    const mid = [opp, board, pot, betRow];
    if (v.result && v.phase === 'handover' && v.result.names) mid.push(el('div', 'dx-log', `You: ${v.result.names[me]} · ${names[foe]}: ${v.result.names[foe]}`));
    wrap.append(tableEl(oppTag, ...mid));

    const you = el('div', 'dx-you');
    you.append(tagEl('You', 'us', canAct && v.phase === 'bet', v.button === me ? 'Dealer' : lastSay(me)));
    if (v.hole && v.board.length >= 3) you.append(el('span', 'dx-info', handName(evalHand([...v.hole, ...v.board]))));
    wrap.append(you);
    const mine = el('div', 'he-hole mine');
    v.hole.forEach((c) => mine.append(cardEl(c)));
    wrap.append(mine);

    if (v.phase === 'handover' && v.winner === null) {
      wrap.append(button('Next hand', 'spx-go', () => send({ type: 'next' })));
    } else if (canAct && v.legal) {
      const L = v.legal;
      const bar = el('div', 'he-actions');
      if (L.fold) bar.append(button('Fold', 'spx-go alt', () => send({ type: 'fold' })));
      bar.append(button(L.check ? 'Check' : `Call ${L.call}`, 'spx-go', () => send(L.check ? { type: 'check' } : { type: 'call' })));
      wrap.append(bar);
      if (L.maxTo) {
        const key = `${v.handNo}:${v.street}:${v.bets.join()}`;
        if (raisePick.key !== key) raisePick = { key, to: L.minTo };
        const box = el('div', 'he-raise');
        const amt = el('b', 'he-amt', String(raisePick.to));
        const range = el('input');
        range.type = 'range'; range.min = L.minTo; range.max = L.maxTo; range.step = 1; range.value = raisePick.to;
        range.setAttribute('aria-label', 'Raise to');
        range.addEventListener('input', () => { raisePick.to = Number(range.value); amt.textContent = range.value; go.textContent = label(); });
        const potNow = v.pot + v.bets[0] + v.bets[1];
        const maxB = Math.max(v.bets[0], v.bets[1]);
        const quick = el('div', 'he-quick');
        const set = (x) => { raisePick.to = Math.max(L.minTo, Math.min(L.maxTo, x)); range.value = raisePick.to; amt.textContent = raisePick.to; go.textContent = label(); };
        quick.append(button('Min', 'he-q', () => set(L.minTo)), button('½ pot', 'he-q', () => set(maxB + Math.round((potNow + L.call) / 2))),
          button('Pot', 'he-q', () => set(maxB + potNow + L.call)), button('All in', 'he-q', () => set(L.maxTo)));
        const label = () => (raisePick.to >= L.maxTo ? `All in (${L.maxTo})` : `${maxB ? 'Raise to' : 'Bet'} ${raisePick.to}`);
        const go = button(label(), 'spx-go he-go', () => send({ type: 'raise', to: raisePick.to }));
        box.append(quick, range, go);
        wrap.append(box);
      }
    }
    root.append(wrap);
  },
};
