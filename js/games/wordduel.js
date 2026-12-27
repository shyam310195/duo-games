// Word Duel: each of you picks a secret five-letter word, then you take turns
// guessing each other's. After each guess the letters light up: green is the
// right letter in the right place, yellow is in the word but elsewhere, grey
// isn't in it. First to find the other's word wins. Whoever went first, the
// other still gets the same number of guesses, so both finding it on the same
// turn is a draw. Eight guesses each.
import { VERSUS } from '../ai/setups.js';
import { ANSWERS, isWord } from './words5.js';
import { el } from './cards.js';
import { button } from './cardtable.js';

const MAX = 8;

// 'g' green, 'y' yellow, 'b' grey; handles repeated letters properly.
export function marks(guess, secret) {
  const out = ['b', 'b', 'b', 'b', 'b'];
  const left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === secret[i]) out[i] = 'g';
    else left[secret[i]] = (left[secret[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (out[i] === 'g') continue;
    if (left[guess[i]]) { out[i] = 'y'; left[guess[i]]--; }
  }
  return out.join('');
}

// ---------- computer ----------
const consistent = (words, tries) => words.filter((w) => tries.every((t) => marks(t.word, w) === t.marks));

function bestSplit(pool, guesses, rng) {
  let best = pool[0], bestV = -1;
  for (const g of guesses) {
    const buckets = new Map();
    for (const w of pool) { const m = marks(g, w); buckets.set(m, (buckets.get(m) || 0) + 1); }
    // expected information (entropy), with a small bonus for a guess that could be right
    let h = 0;
    for (const n of buckets.values()) { const p = n / pool.length; h -= p * Math.log2(p); }
    if (pool.includes(g)) h += 0.1;
    h += rng() * 1e-6;
    if (h > bestV) { bestV = h; best = g; }
  }
  return best;
}

function sample(arr, n, rng) {
  if (arr.length <= n) return arr;
  const out = [];
  for (let i = 0; i < n; i++) out.push(arr[Math.floor(rng() * arr.length)]);
  return [...new Set(out)];
}

function guessFor(tries, rng, level) {
  let pool = consistent(ANSWERS, tries);
  if (!pool.length) {
    // They picked an unusual word. Fall back to letters that fit.
    const abc = 'abcdefghijklmnopqrstuvwxyz';
    for (let k = 0; k < 4000; k++) {
      const w = Array.from({ length: 5 }, () => abc[Math.floor(rng() * 26)]).join('');
      if (isWord(w) && tries.every((t) => marks(t.word, w) === t.marks)) return w;
    }
    return ANSWERS[Math.floor(rng() * ANSWERS.length)];
  }
  // Easy only uses the green letters; Normal also keeps yellow letters in;
  // Hard uses every clue; Super hard picks the guess that splits the rest best.
  const loose = (keepYellow) => ANSWERS.filter((w) => !tries.some((t) => t.word === w) && tries.every((t) => {
    for (let i = 0; i < 5; i++) {
      if (t.marks[i] === 'g' && w[i] !== t.word[i]) return false;
      if (keepYellow && t.marks[i] === 'y' && (!w.includes(t.word[i]) || w[i] === t.word[i])) return false;
    }
    return true;
  }));
  if (level === 'easy' || level === 'normal') {
    const p = loose(level === 'normal');
    const from = p.length ? p : pool;
    return from[Math.floor(rng() * from.length)];
  }
  if (level === 'hard') return pool[Math.floor(rng() * pool.length)];
  if (!tries.length) return ['slate', 'crane', 'trace'][Math.floor(rng() * 3)];
  if (pool.length <= 2) return pool[0];
  const guesses = [...sample(pool, 150, rng), ...sample(ANSWERS, 150, rng)];
  return bestSplit(sample(pool, 300, rng), guesses, rng);
}

export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.phase === 'pick') return { type: 'secret', word: ANSWERS[Math.floor(rng() * ANSWERS.length)] };
  return { type: 'guess', word: guessFor(s.tries[seat], rng, level) };
}

