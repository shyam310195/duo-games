import { GAMES, getGame } from './games/index.js';
import { LEVELS } from './games/cards.js';
import { capture, play, sweep, leftovers, trickAge, TRICK_MS } from './anim.js';
import { deferWhileHeld, dropHeld } from './press.js';
import { sfx, soundOn, setSound } from './sound.js';
import { Match } from './match.js';
import { CATEGORIES, info, inCategory } from './catalog.js';

const BOT_NAMES = ['🤖 Robo', '🤖 Pixel', '🤖 Byte'];
// ?fast in the address makes computer players move instantly (used by tests).
const FAST_BOTS = new URLSearchParams(location.search).has('fast');
import { Peer } from './net/peer.js';
import { drawQR, scanQR } from './net/qr.js';

// ---------- tiny DOM helpers ----------
const $app = document.getElementById('app');

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
  return e;
}

let cleanup = [];
// Screens are told apart by their title. A new title slides in: from the right
// when going forward, from the left when going back to the screen before.
// Redraws of the same screen (every move in a game) don't move at all.
const trail = [];
function screen(...kids) {
  dropHeld();
  cleanup.forEach((fn) => { try { fn(); } catch {} });
  cleanup = [];
  const key = kids.find(Boolean)?.querySelector?.('h1, h2')?.textContent || '';
  const same = trail[trail.length - 1] === key;
  let back = false;
  if (!same) {
    document.querySelectorAll('.sheet:not(.lost)').forEach((e) => e.remove());
    back = trail.length > 1 && trail[trail.length - 2] === key;
    if (back) trail.pop(); else trail.push(key);
    if (trail.length > 12) trail.shift();
  }
  $app.replaceChildren(...kids.filter(Boolean));
  if (!same) {
    window.scrollTo(0, 0);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $app.animate([
        { opacity: 0, transform: `translateX(${back ? -28 : 28}px)` },
        { opacity: 1, transform: 'none' },
      ], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
}

// A bottom sheet that slides up. Returns { el, close }.
function openSheet(...kids) {
  const box = h('div', { class: 'sheet-box', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'grabber' }), ...kids);
  const el = h('div', { class: 'sheet' }, box);
  const close = () => {
    el.classList.add('closing');
    setTimeout(() => el.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  document.body.appendChild(el);
  return { el, close };
}

let toastTimer;
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('duo.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('duo.' + k, JSON.stringify(v)); } catch {} },
};

// ---------- look ----------
// theme: 'auto' follows the phone's setting; 'light' or 'dark' fixes it.
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const pick = store.get('theme', 'auto');
  const dark = pick === 'dark' || (pick !== 'light' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#14121f' : '#f6f4fb');
}
darkQuery.addEventListener?.('change', applyTheme);
applyTheme();

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Keep the screen awake during play so the connection is not dropped.
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (S.mode !== 'none') keepAwake(true); });

// ---------- app state ----------
// mode: 'none' | 'local' | 'host' | 'guest'
const S = {
  mode: 'none',
  peer: null,
  names: ['Player 1', 'Player 2'],
  me: 0,
  match: null,      // local + host
  snap: null,       // guest: last snapshot from host
  revealedFor: null, // local secret games: whose hand is on screen
};

function myName() { return store.get('name', '') || 'Me'; }

function resetSession() {
  if (S.peer) { S.peer.close(); S.peer = null; }
  Object.assign(S, { mode: 'none', match: null, snap: null, me: 0, revealedFor: null });
  keepAwake(false);
}

// ---------- home ----------
let updateReady = false;
function restartIfUpdated() {
  if (!updateReady || S.mode !== 'none') return false;
  updateReady = false;
  location.reload();
  return true;
}

function Home() {
  resetSession();
  if (restartIfUpdated()) return;
  const name = h('input', {
    class: 'input', id: 'name', placeholder: 'Your name', maxlength: 16, autocomplete: 'off',
    value: store.get('name', ''),
    oninput: (e) => store.set('name', e.target.value.trim()),
  });
  const tip = isIOS() && !isStandalone()
    ? h('p', { class: 'tip' }, 'Tip: tap the Share button, then ', h('b', {}, 'Add to Home Screen'),
      ' to install. It then works with no internet.')
    : null;

  screen(
    h('header', { class: 'hero' },
      h('img', { class: 'logo', src: 'icons/icon.svg', alt: '' }),
      h('h1', {}, 'Duo Games'),
      h('p', { class: 'muted' }, 'Two players. No internet, no accounts.')),
    h('div', { class: 'shelf', 'aria-hidden': 'true' },
      ['connect4', 'spades', 'reversi', 'spectra', 'battleship'].map(getGame).filter(Boolean).map((g) => art(g, 'mini'))),
    h('p', { class: 'muted small center shelf-cap' }, `${GAMES.length} games inside, from Tic-Tac-Toe to Cribbage`),
    h('label', { class: 'field' }, h('span', {}, 'Your name'), name),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary big', onclick: TwoPhones },
        h('span', { class: 'btn-icon' }, '📲'), h('span', {}, 'Play on two phones')),
      h('button', { class: 'btn big', onclick: LocalSetup },
        h('span', { class: 'btn-icon' }, '🤝'), h('span', {}, 'Pass & play on this phone'))),
    tip,
    h('button', { class: 'btn ghost small', onclick: Help }, 'How does connecting work?'),
  );
}

