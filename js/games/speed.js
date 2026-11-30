// Speed: no turns, just be quick. Play a card one rank above or below either
// centre card (ace links king and 2). Your hand refills to 5 from your pile.
// When nobody can play, two new centre cards are turned from the side piles.
// First to get rid of all their cards wins.
import { makeDeck, shuffle, el, cardEl } from './cards.js';
import { headEl, tagEl, tableEl, backsEl, bigHandEl } from './cardtable.js';
import { recall, keep, blend } from '../ai/memory.js';

const HAND = 5;
const MEM = 'speed';
const setups = [
  { id: 'duo', label: 'Two phones', detail: 'Each of you plays on your own phone', seats: 2, humans: [0, 1] },
  { id: 'table', label: 'Face to face on one phone', detail: 'Put the phone between you; your cards face you', seats: 2, humans: [0, 1], table: true },
  { id: 'team', label: 'Us vs the computer', detail: 'Race a computer player together', seats: 2, humans: [0, 0] },
];

const next = (r, d) => ((r - 2 + d + 13) % 13) + 2;
const fits = (c, top) => !!top && (c.r === next(top.r, 1) || c.r === next(top.r, -1));

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), piles: s.piles.map((p) => p.slice()), side: s.side.map((p) => p.slice()),
  centre: s.centre.map((p) => p.slice()), gaps: s.gaps.slice(),
});

const tops = (s) => s.centre.map((p) => p[p.length - 1]);
const canPlay = (s, p) => s.hands[p].some((c) => tops(s).some((t) => fits(c, t)));

function refill(s, p) { while (s.hands[p].length < HAND && s.piles[p].length) s.hands[p].push(s.piles[p].pop()); }

// When nobody can play, turn up new centre cards; reuse the centre piles if
// the side piles run out.
function unstick(s, rng) {
  for (let guard = 0; guard < 4 && s.winner === null && !canPlay(s, 0) && !canPlay(s, 1); guard++) {
    if (!s.side[0].length || !s.side[1].length) {
      const rest = s.centre.flatMap((p) => p.slice(0, -1));
      s.centre = s.centre.map((p) => p.slice(-1));
      const all = shuffle([...s.side[0], ...s.side[1], ...rest], rng);
      if (all.length < 2) {
        // Nothing left to turn: fewest cards wins.
        const n = [0, 1].map((p) => s.hands[p].length + s.piles[p].length);
        s.winner = n[0] === n[1] ? 'draw' : n[0] < n[1] ? 0 : 1;
        return;
      }
      const half = Math.ceil(all.length / 2);
      s.side = [all.slice(0, half), all.slice(half)];
    }
    s.centre[0].push(s.side[0].pop());
    s.centre[1].push(s.side[1].pop());
    s.flips++;
  }
}

function botPick(s, seat, level) {
  const t = tops(s);
  const moves = [];
  for (const c of s.hands[seat]) for (const p of [0, 1]) if (fits(c, t[p])) moves.push({ c, p });
  if (!moves.length) return null;
  if (level === 'easy' || level === 'normal') return moves[0];
  // Hard and super hard: play the card that keeps a chain going (another card
  // of ours fits after it), and get rid of cards that only fit one pile.
  const score = ({ c, p }) => {
    const rest = s.hands[seat].filter((x) => x !== c);
    const after = [p === 0 ? c : t[0], p === 1 ? c : t[1]];
    let v = rest.filter((x) => fits(x, after[0]) || fits(x, after[1])).length;
    if (level === 'superhard') {
      // Leave the other pile alone if it helps us next; and cover a pile we can't use.
      const usesOther = rest.some((x) => fits(x, t[1 - p]));
      if (usesOther) v += 0.5;
      const flex = s.hands[seat].filter((x) => fits(x, t[p])).length;
      v += flex === 1 ? 0.3 : 0;
    }
    return v;
  };
  return moves.reduce((a, m) => (score(m) > score(a) ? m : a));
}

const LEVEL_MS = { easy: 2300, normal: 1600, hard: 1150 };

