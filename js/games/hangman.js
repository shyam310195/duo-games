// Hangman. Two of you: each picks a secret word for the other, then you take
// turns guessing one letter of the other's word. A wrong letter adds a piece
// to your drawing; six wrong and you're out. First to finish their word wins.
// Together: the computer picks a word and you guess it as a team.
import { el } from './cards.js';
import { button } from './cardtable.js';

const LIVES = 6;
export const WORDS = {
  Animals: 'giraffe elephant penguin dolphin kangaroo squirrel octopus cheetah hedgehog flamingo tortoise peacock gorilla raccoon panther hamster lobster jellyfish butterfly crocodile zebra rabbit parrot turtle walrus beaver falcon lizard monkey camel',
  Food: 'pancake spaghetti avocado broccoli cucumber pineapple sandwich pretzel chocolate blueberry popcorn pumpkin noodles burrito cupcake omelette lasagna mushroom cinnamon dumpling waffle yogurt cheese biscuit cherry pepper garlic coconut',
  'Around the house': 'kitchen blanket curtain pillow bathtub fridge cupboard doorbell hallway ladder mirror sofa toaster window bookshelf carpet chimney drawer lantern teapot umbrella wardrobe staircase basement',
  Sports: 'football basketball tennis cricket hockey volleyball badminton swimming cycling marathon skating archery bowling rugby baseball surfing climbing karate fencing rowing',
  Nature: 'mountain volcano rainbow thunder glacier waterfall meadow canyon island desert forest blizzard hurricane lightning sunrise valley pebble breeze snowflake orchard',
  Jobs: 'teacher dentist plumber firefighter astronaut gardener pilot farmer journalist mechanic carpenter chef doctor nurse scientist librarian painter sailor baker architect',
  Music: 'guitar violin trumpet piano drummer melody orchestra saxophone harmony concert rhythm ukulele flute chorus lullaby cello banjo harp',
};
const ALL = Object.entries(WORDS).flatMap(([cat, ws]) => ws.split(' ').map((w) => ({ w, cat })));
const FREQ = 'etaoinshrdlcumwfgypbvkjxqz';

const setups = [
  { id: 'duo', label: 'Us two', detail: 'Pick a word for each other and race to guess', seats: 2, humans: [0, 1] },
  { id: 'team', label: 'Us vs the computer', detail: 'The computer picks a word; guess it together', seats: 2, humans: [0, 0] },
];

const clean = (w) => String(w || '').toLowerCase().replace(/[^a-z]/g, '');
const solvedBy = (word, got) => [...word].every((c) => got.includes(c));
const wrongOf = (word, letters) => letters.filter((c) => !word.includes(c)).length;
const guessers = (s) => (s.humans[0] === s.humans[1] ? [s.humans[0]] : [0, 1]);
// The word seat p is guessing was set by the other seat.
const target = (s, p) => s.words[1 - p];

// ---------- computer ----------
export function bot(s, seat, rng = Math.random, level = 'normal') {
  if (s.phase === 'set') {
    const pick = ALL[Math.floor(rng() * ALL.length)];
    return { type: 'set', word: pick.w, cat: pick.cat };
  }
  const t = target(s, seat).w;
  const got = s.letters[seat];
  const open = [...FREQ].filter((c) => !got.includes(c));
  if (level === 'easy') return { type: 'letter', c: open[Math.floor(rng() * Math.min(open.length, 12))] };
  if (level === 'normal') return { type: 'letter', c: open[0] };
  // Hard: count letters across words that fit what's showing.
  const pattern = [...t].map((c) => (got.includes(c) ? c : null));
  const bad = got.filter((c) => !t.includes(c));
  const fits = ALL.map((x) => x.w).filter((w) => w.length === t.length && [...w].every((c, i) => (pattern[i] ? c === pattern[i] : !got.includes(c))) && !bad.some((c) => w.includes(c)));
  if (level === 'superhard' && fits.length === 1 && wrongOf(t, got) < LIVES - 1) return { type: 'solve', word: fits[0] };
  if (fits.length) {
    const cnt = {};
    for (const w of fits) for (const c of new Set(w)) if (!got.includes(c)) cnt[c] = (cnt[c] || 0) + 1;
    const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    if (best) return { type: 'letter', c: best[0] };
  }
  return { type: 'letter', c: open[0] };
}

let typed = { key: '', text: '', solving: false };