function TwoPhones() {
  screen(
    topbar('Two phones', Home),
    h('p', { class: 'lead' }, 'Both phones need to be on the same Wi-Fi, or one phone turns on ',
      h('b', {}, 'Personal Hotspot'), ' and the other joins it. No internet is needed.'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary big', onclick: HostStart },
        h('span', { class: 'btn-icon' }, '①'), h('span', {}, 'Host a game', h('small', {}, 'Shows a code first'))),
      h('button', { class: 'btn big', onclick: JoinStart },
        h('span', { class: 'btn-icon' }, '②'), h('span', {}, 'Join a game', h('small', {}, 'Scans the host\'s code')))),
    h('p', { class: 'muted small' }, 'One person hosts, the other joins. It doesn\'t matter who.'),
  );
}

function Help() {
  screen(
    topbar('How it works', Home),
    h('ol', { class: 'steps' },
      h('li', {}, 'Put both phones on the same Wi-Fi. No Wi-Fi? Turn on Personal Hotspot on one iPhone (Settings → Personal Hotspot) and join it from the other. Mobile data is not used.'),
      h('li', {}, 'On one phone tap ', h('b', {}, 'Host a game'), '. A QR code appears.'),
      h('li', {}, 'On the other phone tap ', h('b', {}, 'Join a game'), ' and point the camera at that code. A reply code appears.'),
      h('li', {}, 'On the host phone tap ', h('b', {}, 'Scan reply'), ' and scan the reply code. You\'re connected.'),
      h('li', {}, 'Keep the app open on both phones while you play. If a phone locks or switches apps, the link drops and you pair again (takes a few seconds).')),
    h('p', { class: 'muted small' }, 'The phones talk directly to each other with WebRTC. Nothing goes through a server. ' +
      'If the camera can\'t be used, each step has a "Paste code" option so you can copy the code across instead.'),
  );
}

function topbar(title, back, right) {
  return h('div', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: back }, '‹') : h('span'),
    h('h2', {}, title),
    right || h('span'));
}

// ---------- pairing ----------
function codeBox(code, caption) {
  const canvas = h('canvas', { class: 'qr', 'aria-label': 'QR code' });
  try { drawQR(canvas, code); } catch (e) { console.error(e); }
  const copy = h('button', {
    class: 'btn ghost small',
    onclick: async () => {
      try { await navigator.clipboard.writeText(code); toast('Code copied'); }
      catch { prompt('Copy this code:', code); }
    },
  }, 'Copy code instead');
  return h('div', { class: 'codebox' }, h('p', { class: 'caption' }, caption), canvas, copy);
}

// Opens a camera scanner with a paste fallback. Calls onCode(text) once.
function scannerBox(prefix, onCode) {
  const video = h('video', { class: 'cam', playsinline: true, muted: true, autoplay: true });
  const msg = h('p', { class: 'muted small center' }, 'Starting camera…');
  let scan = null;
  let done = false;
  const finish = (text) => {
    if (done) return;
    done = true;
    scan && scan.stop();
    onCode(text.trim());
  };
  const start = () => {
    scan = scanQR(video, (t) => t.startsWith(prefix));
    msg.textContent = 'Point the camera at the code on the other phone.';
    scan.result.then(finish).catch((e) => {
      if (e.message === 'cancelled') return;
      msg.textContent = e.name === 'NotAllowedError'
        ? 'Camera permission was refused. Allow camera access in Settings, or paste the code below.'
        : (e.message || 'Camera could not start.') + ' You can paste the code below.';
    });
  };
  cleanup.push(() => scan && scan.stop());

  const area = h('textarea', { class: 'input code-input', rows: 3, placeholder: 'Paste code here' });
  const paste = h('details', { class: 'paste' },
    h('summary', {}, 'Paste code'),
    area,
    h('button', {
      class: 'btn small', onclick: () => {
        const v = area.value.trim();
        if (!v.startsWith(prefix)) return toast('That code is not the right one for this step.');
        finish(v);
      },
    }, 'Use code'));

  setTimeout(() => { if (!done) start(); }, 0);
  const box = h('div', { class: 'scanner' }, h('div', { class: 'cam-wrap' }, video, h('div', { class: 'cam-frame' })), msg, paste);
  box.stop = () => { done = true; scan && scan.stop(); };
  return box;
}

function wirePeer(peer) {
  peer.addEventListener('lost', () => {
    if (S.peer !== peer) return;
    S.peer = null;
    showLost('The connection to the other phone was lost.');
  });
  peer.addEventListener('message', (e) => {
    if (S.peer !== peer) return;
    (S.mode === 'host' ? onHostMessage : onGuestMessage)(e.detail);
  });
}

function showLost(text) {
  keepAwake(false);
  document.querySelector('.sheet.lost')?.remove();
  const sheet = h('div', { class: 'sheet lost' },
    h('div', { class: 'sheet-box' },
      h('h3', {}, 'Disconnected'),
      h('p', {}, text),
      h('p', { class: 'muted small' }, 'This happens if a phone locks, switches apps, or leaves the Wi-Fi. Pair again to keep playing.'),
      h('button', { class: 'btn primary', onclick: () => { sheet.remove(); TwoPhones(); } }, 'Pair again'),
      h('button', { class: 'btn ghost small', onclick: () => { sheet.remove(); Home(); } }, 'Home')));
  document.body.appendChild(sheet);
}

