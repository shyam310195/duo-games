// Offline support: every file the app needs is cached on first visit.
// Bump VERSION whenever any file changes so phones pick up the update.
const VERSION = 'duo-v13';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './css/games.css',
  './css/ui.css',
  './js/catalog.js',
  './css/games2.css',
  './js/games/yacht.js',
  './js/games/backgammon.js',
  './js/games/dominoes.js',
  './js/games/go.js',
  './js/games/morris.js',
  './js/games/hex.js',
  './css/games3.css',
  './js/games/holdem.js',
  './js/games/blackjack.js',
  './js/games/wordduel.js',
  './js/games/words5.js',
  './js/games/hangman.js',
  './js/games/gofish.js',
  './js/games/cheat.js',
  './css/sugartrail.css',
  './js/games/sugartrail.js',
  './js/app.js',
  './js/match.js',
  './js/anim.js',
  './js/press.js',
  './js/sound.js',
  './js/net/peer.js',
  './js/net/signal.js',
  './js/net/qr.js',
  './js/games/index.js',
  './js/games/cardtable.js',
  './js/games/ultimate.js',
  './js/games/gomoku.js',
  './js/games/connect4.js',
  './js/games/reversi.js',
  './js/games/dots.js',
  './js/games/mancala.js',
  './js/games/battleship.js',
  './js/games/gin.js',
  './js/games/crazy8.js',
  './js/games/cribbage.js',
  './js/games/war.js',
  './js/games/speed.js',
  './js/ai/memory.js',
  './js/ai/book.js',
  './js/ai/search.js',
  './js/ai/setups.js',
  './js/ai/cardsuper.js',
  './js/ai/spectrabot.js',
  './js/games/tictactoe.js',
  './js/games/spectra.js',
  './js/games/cards.js',
  './js/games/spades.js',
  './js/games/hearts.js',
  './js/games/rummy.js',
  './js/games/table.js',
  './vendor/qrcode.mjs',
  './vendor/jsQR.js',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// Bumped with the board games and newer card games (kept separate from
// VERSION so it merges cleanly with other changes).
const GAMES_BUILD = 'g1';
const CACHE = VERSION + GAMES_BUILD;

// 'reload' skips the browser's own cache, which could mix old files into a new version.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache first (works offline); refresh the cache in the background when online.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (hit) { e.waitUntil(fresh); return hit; }
      const res = await fresh;
      if (res) return res;
      if (req.mode === 'navigate') return cache.match('./index.html');
      return new Response('Offline', { status: 503 });
    }),
  );
});