export default {
  id: 'hangman',
  name: 'Hangman',
  icon: '🪢',
  blurb: 'Guess the hidden word a letter at a time before the drawing is done.',
  secret: true,
  setups,
  botDelay: () => 800,

  setup(starter, rng, setup = setups[0]) {
    const team = setup.humans[0] === setup.humans[1];
    // In team mode only the computer (seat 1) sets a word.
    const s = { humans: setup.humans, first: starter, words: [null, null], letters: [[], []], phase: 'set', winner: null, last: null };
    return { ...s, turn: team ? 1 : starter };
  },

  act(s, player, a) {
    if (s.winner !== null) return { error: 'The game is over.' };
    const team = s.humans[0] === s.humans[1];
    if (s.phase === 'set') {
      if (a.type !== 'set') return { error: 'Pick a word first.' };
      if (team && player !== 1) return { error: 'The computer is picking a word.' };
      if (s.words[player]) return { error: 'You already picked.' };
      const w = clean(a.word);
      if (w.length < 3 || w.length > 14) return { error: 'Use a word of 3 to 14 letters.' };
      const words = s.words.slice(); words[player] = { w, cat: a.cat && WORDS[a.cat] ? a.cat : null };
      const done = team ? Boolean(words[1]) : Boolean(words[0] && words[1]);
      if (!done) return { state: { ...s, words, turn: words[0] ? 1 : 0 } };
      return { state: { ...s, words, phase: 'guess', turn: team ? 0 : s.first } };
    }
    if (player !== s.turn) return { error: 'Not your turn.' };
    const t = target(s, player).w;
    const letters = s.letters.slice();
    let n;
    if (a.type === 'letter') {
      const c = clean(a.c).slice(0, 1);
      if (!c) return { error: 'Pick a letter.' };
      if (s.letters[player].includes(c)) return { error: 'You already tried that letter.' };
      letters[player] = [...s.letters[player], c];
      n = { ...s, letters, last: { seat: player, c, hit: t.includes(c) } };
    } else if (a.type === 'solve') {
      const w = clean(a.word);
      if (w === t) letters[player] = [...new Set([...s.letters[player], ...w])];
      else letters[player] = [...s.letters[player], `#${w}`];
      n = { ...s, letters, last: { seat: player, word: w, hit: w === t } };
    } else return { error: 'Bad move.' };
    const wrong = letters[player].filter((c) => c.startsWith('#') || !t.includes(c)).length;
    const ps = guessers(s);
    if (solvedBy(t, letters[player])) return { state: { ...n, winner: player } };
    if (wrong >= LIVES) return { state: { ...n, winner: ps.length === 1 ? 1 : 1 - player, out: player } };
    // Two players alternate; a team keeps guessing.
    return { state: { ...n, turn: ps.length === 1 ? player : 1 - player } };
  },

  bot,

  view(s, p) {
    const over = s.winner !== null;
    const show = (seat) => {
      const w = s.words[1 - seat];
      if (!w) return null;
      const got = s.letters[seat];
      return {
        len: w.w.length, cat: w.cat,
        shown: [...w.w].map((c) => (over || got.includes(c) ? c : null)),
        tried: got.filter((c) => !c.startsWith('#')),
        wrong: got.filter((c) => c.startsWith('#') || !w.w.includes(c)).length,
        hits: got.filter((c) => !c.startsWith('#') && w.w.includes(c)),
      };
    };
    return {
      humans: s.humans, phase: s.phase, turn: s.turn, winner: s.winner, last: s.last, out: s.out,
      myWord: s.words[p]?.w || null,
      boards: [show(0), show(1)],
      picked: [Boolean(s.words[0]), Boolean(s.words[1])],
      anyone: s.phase === 'set' && !s.words[p] && s.humans[0] !== s.humans[1],
    };
  },

  status(v, me, names) {
    const team = v.humans[0] === v.humans[1];
    if (v.winner !== null) {
      if (team) return v.winner === 0 ? 'You got it! You win 🎉' : `Out of guesses. The word was ${v.boards[0].shown.join('').toUpperCase()}`;
      if (v.out !== undefined) return v.out === me ? `Out of guesses. ${names[1 - me]} wins` : `${names[v.out]} ran out of guesses. You win 🎉`;
      return v.winner === me ? 'You finished your word first! You win 🎉' : `${names[v.winner]} finished first`;
    }
    if (v.phase === 'set') return team ? 'The computer is picking a word…' : v.myWord ? `Waiting for ${names[1 - me]} to pick…` : `Pick a word for ${names[1 - me]} to guess`;
    const l = v.last;
    const said = l && l.seat !== me && !team ? `${names[l.seat]} ${l.hit ? 'found' : 'missed'} ${l.c ? `"${l.c.toUpperCase()}"` : 'the word'}. ` : '';
    return v.turn === me ? `${said}Your turn: pick a letter` : `${names[v.turn]} is guessing…`;
  },

  render(root, v, ctx) {
    const { me, names, send, canAct } = ctx;
    const team = v.humans[0] === v.humans[1];
    const wrap = el('div', 'dx hm');
    const redraw = () => { root.replaceChildren(); this.render(root, v, ctx); };
    const picking = v.phase === 'set' && !team && !v.myWord;
    const key = `${v.phase}:${me}:${v.boards[me]?.tried.length}`;
    if (typed.key !== key) typed = { key, text: '', solving: false };

    const gallows = (wrong, small) => {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 100 110');
      svg.classList.add('hm-draw'); if (small) svg.classList.add('small');
      const parts = [
        'M10 105H70M25 105V8H65V20', // frame (always)
        'M65 30m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M65 39V68', 'M65 46L52 58', 'M65 46L78 58', 'M65 68L54 86', 'M65 68L76 86',
      ];
      parts.forEach((d, i) => {
        if (i > wrong) return;
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', d);
        if (i > 0) p.classList.add('part');
        if (i === wrong && i > 0) p.classList.add('new');
        svg.append(p);
      });
      return svg;
    };

    if (!team) {
      // The other player's progress on my word.
      const b = v.boards[1 - me];
      const them = el('div', 'hm-them');
      them.append(el('span', 'dx-name them-tag', names[1 - me]));
      if (b) {
        them.append(gallows(b.wrong, true));
        const w = el('span', 'hm-mini');
        w.textContent = b.shown.map((c) => (c ? c.toUpperCase() : '_')).join(' ');
        them.append(w);
      } else them.append(el('small', null, v.picked[1 - me] ? 'has picked a word' : 'is picking…'));
      if (v.myWord) them.append(el('span', 'wd-secret', `Your word: ${v.myWord.toUpperCase()}`));
      wrap.append(them);
    }

    if (picking) {
      wrap.append(el('p', 'wd-hint', `Type a word for ${names[1 - me]} to guess, or let the app pick one.`));
      const input = el('input', 'input hm-input');
      input.maxLength = 14; input.placeholder = 'Secret word'; input.autocomplete = 'off'; input.setAttribute('autocapitalize', 'none');
      input.type = 'password';
      wrap.append(input);
      const row = el('div', 'he-actions');
      row.append(button('Use this word', 'spx-go', () => send({ type: 'set', word: input.value })),
        button('Pick one for me', 'spx-go alt', () => { const x = ALL[Math.floor(Math.random() * ALL.length)]; send({ type: 'set', word: x.w, cat: x.cat }); }));
      wrap.append(row);
      root.append(wrap);
      return;
    }

    const b = v.boards[me];
    if (b) {
      const stage = el('div', 'hm-stage');
      stage.append(gallows(b.wrong), el('div', 'hm-lives', `${LIVES - b.wrong} ${LIVES - b.wrong === 1 ? 'guess' : 'guesses'} left`));
      if (b.cat) stage.append(el('div', 'hm-cat', b.cat));
      wrap.append(stage);
      const word = el('div', 'hm-word');
      b.shown.forEach((c, i) => {
        const cell = el('span', `hm-l${c ? ' on' : ''}`, c ? c.toUpperCase() : '');
        cell.style.setProperty('--i', i);
        word.append(cell);
      });
      wrap.append(word);
      if (canAct && v.turn === me && v.winner === null) {
        const kb = el('div', 'wd-kb');
        for (const line of ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']) {
          const row = el('div', 'wd-krow');
          for (const ch of line) {
            const used = b.tried.includes(ch);
            const k = el('button', `wd-key${used ? (b.hits.includes(ch) ? ' m-g' : ' m-b') : ''}`, ch.toUpperCase());
            k.disabled = used;
            k.addEventListener('click', () => send({ type: 'letter', c: ch }));
            row.append(k);
          }
          kb.append(row);
        }
        wrap.append(kb);
        const solve = el('div', 'hm-solve');
        const input = el('input', 'input');
        input.placeholder = 'Know it? Type the whole word'; input.autocomplete = 'off'; input.setAttribute('autocapitalize', 'none');
        solve.append(input, button('Solve', 'spx-go alt', () => input.value.trim() && send({ type: 'solve', word: input.value })));
        wrap.append(solve);
      }
    } else wrap.append(el('p', 'wd-hint', 'Waiting for a word…'));
    root.append(wrap);
  },
};