async function HostStart() {
  resetSession();
  const peer = new Peer('host');
  S.peer = peer; S.mode = 'host'; S.me = 0;
  S.names = [myName(), 'Guest'];
  wirePeer(peer);
  const body = h('div', { class: 'pair' }, h('div', { class: 'spinner' }), h('p', { class: 'center muted' }, 'Making a code… If asked, allow the camera. You\'ll use it to scan your partner\'s reply.'));
  screen(topbar('Host', TwoPhones), stepper(1), body);

  peer.addEventListener('open', () => {
    peer.send({ t: 'hello', name: myName() });
  }, { once: true });

  // Safari hides the phone's local IP address from WebRTC until the page has
  // camera access. We need the camera anyway (to scan the reply), so ask now:
  // a code with the real IP connects more reliably than an anonymised one.
  const cam = await navigator.mediaDevices?.getUserMedia({ video: true }).catch(() => null);
  let code;
  try { code = await peer.createOffer(); }
  catch (e) { body.replaceChildren(h('p', { class: 'error' }, 'Could not start: ' + e.message)); return; }
  finally { cam?.getTracks().forEach((t) => t.stop()); }
  if (S.peer !== peer) return;

  let scanner = null;
  const showScanner = () => {
    body.replaceChildren(
      h('p', { class: 'caption' }, 'Now scan the reply code on your partner\'s phone.'),
      scanner = scannerBox('DG', async (reply) => {
        body.replaceChildren(h('div', { class: 'spinner' }), h('p', { class: 'center muted' }, 'Connecting…'));
        try { await peer.acceptAnswer(reply); }
        catch (e) { toast(e.message); return showScanner(); }
        connectTimeout(peer, body, showScanner);
      }),
      h('button', { class: 'btn ghost small', onclick: showCode }, '‹ Show my code again'));
    $app.querySelector('.stepper')?.replaceWith(stepper(3));
  };
  const showCode = () => {
    scanner?.stop();
    body.replaceChildren(
      codeBox(code, 'On the other phone, tap Join a game and scan this code.'),
      h('button', { class: 'btn primary', onclick: showScanner }, 'They scanned it → Scan reply'));
    $app.querySelector('.stepper')?.replaceWith(stepper(1));
  };
  showCode();
}

function connectTimeout(peer, body, retry) {
  const timer = setTimeout(() => {
    if (S.peer !== peer || peer.open) return;
    body.replaceChildren(
      h('p', { class: 'error' }, 'The phones could not reach each other.'),
      h('ul', { class: 'small' },
        h('li', {}, 'Check both phones are on the same Wi-Fi or hotspot.'),
        h('li', {}, 'Some public or hotel Wi-Fi blocks phones from talking. Use Personal Hotspot instead.'),
        h('li', {}, 'Codes work once. Start again on both phones if needed.')),
      h('button', { class: 'btn primary', onclick: TwoPhones }, 'Start again'));
  }, 15000);
  cleanup.push(() => clearTimeout(timer));
}

function JoinStart() {
  resetSession();
  const peer = new Peer('guest');
  S.peer = peer; S.mode = 'guest'; S.me = 1;
  S.names = ['Host', myName()];
  wirePeer(peer);
  const body = h('div', { class: 'pair' });
  screen(topbar('Join', TwoPhones), stepper(2), body);

  peer.addEventListener('open', () => {
    peer.send({ t: 'hello', name: myName() });
  }, { once: true });

  const scan = () => body.replaceChildren(
    h('p', { class: 'caption' }, 'Scan the code on the host\'s phone.'),
    scannerBox('DG', async (offer) => {
      body.replaceChildren(h('div', { class: 'spinner' }), h('p', { class: 'center muted' }, 'Making a reply code…'));
      let reply;
      try { reply = await peer.acceptOffer(offer); }
      catch (e) { toast(e.message); return scan(); }
      if (S.peer !== peer) return;
      body.replaceChildren(
        codeBox(reply, 'Now the host taps Scan reply and scans this code.'),
        h('p', { class: 'center muted small' }, h('span', { class: 'dot-pulse' }), ' Waiting for the host…'));
      $app.querySelector('.stepper')?.replaceWith(stepper(3));
      connectTimeout(peer, body, scan);
    }));
  scan();
}

function stepper(n) {
  const labels = ['Host shows code', 'Guest scans & replies', 'Host scans reply'];
  return h('ol', { class: 'stepper' }, labels.map((l, i) =>
    h('li', { class: i + 1 < n ? 'done' : i + 1 === n ? 'now' : '' }, l)));
}