// ---------- rules ----------
function pickTurn(s) {
  const unpicked = [0, 1].filter((p) => !s.secrets[p]);
  const bots = unpicked.filter((p) => !s.humans.includes(p));
  return bots[0] ?? unpicked[0];
}

let typed = { key: '', text: '' };

export default {
  id: 'wordduel',
  name: 'Word Duel',
  icon: '🔤',
  blurb: 'Guess each other\u2019s secret five-letter word first.',
  secret: true,
  setups: VERSUS,
  botDelay: (s) => (s.phase === 'pick' ? 400 : 1100),

  setup(starter, rng, setup = VERSUS[0]) {
    const s = { humans: setup.humans, first: starter, secrets: [null, null], tries: [[], []], phase: 'pick', turn: 0, winner: null, solved: [false, false] };
    return { ...s, turn: pickTurn(s) };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    const word = String(a.word || '').toLowerCase().trim();
    if (s.phase === 'pick') {
      if (a.type !== 'secret') return { error: 'Pick your secret word first.' };
      if (s.secrets[player]) return { error: 'You already picked. Waiting for the other player.' };
      if (!/^[a-z]{5}$/.test(word) || !isWord(word)) return { error: 'That isn\u2019t a five-letter word I know.' };
      const secrets = s.secrets.slice(); secrets[player] = word;
      const n = { ...s, secrets };
      if (secrets[0] && secrets[1]) return { state: { ...n, phase: 'guess', turn: s.first } };
      return { state: { ...n, turn: pickTurn(n) } };
    }
    if (player !== s.turn) return { error: 'Not your turn.' };
    if (a.type !== 'guess') return { error: 'Make a guess.' };
    if (!/^[a-z]{5}$/.test(word) || !isWord(word)) return { error: 'Not in the word list.' };
    const foe = 1 - player;
    const m = marks(word, s.secrets[foe]);
    const tries = s.tries.slice(); tries[player] = [...tries[player], { word, marks: m }];
    const solved = s.solved.slice(); solved[player] = m === 'ggggg';
    const n = { ...s, tries, solved, turn: foe, last: { seat: player, word } };
    const evenTurns = tries[0].length === tries[1].length;
    if (evenTurns) {
      if (solved[0] && solved[1]) return { state: { ...n, winner: 'draw' } };
      if (solved[0] || solved[1]) return { state: { ...n, winner: solved[0] ? 0 : 1 } };
      if (tries[0].length >= MAX) return { state: { ...n, winner: 'draw' } };
    } else if (solved[player] && player !== s.first) {
      return { state: { ...n, winner: player } };
    }
    return { state: n };
  },

  bot,

  view(s, p) {
    const over = s.winner !== null;
    return {
      ...s,
      secrets: undefined,
      mySecret: s.secrets[p],
      theirSecret: over ? s.secrets[1 - p] : null,
      picked: [Boolean(s.secrets[0]), Boolean(s.secrets[1])],
      anyone: s.phase === 'pick' && !s.secrets[p],
    };
  },

  status(v, me, names) {
    const foe = 1 - me;
    if (v.winner === 'draw') return v.solved[0] ? 'You both found it on the same turn: a draw' : 'Nobody found it: a draw';
    if (v.winner !== null) return v.winner === me ? `You found "${v.theirSecret.toUpperCase()}"! You win 🎉` : `${names[v.winner]} found "${v.mySecret.toUpperCase()}"`;
    if (v.phase === 'pick') return v.mySecret ? `Waiting for ${names[foe]} to pick…` : 'Pick a secret five-letter word';
    if (v.solved[foe]) return `${names[foe]} found your word! Last chance to match it`;
    return v.turn === me ? `Guess ${names[foe]}'s word (${v.tries[me].length + 1} of ${MAX})` : `${names[foe]} is guessing…`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const foe = 1 - me;
    const picking = v.phase === 'pick' && !v.mySecret;
    const myTurn = canAct && v.phase === 'guess' && v.turn === me && v.winner === null;
    const key = `${v.phase}:${v.tries[me].length}:${me}`;
    if (typed.key !== key) typed = { key, text: '' };
    const wrap = el('div', 'dx wd');
    const redraw = () => { root.replaceChildren(); this.render(root, v, ctx); };

    // Their progress on my word (colours only).
    const top = el('div', 'wd-them');
    top.append(el('span', 'dx-name them-tag', names[foe]));
    const mini = el('div', 'wd-mini');
    for (const t of v.tries[foe]) {
      const row = el('div', 'wd-mrow');
      for (const c of t.marks) row.append(el('i', `m-${c}`));
      mini.append(row);
    }
    if (!v.tries[foe].length) mini.append(el('small', null, v.phase === 'pick' ? (v.picked[foe] ? 'has picked' : 'is picking…') : 'no guesses yet'));
    top.append(mini);
    if (v.mySecret) top.append(el('span', 'wd-secret', `Your word: ${v.mySecret.toUpperCase()}`));
    wrap.append(top);

    // My guesses on their word.
    const grid = el('div', 'wd-grid');
    const rows = picking ? 1 : MAX;
    for (let r = 0; r < rows; r++) {
      const row = el('div', 'wd-row');
      const t = picking ? null : v.tries[me][r];
      const cur = picking || (!t && r === v.tries[me].length && (myTurn || v.phase === 'guess'));
      for (let i = 0; i < 5; i++) {
        const cell = el('span', 'wd-cell');
        if (t) { cell.textContent = t.word[i].toUpperCase(); cell.classList.add(`m-${t.marks[i]}`, 'flip'); cell.style.setProperty('--i', i); }
        else if (cur && typed.text[i]) { cell.textContent = typed.text[i].toUpperCase(); cell.classList.add('typed'); }
        row.append(cell);
      }
      if (t && r === v.tries[me].length - 1) row.classList.add('just');
      grid.append(row);
    }
    if (picking) wrap.append(el('p', 'wd-hint', 'Type a secret word for the other player to guess.'));
    wrap.append(grid);
    if (v.theirSecret) wrap.append(el('p', 'wd-hint', `Their word was ${v.theirSecret.toUpperCase()}`));

    // Keyboard, coloured by what my guesses have shown.
    if (picking ? canAct || v.anyone : myTurn) {
      const best = {};
      const rank = { g: 3, y: 2, b: 1 };
      for (const t of v.tries[me]) for (let i = 0; i < 5; i++) { const c = t.word[i], m = t.marks[i]; if (!best[c] || rank[m] > rank[best[c]]) best[c] = m; }
      const kb = el('div', 'wd-kb');
      const press = (k) => {
        if (k === '⌫') typed.text = typed.text.slice(0, -1);
        else if (k === 'Enter') {
          if (typed.text.length === 5) { const w = typed.text; send(picking ? { type: 'secret', word: w } : { type: 'guess', word: w }); return; }
        } else if (typed.text.length < 5) typed.text += k;
        redraw();
      };
      for (const line of ['qwertyuiop', 'asdfghjkl', '⏎zxcvbnm⌫']) {
        const row = el('div', 'wd-krow');
        for (const ch of line) {
          const k = ch === '⏎' ? 'Enter' : ch;
          const b = el('button', `wd-key${best[ch] ? ` m-${best[ch]}` : ''}${k.length > 1 || ch === '⌫' ? ' wide' : ''}`, k === 'Enter' ? 'Enter' : ch.toUpperCase());
          b.addEventListener('click', () => press(k));
          row.append(b);
        }
        kb.append(row);
      }
      wrap.append(kb);
      if (picking) wrap.append(button('Pick one for me', 'spx-go alt', () => send({ type: 'secret', word: ANSWERS[Math.floor(Math.random() * ANSWERS.length)] })));
    }
    root.append(wrap);
  },
};