const game = {
  id: 'speed',
  name: 'Speed',
  icon: '⚡',
  blurb: 'No turns: race to play cards one up or down.',
  secret: false,
  setups,
  // How fast the computer plays. Super hard learns how fast people here are,
  // and keeps just ahead of them.
  botDelay(s, level = 'normal') {
    if (LEVEL_MS[level]) return LEVEL_MS[level];
    const m = recall(MEM, () => ({ n: 0, gap: null }));
    return Math.round(Math.max(550, Math.min(1050, (m.gap ?? 1100) * 0.85)));
  },

  setup(starter, rng, setup) {
    const st = setup || setups[0];
    const deck = shuffle(makeDeck(), rng);
    const take = (n) => deck.splice(0, n);
    const s = {
      humans: st.humans, table: !!st.table, hands: [take(HAND), take(HAND)], piles: [take(15), take(15)],
      side: [take(5), take(5)], centre: [[], []], winner: null, flips: 0, last: null, lastBy: null,
      gaps: [], lastAt: [0, 0],
    };
    s.centre = [[deck.pop()], [deck.pop()]];
    // The computer seat holds the "turn" so it keeps moving; people can always act.
    const bot = [0, 1].find((p) => !st.humans.includes(p));
    s.turn = bot ?? st.humans[starter] ?? 0;
    unstick(s, rng);
    return s;
  },

  act(state, seat, a, rng) {
    if (state.winner !== null) return { error: 'The round is over.' };
    if (a.type !== 'play') return { error: 'Play a card.' };
    const s = clone(state);
    const c = s.hands[seat].find((x) => x.id === a.id);
    if (!c) return { error: 'Too slow!' };
    const t = tops(s);
    let p = Number.isInteger(a.pile) && fits(c, t[a.pile]) ? a.pile : fits(c, t[0]) ? 0 : fits(c, t[1]) ? 1 : -1;
    if (p < 0) return { error: 'Too slow! That card doesn\'t fit now.' };
    s.hands[seat] = s.hands[seat].filter((x) => x !== c);
    s.centre[p].push(c);
    s.last = { id: c.id, pile: p };
    s.lastBy = seat;
    if (s.humans.includes(seat)) {
      const now = Date.now();
      if (s.lastAt[seat] && now - s.lastAt[seat] < 8000) s.gaps.push(now - s.lastAt[seat]);
      s.lastAt = s.lastAt.slice();
      s.lastAt[seat] = now;
    }
    refill(s, seat);
    if (!s.hands[seat].length && !s.piles[seat].length) { s.winner = seat; return { state: s }; }
    unstick(s, rng);
    return { state: s };
  },

  // null = nothing to play yet; the computer waits and looks again.
  bot(s, seat, rng, level = 'normal') {
    const m = botPick(s, seat, level);
    return m ? { type: 'play', id: m.c.id, pile: m.p } : null;
  },

  learn(s) {
    if (!s.gaps.length) return;
    const m = recall(MEM, () => ({ n: 0, gap: null }));
    const sorted = s.gaps.slice().sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)];
    m.n++;
    m.gap = blend(m.gap, median, m.n, 10);
    keep(MEM);
  },

  view(s, p) {
    return {
      turn: s.turn, winner: s.winner, anyone: true, table: s.table,
      hand: s.hands[p], oppHand: s.table ? s.hands[1 - p] : null, oppCount: s.hands[1 - p].length,
      piles: s.piles.map((x) => x.length), side: s.side.map((x) => x.length), tops: tops(s),
      last: s.last, lastBy: s.lastBy, flips: s.flips,
      left: [0, 1].map((q) => s.hands[q].length + s.piles[q].length),
    };
  },

  status(v, me, names) {
    if (v.winner === 'draw') return "It's a draw!";
    if (v.winner !== null) return v.table ? `${names[v.winner]} wins! 🎉` : v.winner === me ? 'You win! 🎉' : `${names[v.winner]} wins`;
    return 'Go! Play one up or one down';
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const wrap = el('div', 'dx speed');
    wrap.append(headEl({ value: v.left[me], label: v.table ? `${names[me]} · left` : 'Your cards left' }, { value: v.left[foe], label: `${names[foe]} · left` }, null));
    const tap = (c, seat) => {
      const fit = [0, 1].filter((p) => fits(c, v.tops[p]));
      if (!fit.length) return;
      send({ type: 'play', id: c.id, pile: fit[0], ...(seat !== me ? { as: seat } : {}) });
    };
    const centre = el('div', 'sp-centre');
    v.tops.forEach((t, p) => {
      const pile = el('div', 'sp-pile');
      const side = cardEl(null);
      side.classList.add('sp-side');
      side.append(el('span', 'deck-count', String(v.side[p])));
      const top = cardEl(t);
      if (v.last && v.last.id === t.id) top.dataset.from = v.lastBy === me ? 'deck' : `seat-${v.lastBy}`;
      pile.append(p === 0 ? side : top, p === 0 ? top : side);
      centre.append(pile);
    });
    let top;
    if (v.table) {
      top = el('div', 'sp-opp');
      top.append(bigHandEl(v.oppHand, {
        playable: v.oppHand.filter((c) => v.tops.some((t) => fits(c, t))).map((c) => c.id),
        onTap: v.winner === null ? (c) => tap(c, foe) : null,
      }));
      top.append(tagEl(names[foe], 'them', false, `${v.piles[foe]} in pile`));
    } else top = tagEl(names[foe], 'them', false, `${v.piles[foe]} in pile`);
    wrap.append(tableEl(top, v.table ? null : backsEl(v.oppCount, foe), centre));
    const you = el('div', 'dx-you');
    you.append(tagEl(v.table ? names[me] : 'You', 'us', canAct), el('span', 'dx-info', `${v.piles[me]} in pile`));
    wrap.append(you);
    wrap.append(bigHandEl(v.hand, {
      playable: v.hand.filter((c) => v.tops.some((t) => fits(c, t))).map((c) => c.id),
      onTap: canAct ? (c) => tap(c, me) : null,
    }));
    root.append(wrap);
  },
};

export default game;