// ---------- network protocol ----------
// host -> guest: hello{name} | game{snap,names} | lobby | error{msg} | bye
// guest -> host: hello{name} | pick{gameId} | action{a} | rematch | lobby | bye
function onHostMessage(m) {
  switch (m.t) {
    case 'hello':
      S.names[1] = m.name || 'Guest';
      toast(`Connected to ${S.names[1]}`);
      sfx('connect');
      keepAwake(true);
      if (S.match) pushGame(); else Lobby();
      break;
    case 'pick': startGame(m.gameId, m.setupId, m.level, m.bestOf); break;
    case 'action': {
      if (!S.match) return;
      const err = S.match.act(S.match.humans[1], m.a);
      if (err) S.peer.send({ t: 'error', msg: err });
      else pushGame();
      break;
    }
    case 'rematch': if (S.match && !S.match.rematch()) pushGame(); break;
    case 'lobby': toLobby(); break;
    case 'bye': S.peer?.close(); S.peer = null; showLost(`${S.names[1]} left the game.`); break;
  }
}

function onGuestMessage(m) {
  switch (m.t) {
    case 'hello':
      S.names[0] = m.name || 'Host';
      toast(`Connected to ${S.names[0]}`);
      sfx('connect');
      keepAwake(true);
      Lobby();
      break;
    case 'game':
      S.names = [m.names[0], S.names[1]];
      S.snap = m.snap;
      GameScreen();
      break;
    case 'lobby': S.snap = null; Lobby(); break;
    case 'error': toast(m.msg); break;
    case 'bye': S.peer?.close(); S.peer = null; showLost(`${S.names[0]} left the game.`); break;
  }
}

// Host: send the guest their view, redraw ours. Local: redraw.
// Then let any computer players whose turn it is take it, one move at a time.
function pushGame() {
  if (S.mode === 'host') S.peer?.send({ t: 'game', snap: S.match.snapshot(S.match.humans[1]), names: S.names });
  GameScreen();
  scheduleBots();
}

let botTimer = null;
function scheduleBots() {
  clearTimeout(botTimer);
  const m = S.match;
  if (!m || !m.botTurn()) return;
  const delay = FAST_BOTS ? 20 : m.game.botDelay ? m.game.botDelay(m.state, m.level) : 800;
  botTimer = setTimeout(() => {
    if (S.match !== m) return;
    let moved;
    try { moved = m.botStep(); } catch (e) { console.error(e); toast('A computer player got stuck.'); return; }
    // Real-time games: nothing to play yet, so look again shortly.
    if (!moved) return scheduleBots();
    pushGame();
  }, delay);
}

function seatNames(snap) {
  const names = [];
  let b = 0;
  for (let seat = 0; seat < (snap.seats || 2); seat++) {
    const i = (snap.humans || [0, 1]).indexOf(seat);
    names.push(i >= 0 ? S.names[i] : BOT_NAMES[b++]);
  }
  return names;
}

// Seats played by the computer (both people may share one seat, as a team).
const botSeats = (x) => x.seats - new Set(x.humans).size;
const hasBots = (g) => (g.setups || []).some((x) => botSeats(x) > 0);
const LEVEL_IDS = LEVELS.map((l) => l.id);
const myLevel = () => (LEVEL_IDS.includes(store.get('level')) ? store.get('level') : 'normal');

// What each person last chose for a game, so its setup page opens the same way.
const gameOpts = (id) => store.get('opts.' + id, {});

function startGame(id, setupId, level, bestOf) {
  const game = getGame(id);
  if (!game) return;
  const setups = game.setups || [];
  level = LEVEL_IDS.includes(level) ? level : myLevel();
  bestOf = [3, 5].includes(bestOf) ? bestOf : 0;
  if (S.mode === 'guest') return S.peer.send({ t: 'pick', gameId: id, setupId, level, bestOf });
  S.match = new Match(game, setups.find((x) => x.id === setupId) || setups[0], Math.random, level, bestOf);
  S.revealedFor = null;
  pushGame();
}

// ---------- per-game setup page ----------
// A row of choices that look like one control. options: [{ id, label }].
function segmented(name, options, value, onPick) {
  const row = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
  const draw = (v) => row.replaceChildren(...options.map((o) => h('button', {
    class: `seg-opt ${o.id === v ? 'on' : ''}`, role: 'radio', 'aria-checked': String(o.id === v),
    onclick: () => { if (o.id !== v) { sfx('tap'); onPick(o.id); draw(o.id); } },
  }, o.label)));
  draw(value);
  return row;
}

function optionRow(title, sub, control) {
  return h('div', { class: 'opt-row' },
    h('div', { class: 'opt-head' }, h('b', {}, title), sub ? h('small', { class: 'muted' }, sub) : null),
    control);
}

function rulesBlock(game, open) {
  const rules = info(game).rules;
  if (!rules.length) return null;
  return h('details', { class: 'rules', open: open || null },
    h('summary', {}, h('span', {}, 'How to play'), h('i', { class: 'chev', 'aria-hidden': 'true' })),
    h('ol', {}, rules.map((r) => h('li', {}, r))));
}

function art(game, cls = '') {
  const meta = info(game);
  const e = h('div', { class: `art ${cls}` });
  e.style.setProperty('--t1', meta.tint[0]);
  e.style.setProperty('--t2', meta.tint[1]);
  e.innerHTML = meta.art;
  return e;
}

