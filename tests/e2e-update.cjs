// An installed copy picks up a new version by itself: on the first screen at
// once, but never in the middle of a game. Starts its own little server.
const { chromium } = require('playwright');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

let release = 1; // publishing = a new VERSION and a new page title
const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0].replace(/\/$/, '/index.html');
  const file = path.join(ROOT, name);
  if (!fs.existsSync(file)) { res.writeHead(404).end(); return; }
  let body = fs.readFileSync(file);
  if (name === '/sw.js') body = String(body).replace(/const VERSION = '.*'/, `const VERSION = 'test-${release}'`);
  if (name === '/index.html') body = String(body).replace(/<title>.*<\/title>/, `<title>Release ${release}</title>`);
  // Like GitHub Pages: browsers may reuse files for ten minutes.
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body);
});

(async () => {
  await new Promise((ok) => server.listen(0, ok));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  let loads = 0;
  p.on('load', () => loads++);
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await p.waitForTimeout(500);
  assert.equal(loads, 1, 'the first visit does not restart');
  await p.reload();
  const comeBack = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const title = (n) => p.waitForFunction((n) => document.title === `Release ${n}`, n, { timeout: 15000 });

  release = 2;
  await comeBack();
  await title(2);
  await p.waitForTimeout(500);
  assert.equal(loads, 3, 'restarts once, not in a loop');
  console.log('updates itself on the first screen ✓');

  await p.click('text=Pass & play'); await p.click('text=Choose a game');
  await p.click('.tile-hit[aria-label="Tic-Tac-Toe"]'); await p.click('.start');
  await p.waitForSelector('.ttt');
  release = 3;
  await comeBack();
  await p.waitForFunction(async () => (await caches.keys()).join().startsWith('test-3'), null, { timeout: 15000 });
  await p.waitForTimeout(800);
  assert.ok(await p.$('.ttt'), 'the game stays on screen');
  assert.equal(loads, 3);
  await p.click('[aria-label="Back"]'); await p.waitForSelector('.tile-hit');
  await p.click('[aria-label="Back"]');
  await title(3);
  console.log('waits until the game is over ✓');

  server.close(); server.closeAllConnections();
  await p.reload();
  await title(3);
  await p.click('text=Pass & play'); await p.click('text=Choose a game');
  await p.waitForSelector('.tile-hit[aria-label="Sugar Trail"]');
  console.log('still opens offline ✓');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
