// Sugar Trail in the real app: two phones pair and finish a Classic game, then
// one phone plays Pick a card, and each seating against the computer.
// Needs `npm start` running. SHOTS=dir saves screenshots.
const { chromium } = require('playwright');
const assert = require('node:assert');
const URL = process.env.URL || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS;

(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const errors = [];
  const phone = async (scheme = 'light', url = URL, height = 844) => {
    const ctx = await b.newContext({ viewport: { width: 390, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: scheme, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    await p.goto(url);
    return p;
  };
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
  const pos = (p) => p.evaluate(() => { const { S } = window.__duo; return (S.match ? S.match.state : S.snap.view).pos.join(); });
  const open = async (p, setup, shotName) => {
    await p.click('.tile-hit[aria-label="Sugar Trail"]');
    await p.click(`.choice:has-text("${setup}")`);
    if (shotName) await shot(p, shotName);
    await p.click('.start');
    await p.waitForSelector('.st-board svg');
  };
  const pass = async (scheme, url, height) => {
    const p = await phone(scheme, url, height);
    await p.click('text=Pass & play'); await p.click('text=Choose a game');
    return p;
  };

  const twoPhones = async () => {
    const [h, g] = await Promise.all([phone(), phone('dark')]);
    for (const p of [h, g]) await p.evaluate(() => { window.__codes = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__codes.push(t); } }, configurable: true }); });
    await h.fill('#name', 'Ana'); await g.fill('#name', 'Ben');
    await h.click('text=Play on two phones'); await h.click('text=Host a game');
    await h.click('text=Copy code instead');
    const offer = await h.evaluate(() => window.__codes[0]);
    await g.click('text=Play on two phones'); await g.click('text=Join a game');
    const paste = async (p, code) => { await p.click('summary:has-text("Paste code")'); await p.fill('.code-input', code); await p.click('text=Use code'); };
    await paste(g, offer);
    await g.click('text=Copy code instead');
    const reply = await g.evaluate(() => window.__codes[0]);
    await h.click('text=Scan reply'); await paste(h, reply);
    await h.waitForSelector('.tile-hit'); await g.waitForSelector('.tile-hit');
    await open(h, 'Classic: us two');
    await g.waitForSelector('.st-board svg');
    for (let n = 0; n < 200; n++) {
      const turn = await h.evaluate(() => { const s = window.__duo.S.match.state; return s.winner === null ? s.turn : -1; });
      if (turn < 0) break;
      const p = turn ? g : h, no = await h.evaluate(() => window.__duo.S.match.state.moveNo);
      await p.click('.st-card.back.go');
      for (const q of [h, g]) await q.waitForFunction((no) => { const { S } = window.__duo; return (S.match ? S.match.state : S.snap.view).moveNo > no; }, no);
      assert.equal(await pos(h), await pos(g), 'both phones agree');
      if (n === 9) { await h.waitForTimeout(3500); await shot(h, 'two-phones-host'); await shot(g, 'two-phones-guest'); }
    }
    for (const p of [h, g]) await p.waitForSelector('text=Play again');
    await h.waitForTimeout(3000); await shot(h, 'finish');
    await g.click('text=Play again');
    await h.waitForFunction(() => window.__duo.S.match.state.moveNo === 0);
  };

  const pickACard = async () => {
    const p = await pass('light');
    await open(p, 'Pick a card: us two', 'setup');
    // The piece walks: it starts from its old place and ends on the new one.
    const at = () => p.evaluate(() => { const r = document.querySelector('.st-pawn.p0').getBoundingClientRect(); return [r.x, r.y]; });
    const start = await at();
    await p.click('.st-hand .st-card >> nth=0');
    const early = await at();
    assert.ok(Math.hypot(early[0] - start[0], early[1] - start[1]) < 25, 'starts from the old square');
    await p.waitForTimeout(4000);
    const end = await at();
    assert.ok(Math.hypot(end[0] - start[0], end[1] - start[1]) > 10, 'and ends on the new one');
    await shot(p, 'pick');
    for (let n = 0; n < 200 && !(await p.$('text=Play again')); n++) await p.click('.st-hand .st-card >> nth=0');
    await p.waitForSelector('text=Play again');
  };

  const computer = async (setup) => {
    const p = await pass('dark', URL + '?fast');
    await open(p, setup, setup.startsWith('Classic') ? 'setup-computer' : null);
    for (let n = 0; n < 300 && !(await p.$('text=Play again')); n++) {
      await p.click('.st-card.go', { timeout: 1000 }).catch(() => {});
    }
    await p.waitForSelector('text=Play again');
  };

  // Small iPhone: board and controls fit on one screen without sideways scrolling.
  const small = async () => {
    const p = await pass('light', URL, 667);
    await open(p, 'Pick a card: us two');
    await p.waitForTimeout(500);
    await shot(p, 'small');
    const card = await p.locator('.st-hand .st-card').first().boundingBox();
    assert.ok(card.y + card.height <= 667, 'cards are on screen without scrolling');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  };

  await Promise.all([twoPhones(), pickACard(), computer('Classic: us vs the computer'), computer('Pick a card: us vs the computer'), small()]);
  assert.deepEqual(errors, []);
  console.log('Sugar Trail: all good');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