function GameSetup(id) {
  const game = getGame(id);
  if (!game) return Lobby();
  const meta = info(game);
  const setups = game.setups || [];
  const saved = gameOpts(id);
  const o = {
    setupId: setups.some((x) => x.id === saved.setupId) ? saved.setupId : setups[0]?.id,
    level: LEVEL_IDS.includes(saved.level) ? saved.level : myLevel(),
    bestOf: [0, 3, 5].includes(saved.bestOf) ? saved.bestOf : 0,
  };
  const save = () => store.set('opts.' + id, o);
  const net = S.mode !== 'local';

  const skillSlot = h('div');
  const drawSkill = () => {
    const x = setups.find((y) => y.id === o.setupId);
    skillSlot.replaceChildren(x && botSeats(x) > 0 && (x.fixedBot || game.fixedBot)
      ? optionRow('Computer player', x.fixedBot || game.fixedBot, '')
      : x && botSeats(x) > 0
      ? optionRow('Computer skill', LEVEL_HINT[o.level],
        segmented('Computer skill', LEVELS, o.level, (v) => { o.level = v; save(); drawSkill(); }))
      : '');
  };
  drawSkill();

  const who = setups.length > 1 ? optionRow('Who’s playing', null,
    h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'Who’s playing' }, setups.map((x) => {
      const b = h('button', {
        class: `choice ${x.id === o.setupId ? 'on' : ''}`, role: 'radio', 'aria-checked': String(x.id === o.setupId),
        onclick: () => {
          o.setupId = x.id; save(); sfx('tap');
          b.parentElement.querySelectorAll('.choice').forEach((c) => {
            const on = c === b; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on));
          });
          drawSkill();
        },
      }, h('i', { class: 'radio', 'aria-hidden': 'true' }), h('span', {}, h('b', {}, x.label), h('small', {}, x.detail)));
      return b;
    }))) : null;

  const matchSub = (n) => (n ? `First to ${Math.ceil(n / 2)} wins takes the match` : 'Keep a running score');
  const matchHint = h('small', { class: 'muted' }, matchSub(o.bestOf));
  const matchRow = h('div', { class: 'opt-row' },
    h('div', { class: 'opt-head' }, h('b', {}, 'Match'), matchHint),
    segmented('Match', [{ id: 0, label: 'Open play' }, { id: 3, label: 'Best of 3' }, { id: 5, label: 'Best of 5' }], o.bestOf,
      (v) => { o.bestOf = v; save(); matchHint.textContent = matchSub(v); }));

  const fav = favButton(id, 'fav-big');
  screen(
    topbar(game.name, Lobby, settingsButton()),
    h('div', { class: 'setup-hero' },
      art(game, 'big'),
      h('div', { class: 'hero-tags' },
        h('span', { class: 'chip-s' }, meta.cat === 'cards' ? '🃏 Card game' : '♟️ Board game'),
        meta.time ? h('span', { class: 'chip-s' }, `⏱ ${meta.time}`) : null,
        hasBots(game) ? h('span', { class: 'chip-s' }, '🤖 Computer players') : null),
      fav),
    h('p', { class: 'lead setup-blurb' }, game.blurb),
    h('div', { class: 'opts' }, who, skillSlot, matchRow),
    rulesBlock(game, !store.get('played', []).includes(id)),
    h('div', { class: 'start-bar' },
      h('button', {
        class: 'btn primary big start', onclick: () => {
          sfx('tap');
          rememberPlayed(id);
          startGame(id, o.setupId, o.level, o.bestOf);
        },
      }, `Start ${game.name}`),
      net ? h('p', { class: 'muted small center' }, 'Both phones switch to the game when you start.') : null),
  );
}

const LEVEL_HINT = {
  easy: 'Relaxed. Good for learning the game.',
  normal: 'Plays sensibly but makes mistakes.',
  hard: 'Plays well, using only what it can see.',
  superhard: 'Its strongest play. In many games it also learns from yours.',
};

function rememberPlayed(id) {
  store.set('recent', [id, ...store.get('recent', []).filter((x) => x !== id)].slice(0, 6));
  const played = store.get('played', []);
  if (!played.includes(id)) store.set('played', [...played, id]);
}

const isFav = (id) => store.get('favs', []).includes(id);
function favButton(id, cls = '') {
  const b = h('button', { class: `fav ${cls}` });
  const draw = () => {
    const on = isFav(id);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Remove from favourites' : 'Add to favourites');
    b.textContent = on ? '★' : '☆';
  };
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const favs = store.get('favs', []);
    store.set('favs', isFav(id) ? favs.filter((x) => x !== id) : [...favs, id]);
    sfx('tap');
    draw();
    b.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  });
  draw();
  return b;
}

// ---------- settings ----------
function settingsButton() {
  return h('button', { class: 'icon-btn gear', 'aria-label': 'Settings', onclick: Settings }, '⚙︎');
}

function Settings() {
  const theme = store.get('theme', 'auto');
  const { close } = openSheet(
    h('h3', {}, 'Settings'),
    h('div', { class: 'opts' },
      optionRow('Sound effects', null, soundToggle()),
      optionRow('Appearance', null, segmented('Appearance',
        [{ id: 'auto', label: 'Auto' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }], theme,
        (v) => { store.set('theme', v); applyTheme(); })),
      optionRow('Default computer skill', 'Used for games you haven’t set up yet',
        segmented('Default computer skill', LEVELS, myLevel(), (v) => store.set('level', v)))),
    h('button', { class: 'btn primary', onclick: () => close() }, 'Done'));
}

