// End-to-end for the card games with computer players: two browsers pair,
// then play a whole game of Spades (partners), Hearts and Rummy (+2 computers).
// Also plays Rummy and Hearts in pass & play on one phone. Needs `npm start` running.
const { chromium } = require('playwright');
const URL = (process.env.URL || 'http://localhost:8080/') + '?fast';
const SHOTS = process.env.SHOTS || require('os').tmpdir();
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];

async function page(b, name) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', permissions: ['camera', 'clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { console.log(name, 'PAGE ERROR', e.message); process.exitCode = 1; });
  p.on('console', (m) => m.type() === 'error' && console.log(name, 'console', m.text()));
  p.on('dialog', (d) => d.accept());
  await p.goto(URL);
  await p.fill('#name', name);
  return p;
}

async function pair(host, guest) {
  await host.click('text=Play on two phones'); await host.click('text=Host a game');
  await host.waitForSelector('canvas.qr'); await host.click('text=Copy code instead');
  const offer = await host.evaluate(() => navigator.clipboard.readText());
  await guest.click('text=Play on two phones'); await guest.click('text=Join a game');
  await guest.click('summary:has-text("Paste code")'); await guest.fill('textarea', offer); await guest.click('text=Use code');
  await guest.waitForSelector('canvas.qr'); await guest.click('text=Copy code instead');
  const answer = await guest.evaluate(() => navigator.clipboard.readText());
  await host.click('text=Scan reply'); await host.click('summary:has-text("Paste code")');
  await host.fill('textarea', answer); await host.click('text=Use code');
  await host.waitForSelector('text=Playing with', { timeout: 15000 });
  await guest.waitForSelector('text=Playing with', { timeout: 15000 });
}

// One move for whichever visible control applies. Returns true if it did something.
async function step(p) {
  const click = async (sel) => { const l = p.locator(sel); if (await l.count()) { await l.first().click({ timeout: 2000 }).catch(() => {}); return true; } return false; };
  if (await p.locator('.curtain').count()) return click('.curtain .btn.primary');
  if (await p.locator('.spx-bid').count()) { await click('.spx-bid:text-is("3")'); return click('.spx-go'); }
  if (await click('button:has-text("Next hand")')) return true;
  // Hearts pass: select 3 then pass
  const passBtn = p.locator('button:has-text("Pass ")');
  if (await passBtn.count()) {
    const n = Number((await passBtn.textContent()).match(/(\d)\/3/)[1]);
    if (n < 3) { await p.locator('.spx-hand .pc:not(.sel)').first().click({ position: { x: 10, y: 60 }, timeout: 2000 }).catch(() => {}); return true; }
    return click('button:has-text("Pass 3/3")');
  }
  // Rummy
  if (await p.locator('.rm-piles .pc.ok').count()) return click('.rm-stock.ok');
  if (await p.locator('.rm-bar').count()) {
    if (!(await p.locator('.spx-hand .pc.sel').count())) {
      const c = p.locator('.spx-hand .pc:not([disabled])');
      if (await c.count()) { await c.first().click({ position: { x: 10, y: 60 }, timeout: 2000 }).catch(() => {}); return true; }
      return false;
    }
    return click('.rm-bar .spx-go:has-text("Discard"):not([disabled])');
  }
  const spx = p.locator('.spx-hand .pc.ok');
  if (await spx.count()) { await spx.first().click({ position: { x: 10, y: 60 }, timeout: 2000 }).catch(() => {}); return true; }
  return click('.pc-hand .pc.ok');
}

// Open a game's setup page from the game list.
const pick = (p, name) => p.click(`.tile-hit[aria-label="${name}"]`);

async function playOut(pages, label, limit = 4000) {
  for (let i = 0; i < limit; i++) {
    if (await pages[0].locator('text=Play again').count()) return;
    let did = false;
    for (const p of pages) did = (await step(p)) || did;
    if (!did) await pages[0].waitForTimeout(25);
  }
  throw new Error(label + ' did not finish');
}

(async () => {
  const bA = await chromium.launch({ args });
  const bB = await chromium.launch({ args });
  const host = await page(bA, 'Asha');
  const guest = await page(bB, 'Ravi');
  await pair(host, guest);
  console.log('paired ✓');

  // Spades, partners, with the guest choosing Hard computer players
  await pick(guest, 'Spades');
  await guest.click('.choice:has-text("Partners")');
  await guest.click('.seg-opt:text-is("Hard")');
  await guest.click('.start');
  await host.waitForSelector('.spx'); await guest.waitForSelector('.spx');
  await host.waitForSelector('.game-meta:has-text("Hard")');
  console.log('level Hard shown on both phones ✓');
  await host.waitForTimeout(300);
  await host.screenshot({ path: SHOTS + '/spades-host.png' });
  await playOut([host, guest], 'spades');
  console.log('spades ✓', await host.textContent('.status'), '|', await guest.textContent('.status'), '|', await host.textContent('.score b'));
  await host.screenshot({ path: SHOTS + '/spades-end.png' });

  // Hearts
  await host.click('text=Choose another game');
  await guest.waitForSelector('text=Pick a game');
  await pick(host, 'Hearts'); await host.click('.start');
  await guest.waitForSelector('.spx-hand');
  await guest.screenshot({ path: SHOTS + '/hearts-guest.png' });
  await playOut([host, guest], 'hearts');
  console.log('hearts ✓', await host.textContent('.status'), '|', await guest.textContent('.status'));

  // Rummy with 2 computers
  await guest.click('text=Choose another game');
  await host.waitForSelector('text=Pick a game');
  await pick(host, 'Rummy');
  await host.click('.choice:has-text("Us + 2 computers")'); await host.click('.start');
  await guest.waitForSelector('.rummy');
  await playOut([host, guest], 'rummy');
  console.log('rummy ✓', await host.textContent('.status'), '|', await guest.textContent('.status'));
  await guest.screenshot({ path: SHOTS + '/rummy-end.png' });
  await bA.close(); await bB.close();

  // Pass & play rummy with one computer (our scripted people never meld, so the computer goes out)
  const b = await chromium.launch();
  const p = await page(b, 'Asha');
  await p.click('text=Pass & play'); await p.click('text=Choose a game');
  await pick(p, 'Rummy'); await p.click('.choice:has-text("Us + 1 computer")'); await p.click('.start');
  await p.waitForSelector('.curtain');
  await p.click('.curtain .btn.primary');
  await p.screenshot({ path: SHOTS + '/rummy-local.png' });
  await playOut([p], 'local rummy');
  console.log('pass & play rummy ✓', await p.textContent('.status'));
  // Pass & play hearts (curtains between the two people)
  await p.click('text=Choose another game'); await pick(p, 'Hearts'); await p.click('.start');
  await playOut([p], 'local hearts');
  console.log('pass & play hearts ✓', await p.textContent('.status'));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
