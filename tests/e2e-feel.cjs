// How the Spades table feels: cards keep their shape in flight and never jump,
// tricks go all the way to the winner, and touches are not lost.
// Pass & play on one phone-sized screen. Needs `npm start` running.
const { chromium } = require('playwright');
const assert = require('node:assert');
const URL = process.env.URL || 'http://localhost:8080/';

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });
  await p.goto(URL);
  await p.click('text=Pass & play'); await p.click('text=Choose a game');
  await p.click('.tile-hit[aria-label="Spades"]'); await p.click('.start');
  await p.click('.curtain .btn.primary');

  // Put seat 0 on lead (or last to play) with a known hand.
  const HAND = ['D3', 'D8', 'D13', 'C2', 'C9', 'C14', 'H4', 'H6', 'H12', 'S3', 'S9', 'S13', 'S14'];
  const setUp = (hand, trick = []) => p.evaluate(([hand, trick]) => {
    const card = (id) => ({ id, s: id[0], r: Number(id.slice(1)) });
    const { S, redraw } = window.__duo;
    const used = new Set([...hand, ...trick]);
    const rest = [];
    for (const s of 'DCHS') for (let r = 2; r <= 14; r++) if (!used.has(s + r)) rest.push(card(s + r));
    const n = hand.length;
    const others = [1, 2, 3].map((_, i) => rest.slice(i * 13, i * 13 + (trick.length ? n - 1 : n)));
    Object.assign(S.match.state, {
      phase: 'play', turn: 0, bids: [3, 3, 3, 3], tricks: [0, 0, 0, 0], broken: true, lastTrick: null, winner: null,
      hands: [hand.map(card), ...others], trick: trick.map((id, i) => ({ seat: i + 1, card: card(id) })), played: [], voids: ['', '', '', ''],
    });
    S.match.setup.humans = [0, 0]; // computers play the other seats, so the screen is never covered
    S.revealedFor = 0;
    redraw();
  }, [hand, trick]);
  const spot = async (id) => { const r = await p.locator(`.spx-hand [data-id="${id}"]`).boundingBox(); return [r.x + 12, r.y + 55]; };
  const inHand = (id) => p.locator(`.spx-hand [data-id="${id}"]`).count();
  const settle = () => p.waitForTimeout(500);
  // Record a card's box on every frame for a while.
  const track = (sel, ms) => p.evaluate(([sel, ms]) => new Promise((done) => {
    const out = [], t0 = performance.now();
    const f = () => {
      const e = document.querySelector(sel);
      if (e) { const r = e.getBoundingClientRect(); out.push({ x: r.x + r.width / 2, y: r.y + r.height / 2, ratio: r.width / r.height }); }
      if (performance.now() - t0 < ms) requestAnimationFrame(f); else done(out);
    };
    f();
  }), [sel, ms]);
  // The end of a move should ease out, not snap into place.
  const lastStep = (path) => {
    const end = path[path.length - 1];
    const before = path.filter((q) => Math.hypot(q.x - end.x, q.y - end.y) > 0.5).pop();
    return before ? Math.hypot(before.x - end.x, before.y - end.y) : 0;
  };
  const touch = await ctx.newCDPSession(p);
  const finger = (type, at) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });

  // 1. Tap a card: it glides to the table. Then the computer's card flies in unstretched.
  await setUp(HAND); await settle();
  await p.touchscreen.tap(...await spot('D8'));
  assert.equal(await inHand('D8'), 0, 'tapped card is played');
  const mine = await track('.trick [data-id="D8"]', 600);
  assert.ok(lastStep(mine) < 6, `my card snapped ${lastStep(mine)}px at the end`);
  const bots = await track('.trick .at-left', 1400);
  assert.ok(bots.length > 5, 'computer card appeared');
  assert.ok(bots.every((q) => Math.abs(q.ratio - 50 / 72) < 0.03), 'computer card was stretched');
  console.log('cards glide and keep their shape ✓');

  // 2. Playable cards rise into place without a jump.
  await setUp(HAND); await settle();
  await p.evaluate(() => { window.__duo.S.match.state.turn = 1; window.__duo.redraw(); }); await settle();
  await p.evaluate(() => { window.__duo.S.match.state.turn = 0; window.__duo.redraw(); });
  const rise = await track('.spx-hand [data-id="D3"]', 500);
  assert.ok(rise[0].y - rise[rise.length - 1].y > 8 && lastStep(rise) < 3, `playable card jumped ${lastStep(rise)}px`);
  console.log('hand rises smoothly ✓');

  // 3. A redraw under the finger does not lose the touch.
  await setUp(HAND); await settle();
  await finger('touchStart', await spot('C9'));
  assert.equal(await p.locator('.press').getAttribute('data-id'), 'C9');
  await p.evaluate(() => window.__duo.redraw());
  assert.equal(await p.locator('.press').count(), 1, 'card still lifted');
  await finger('touchEnd');
  assert.equal(await inHand('C9'), 0, 'touch survived a redraw');

  // 4. Slide to change card; slide down off the hand to cancel.
  await setUp(HAND); await settle();
  await finger('touchStart', await spot('D3'));
  await finger('touchMove', await spot('H6'));
  assert.equal(await p.locator('.press').getAttribute('data-id'), 'H6');
  await finger('touchEnd');
  assert.equal(await inHand('H6'), 0); assert.equal(await inHand('D3'), 1);
  await setUp(HAND); await settle();
  await finger('touchStart', await spot('D3'));
  await finger('touchMove', [60, 830]);
  await finger('touchEnd');
  assert.equal(await p.locator('.spx-hand .pc').count(), 13, 'cancelled');
  // Cards that can't be played stay put.
  await setUp(HAND, ['D5', 'D6', 'D7']); await settle();
  await p.touchscreen.tap(...await spot('H6'));
  assert.equal(await p.locator('.spx-hand .pc').count(), 13, 'illegal card not played');
  console.log('touches: redraw, slide, cancel, illegal ✓');

  // 5. A won trick goes all the way to the winner and disappears.
  await p.touchscreen.tap(...await spot('D13'));
  await p.waitForTimeout(1350);
  const left = await p.evaluate(() => {
    const you = document.querySelector('.spx-you').getBoundingClientRect();
    return [...document.querySelectorAll('.trick .pc')].map((c) => {
      const r = c.getBoundingClientRect();
      return { o: Number(getComputedStyle(c).opacity), d: Math.hypot(r.x + r.width / 2 - you.x - you.width / 2, r.y + r.height / 2 - you.y - you.height / 2) };
    });
  });
  assert.equal(left.length, 4);
  assert.ok(left.every((c) => c.o === 0 && c.d < 3), 'cards left behind: ' + JSON.stringify(left));
  // Leading straight away sends the old trick off instead of dropping it.
  await setUp(HAND, ['D9', 'D6', 'D7']); await settle();
  await p.touchscreen.tap(...await spot('D13'));
  await p.waitForTimeout(400);
  await p.touchscreen.tap(...await spot('S14'));
  assert.equal(await p.locator('.ghosts .pc').count(), 4);
  await p.waitForTimeout(400);
  assert.equal(await p.locator('.ghosts').count(), 0);
  console.log('tricks reach the winner ✓');

  // 6. The last trick of a hand is seen before the result.
  await setUp(['D13'], ['D10', 'D6', 'D7']); await settle();
  await p.touchscreen.tap(...await spot('D13'));
  await p.waitForTimeout(500);
  assert.equal(await p.locator('.trick .pc').count(), 4);
  assert.equal(await p.locator('.after-trick').isVisible(), false);
  await p.waitForTimeout(1100);
  assert.equal(await p.locator('.after-trick').isVisible(), true);
  await p.click('text=Next hand');
  console.log('last trick, then the result ✓');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