function toLobby() {
  if (S.mode === 'guest') return S.peer?.send({ t: 'lobby' });
  clearTimeout(botTimer);
  S.match = null;
  if (S.mode === 'host') S.peer?.send({ t: 'lobby' });
  Lobby();
}

// ---------- local (pass & play) ----------
function LocalSetup() {
  resetSession();
  const saved = store.get('localNames', ['', '']);
  const a = h('input', { class: 'input', maxlength: 16, placeholder: 'Player 1', value: saved[0] || store.get('name', '') });
  const b = h('input', { class: 'input', maxlength: 16, placeholder: 'Player 2', value: saved[1] });
  const go = () => {
    const names = [a.value.trim(), b.value.trim()];
    store.set('localNames', names);
    S.mode = 'local';
    S.names = [names[0] || 'Player 1', names[1] || 'Player 2'];
    keepAwake(true);
    Lobby();
  };
  screen(
    topbar('Pass & play', Home),
    h('p', { class: 'lead' }, 'One phone, passed between you. Card hands are hidden until the right person taps.'),
    h('label', { class: 'field' }, h('span', {}, 'Player 1'), a),
    h('label', { class: 'field' }, h('span', {}, 'Player 2'), b),
    h('button', { class: 'btn primary big', onclick: go }, 'Choose a game'));
}

// ---------- lobby ----------
function gameTile(g, small) {
  const meta = info(g);
  return h('div', { class: `game-tile ${small ? 'small' : ''}` },
    h('button', { class: 'tile-hit', 'aria-label': g.name, onclick: () => GameSetup(g.id) }),
    art(g),
    h('div', { class: 'tile-text' },
      h('b', {}, g.name),
      small ? null : h('small', {}, g.blurb),
      small ? null : h('span', { class: 'tile-tags' },
        meta.time ? h('span', {}, meta.time) : null,
        hasBots(g) ? h('span', {}, '🤖') : null)),
    small ? null : favButton(g.id));
}

function Lobby() {
  S.screenKey = null;
  S.prevView = null;
  document.querySelector('.sheet.lost')?.remove();
  const net = S.mode !== 'local';
  const leave = () => {
    if (net && !confirmLeave()) return;
    Home();
  };
  const partner = net ? S.names[1 - S.me] : null;
  const cat = store.get('cat', 'all');

  const grid = h('div', { class: 'games' });
  const recentBox = h('div');
  const drawGames = (c) => {
    const favs = store.get('favs', []);
    const list = GAMES.filter((g) => (c === 'fav' ? favs.includes(g.id) : inCategory(g, c)));
    // Favourites first, otherwise in the usual order.
    list.sort((a, b) => (favs.includes(b.id) ? 1 : 0) - (favs.includes(a.id) ? 1 : 0));
    grid.replaceChildren(...(list.length ? list.map((g) => gameTile(g))
      : [h('p', { class: 'muted center empty' }, 'Tap ☆ on a game to add it here.')]));
    const recent = store.get('recent', []).map(getGame).filter(Boolean).slice(0, 4);
    recentBox.replaceChildren(c === 'all' && recent.length > 1
      ? h('section', { class: 'recent' }, h('h3', { class: 'section' }, 'Recently played'),
        h('div', { class: 'recent-row' }, recent.map((g) => gameTile(g, true))))
      : '');
  };
  const chips = segmented('Game type',
    [...CATEGORIES, { id: 'fav', label: '★' }], cat, (c) => {
      store.set('cat', c);
      drawGames(c);
      grid.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    });
  chips.classList.add('chips');
  drawGames(cat);

  screen(
    topbar('Pick a game', leave, settingsButton()),
    net
      ? h('p', { class: 'pill ok' }, h('span', { class: 'dot' }), ` Playing with ${partner}`)
      : h('p', { class: 'pill' }, `${S.names[0]} vs ${S.names[1]}`),
    recentBox,
    chips,
    grid,
    net ? h('p', { class: 'muted small center' }, 'Either of you can pick. Both phones switch to the game.') : null,
  );
}

function soundToggle() {
  const b = h('button', { class: 'sound-toggle', 'aria-label': 'Sound effects', 'aria-pressed': String(soundOn()) });
  const draw = () => {
    b.setAttribute('aria-pressed', String(soundOn()));
    b.replaceChildren(h('span', { class: `switch ${soundOn() ? 'on' : ''}` }, h('i')));
  };
  b.addEventListener('click', () => { setSound(!soundOn()); draw(); sfx('tap'); });
  draw();
  return b;
}

function confirmLeave() {
  return window.confirm('Leave and disconnect from the other phone?');
}

// ---------- game screen ----------
// Which seat this screen shows. In pass & play it follows whichever person's
// turn it is; while a computer plays, it stays on the last person shown.
function localSeat(m) {
  const turn = m.state.turn;
  if (!m.isBot(turn) && m.state.winner === null) return turn;
  if (S.revealedFor !== null) return S.revealedFor;
  return m.humans.includes(turn) ? turn : m.humans[0];
}

