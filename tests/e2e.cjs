// End-to-end: two separate browsers pair over WebRTC using the paste-code
// fallback, then play a round of each game. Run with a server on :8080:
//   npm start   (in another terminal)
//   node tests/e2e.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS || require('os').tmpdir();
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];

(async () => {
  const bA = await chromium.launch({ args });
  const bB = await chromium.launch({ args });
  const mk = async (b, name) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', permissions: ['camera', 'clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(name, 'PAGE ERROR', e.message));
    p.on('console', (m) => m.type() === 'error' && console.log(name, 'console', m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto(URL);
    await p.fill('#name', name);
    return p;
  };
  const host = await mk(bA, 'Asha');
  const guest = await mk(bB, 'Ravi');

  await host.click('text=Play on two phones');
  await host.click('text=Host a game');
  await host.waitForSelector('canvas.qr');
  await host.click('text=Copy code instead');
  const offer = await host.evaluate(() => navigator.clipboard.readText());
  console.log('offer code length', offer.length);

  await guest.click('text=Play on two phones');
  await guest.click('text=Join a game');
  await guest.click('summary:has-text("Paste code")');
  await guest.fill('textarea', offer);
  await guest.click('text=Use code');
  await guest.waitForSelector('canvas.qr');
  await guest.click('text=Copy code instead');
  const answer = await guest.evaluate(() => navigator.clipboard.readText());
  console.log('answer code length', answer.length);

  await host.click('text=Scan reply');
  await host.click('summary:has-text("Paste code")');
  await host.fill('textarea', answer);
  await host.click('text=Use code');

  await host.waitForSelector('text=Playing with Ravi', { timeout: 15000 });
  await guest.waitForSelector('text=Playing with Asha', { timeout: 15000 });
  console.log('paired ✓');
  await host.screenshot({ path: SHOTS + '/lobby.png' });

  // Guest picks tic-tac-toe; both switch.
  await guest.click('.tile-hit[aria-label="Tic-Tac-Toe"]');
  await guest.screenshot({ path: SHOTS + '/setup.png' });
  await guest.click('.start');
  await host.waitForSelector('.ttt');
  await guest.waitForSelector('.ttt');
  const cell = (p, i) => p.locator('.ttt-cell').nth(i).click();
  const moves = [[host, 0], [guest, 3], [host, 1], [guest, 4], [host, 2]];
  for (const [p, i] of moves) {
    await p.waitForSelector(`.ttt-cell:nth-child(${i + 1}):not([disabled])`);
    await cell(p, i);
  }
  await host.waitForSelector('text=You win');
  await guest.waitForSelector('text=Asha wins');
  console.log('tic-tac-toe ✓', await guest.textContent('.score b'));
  await guest.screenshot({ path: SHOTS + '/ttt-guest.png' });

  // Rematch from guest; guest starts round 2.
  await guest.click('text=Play again');
  await guest.waitForSelector('text=Round 2');
  await guest.waitForSelector('.ttt-cell:not([disabled])');
  console.log('rematch ✓');

  // Back to lobby, host picks Spectra.
  await host.click('text=‹');
  await guest.waitForSelector('text=Pick a game');
  await host.click('.tile-hit[aria-label="Spectra"]');
  await host.click('.choice:has-text("Us two")');
  await host.click('.start');
  await host.waitForSelector('.spx-hand');
  await guest.waitForSelector('.spx-hand');
  const handA = await host.locator('.spx-hand .card').count();
  const handB = await guest.locator('.spx-hand .card').count();
  const oppSeenByB = await guest.locator('.sp-fan .card.back').count();
  console.log('spectra hands', handA, handB, 'guest sees backs', oppSeenByB);
  await host.screenshot({ path: SHOTS + '/spectra-host.png' });

  // Play automatically until someone wins.
  for (let i = 0; i < 400; i++) {
    let done = false;
    for (const p of [host, guest]) {
      if (await p.locator('text=Play again').count()) { done = true; break; }
      const ok = p.locator('.spx-hand .card.ok');
      if (await ok.count()) {
        await ok.first().click({ position: { x: 10, y: 30 } });
        if (await p.locator('.swatch').count()) await p.locator('.swatch').first().click();
        await p.waitForTimeout(40);
        continue;
      }
      if (await p.locator('text=Keep it & pass').count()) { await p.click('text=Keep it & pass'); await p.waitForTimeout(40); continue; }
      const deck = p.locator('.deck:not([disabled])');
      if (await deck.count()) { await deck.click(); await p.waitForTimeout(40); }
    }
    if (done) break;
  }
  await host.waitForSelector('text=Play again', { timeout: 5000 });
  console.log('spectra finished ✓', await host.textContent('.status'), '|', await guest.textContent('.status'));
  await guest.screenshot({ path: SHOTS + '/spectra-end.png' });

  // Disconnect: close guest browser, host should notice.
  await bB.close();
  await host.waitForSelector('text=Disconnected', { timeout: 15000 });
  console.log('disconnect detected ✓');
  await bA.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