function current() {
  if (S.mode === 'guest') return { snap: S.snap, me: S.snap?.me ?? 1 };
  const m = S.match;
  if (S.mode === 'host') return { snap: m.snapshot(m.humans[0]), me: m.humans[0] };
  const me = localSeat(m);
  return { snap: m.snapshot(me), me };
}

function sendAction(a) {
  if (S.mode === 'guest') return S.peer.send({ t: 'action', a });
  // Face-to-face games on one phone say which of the two people tapped.
  const asSeat = S.mode === 'local' && Number.isInteger(a?.as) && S.match.humans.includes(a.as) ? a.as : null;
  const actor = S.mode === 'host' ? S.match.humans[0] : asSeat ?? localSeat(S.match);
  const err = S.match.act(actor, a);
  if (err) return toast(err);
  pushGame();
}

function rematch() {
  if (S.mode === 'guest') return S.peer.send({ t: 'rematch' });
  const err = S.match.rematch();
  if (err) return toast(err);
  S.revealedFor = null;
  pushGame();
}

const isWinner = (w, seat) => (Array.isArray(w) ? w.includes(seat) : w === seat);

function GameScreen() {
  // Don't pull a card out from under someone's finger.
  if (deferWhileHeld(GameScreen)) return;
  const { snap, me } = current();
  if (!snap) return Lobby();
  const game = getGame(snap.gameId);
  const v = snap.view;
  const local = S.mode === 'local';
  const over = v.winner !== null;

  const names = seatNames(snap);
  const humans = snap.humans || [0, 1];
  const humanTurn = humans.includes(v.turn);

  // Pass & play with hidden cards: cover the screen until the next player is ready.
  if (local && game.secret && !over && S.revealedFor !== me) {
    return Curtain(names[me], () => { S.revealedFor = me; GameScreen(); });
  }
  if (local && over && S.revealedFor === null) S.revealedFor = me;

  let status = game.status(v, me, names);
  if (local) {
    status = over
      ? (v.winner === 'draw' ? "It's a draw!"
        : `${(Array.isArray(v.winner) ? v.winner : [v.winner]).map((x) => names[x]).join(' & ')} win${Array.isArray(v.winner) && v.winner.length > 1 ? '' : 's'}! 🎉`)
      : humanTurn && v.turn === me ? `${names[me]} · ${status}` : status;
  }
  const canAct = !over && (v.turn === me || (v.anyone === true && humans.includes(me)));

  const label = (i) => (!local && humans[i] === me ? 'You' : S.names[i]);
  const score = snap.team ? h('div', { class: 'score' },
    h('span', { class: `who p0 ${v.turn === humans[0] && !over ? 'active' : ''}` }, local ? S.names[0] : 'Us'),
    h('b', {}, `${snap.scores[0]} – ${snap.botWins}`),
    h('span', { class: `who p1 ${v.turn !== humans[0] && !over ? 'active' : ''}` }, names.find((_, s2) => !humans.includes(s2)) || '🤖'))
  : h('div', { class: 'score' },
    h('span', { class: `who p0 ${v.turn === humans[0] && !over ? 'active' : ''}` }, label(0)),
    h('b', {}, `${snap.scores[0]} – ${snap.scores[1]}`),
    h('span', { class: `who p1 ${v.turn === humans[1] && !over ? 'active' : ''}` }, label(1)));
  const botScore = snap.botWins && !snap.team ? h('p', { class: 'muted small center' }, `Computers have won ${snap.botWins}`) : null;

  const board = h('div', { class: 'board' });
  game.render(board, v, { me, names, send: sendAction, canAct, local });

  // Animate from the previous drawing of this same game, if that's what was on screen.
  const screenKey = `${snap.gameId}`;
  const before = S.screenKey === screenKey ? capture($app) : null;
  // The trick that was just won, and whether it is still on its way to the winner.
  const newTrick = board.querySelector('.trick-wrap[data-winner]');
  const oldTrick = before && $app.querySelector('.trick-wrap[data-winner]');
  const winnerSpot = (t) => { const w = Number(t.dataset.winner); return $app.querySelector(w === me ? '.spx-you, .pc-hand, .spx-hand' : `[data-o="seat-${w}"]`); };
  const sendOff = oldTrick && oldTrick.dataset.sig !== newTrick?.dataset.sig && trickAge(oldTrick.dataset.sig) < TRICK_MS
    ? leftovers([...oldTrick.querySelectorAll('.pc')]) : null;
  const prev = S.prevView;
  S.screenKey = screenKey;
  S.prevView = { v, me, round: snap.round, gameId: snap.gameId };

  const fixedBot = game.fixedBot || (game.setups || []).find((x) => x.id === snap.setupId)?.fixedBot;
  const withBots = !fixedBot && hasBots(game) && botSeats({ seats: snap.seats || 2, humans: snap.humans || [0, 1] }) > 0;
  const metaLine = h('p', { class: 'game-meta' },
    h('span', {}, `Round ${snap.round}`),
    snap.bestOf ? h('span', {}, `Best of ${snap.bestOf}`) : null,
    withBots ? h('span', {}, `🤖 ${LEVELS.find((l) => l.id === snap.level)?.label || ''}`) : null);

  // A best-of match that has just been decided gets its own result card.
  const mw = snap.matchWinner ?? null;
  let matchCard = null;
  if (over && mw !== null) {
    const humansWon = mw !== 'bot';
    const who = mw === 'bot' ? (names.find((_, s2) => !humans.includes(s2)) || 'The computer')
      : snap.team ? (local ? `${S.names[0]} & ${S.names[1]}` : 'You two') : label(mw);
    const youWon = humansWon && (snap.team || local || humans[mw] === me);
    const tally = snap.team ? `${snap.scores[0]}–${snap.botWins}` : `${snap.scores[0]}–${snap.scores[1]}`;
    matchCard = h('div', { class: `match-card ${youWon ? 'won' : ''}` },
      h('div', { class: 'trophy', 'aria-hidden': 'true' }, youWon ? '🏆' : mw === 'bot' ? '🤖' : '🏅'),
      h('h3', {}, `${who} ${who === 'You' || who === 'You two' || / & /.test(who) ? 'win' : 'wins'} the match`),
      h('p', { class: 'muted' }, `Best of ${snap.bestOf} · ${tally}`));
  }

  screen(
    topbar(game.name, toLobby, h('button', { class: 'icon-btn help', 'aria-label': 'How to play', onclick: () => showRules(game) }, '?')),
    score,
    botScore,
    metaLine,
    h('p', { class: `status ${over ? 'over' : canAct || local ? 'mine' : ''}` }, status),
    board,
    over ? h('div', { class: 'stack end-actions' },
      matchCard,
      h('button', { class: 'btn primary big', onclick: rematch }, matchCard ? 'New match' : 'Play again'),
      h('button', { class: 'btn ghost small', onclick: toLobby }, 'Choose another game')) : null,
  );
  const settled = newTrick && newTrick.dataset.sig === S.sweptSig; // drawn before, already gathering
  if (sendOff) sendOff(winnerSpot(oldTrick));
  // Before play(), so the cards are measured at rest and not in mid-air.
  if (newTrick) {
    S.sweptSig = newTrick.dataset.sig;
    sweep([...newTrick.querySelectorAll('.pc')], winnerSpot(newTrick), trickAge(S.sweptSig));
  }
  play($app, before, (e) => settled && newTrick.contains(e));

  // Sounds and celebrations, once per change.
  const fresh = !prev || prev.gameId !== snap.gameId || prev.round !== snap.round;
  const roundKey = `${snap.gameId}:${snap.round}`;
  if (over && S.endedKey !== roundKey) {
    S.endedKey = roundKey;
    const won = local ? (snap.humans || [0, 1]).some((x) => isWinner(v.winner, x)) : isWinner(v.winner, me);
    const cheer = () => {
      if (S.endedKey !== roundKey || S.screenKey !== screenKey) return;
      if (won) { celebrate(); sfx('win'); } else if (v.winner !== 'draw') sfx('lose'); else sfx('tap');
    };
    // Let the last trick or move land before the party.
    const wait = newTrick ? TRICK_MS : game.settleMs ? game.settleMs(v) : 0;
    if (wait) setTimeout(cheer, wait); else cheer();
  } else if (!over && !fresh && prev) {
    if (canAct && !(prev.v.turn === me && prev.me === me) && !local) sfx('turn');
    else sfx('card');
  }
}

function showRules(game) {
  const { close } = openSheet(
    h('h3', {}, game.name),
    rulesBlock(game, true) || h('p', { class: 'muted' }, game.blurb),
    h('button', { class: 'btn primary', onclick: () => close() }, 'Got it'));
}

function Curtain(name, onReady) {
  screen(h('div', { class: 'curtain' },
    h('div', { class: 'curtain-icon' }, '🙈'),
    h('h2', {}, `Pass to ${name}`),
    h('p', { class: 'muted' }, 'No peeking! Tap when only you can see the screen.'),
    h('button', { class: 'btn primary big', onclick: onReady }, `I'm ${name}, show my cards`),
    h('button', { class: 'btn ghost small', onclick: toLobby }, 'Back to games')));
}

function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < 40; i++) {
    const p = h('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.animationDelay = Math.random() * 0.5 + 's';
    p.style.animationDuration = 1.4 + Math.random() * 1.2 + 's';
    p.style.width = 6 + Math.random() * 8 + 'px';
    if (i % 3 === 0) p.style.borderRadius = '50%';
    p.style.background = ['#ff6f61', '#1fb5a8', '#f4b400', '#8e5bd6'][i % 4];
    c.appendChild(p);
  }
  document.body.appendChild(c);
  setTimeout(() => c.remove(), 3400);
}

// ---------- boot ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // A new version downloads in the background, then the page restarts into it.
  // Never during a game or while paired: that waits until you're back at Home.
  const sw = navigator.serviceWorker;
  const hadVersion = Boolean(sw.controller); // false on the very first visit
  sw.addEventListener('controllerchange', () => {
    if (!hadVersion) return;
    updateReady = true;
    restartIfUpdated();
  });
  sw.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // iPhones keep Home Screen apps open for days, so also look on every return.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {}); // offline is fine
    });
  }).catch((e) => console.warn('SW failed', e));
}
window.addEventListener('pagehide', () => S.peer?.close());

// Exposed for automated tests only.
window.__duo = { S, redraw: () => GameScreen() };

Home();
