// Headless playtest: phone upright, phone sideways, desktop. Screenshots go to playtest-output/.
// NODE_PATH must point at playwright-core (see CLAUDE.md), then: node tools/playtest.js
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'playtest-output');
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((q, r) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : path.normalize(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }).end(fs.readFileSync(f));
});
let failed = 0;

async function part(browser, name, opts) {
  const check = (what, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what} ${extra}`); if (!ok) failed++; };
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Never post anything to the real backend from a test.
  await page.route('**/rest/v1/{scores,feedback,saves}**', r => r.request().method() === 'GET' ? r.continue() : r.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(() => document.fonts.ready);
  const shot = n => page.screenshot({ path: path.join(out, `${name}-${n}.png`) });
  const tap = s => opts.hasTouch ? page.tap(s) : page.click(s);
  const step = n => page.evaluate(n => { for (let i = 0; i < n; i++) crab.update(1 / 60); crab.draw(); }, n);
  const untilHuman = () => page.evaluate(() => { for (let i = 0; i < 9000 && crab.app === 'playing' && !(crab.game.state === 'aim' && crab.game.turnTeam === 0); i++) crab.update(1 / 60); crab.draw(); return crab.app; });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#controls button, #hud button')].every(b => { const r = b.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height >= 44); }));

  await page.waitForTimeout(400);
  await shot('1-menu');
  check('menu has one flag', await page.locator('[data-arcade-suggest], .arcade-flag').count() === 1);
  await tap('[data-action=settings]');
  await tap('[data-set=sound]');
  check('sound setting saves', await page.evaluate(() => JSON.parse(localStorage['crabclash-settings']).sound === false));
  await tap('[data-set=sound]');
  await shot('2-settings');
  await tap('[data-action=back]');

  await tap('[data-action=cpu]');
  await page.evaluate(() => { crab.manual = true; });
  await step(90);
  check('playing, controls fit', await fits());
  await shot('3-turn');

  // Aim with a real drag, then check it pointed that way.
  const box = { x: opts.viewport.width * .4, y: opts.viewport.height * .5 };
  if (opts.hasTouch) {
    const cdp = await ctx.newCDPSession(page), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await send('touchStart', [box]);
    for (let i = 1; i <= 5; i++) await send('touchMove', [{ x: box.x + i * 16, y: box.y - i * 16 }]);
    await send('touchEnd', []);
  } else { await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(box.x + 80, box.y - 80, { steps: 5 }); await page.mouse.up(); }
  const a = await page.evaluate(() => crab.aim);
  check('drag aims up and right', Math.abs(a.angle + Math.PI / 4) < .1 && a.power > .4, JSON.stringify(a));

  // Walk by holding the button.
  const x0 = await page.evaluate(() => crab.game.active.x);
  await page.dispatchEvent('#left', 'pointerdown'); await step(25); await page.dispatchEvent('#left', 'pointerup');
  const x1 = await page.evaluate(() => crab.game.active.x);
  await step(20);
  const x2 = await page.evaluate(() => crab.game.active.x);
  check('walk button moves, then stops', x1 !== x0 && Math.abs(x2 - x1) < 8, `${x0} ${x1} ${x2}`);

  await tap('#map'); await step(60); await shot('4-map'); await tap('#map');
  await tap('#weapon'); await shot('5-weapons');
  await tap('[data-weapon=mango]');
  check('weapon picked', await page.evaluate(() => crab.weapon === 'mango'));
  await step(60);
  await tap('#fire');
  check('fire button fires', await page.evaluate(() => crab.game.state === 'flight'));
  await step(40); await shot('6-flight');
  await untilHuman(); await step(30);

  // Pause, resume, two-tap quit guard.
  await tap('#pauseBtn');
  const turns = await page.evaluate(() => crab.game.turns);
  await step(200);
  check('paused holds still', await page.evaluate(() => crab.app === 'paused') && turns === await page.evaluate(() => crab.game.turns));
  await shot('7-pause');
  await tap('[data-action=resume]');
  check('resumes', await page.evaluate(() => crab.app === 'playing'));

  // The strike: tap to target.
  await tap('#weapon'); await tap('[data-weapon=breadfruit]'); await step(60);
  if (opts.hasTouch) await page.touchscreen.tap(opts.viewport.width * .7, opts.viewport.height * .5); else await page.mouse.click(opts.viewport.width * .7, opts.viewport.height * .5);
  check('tap sets the strike spot', await page.evaluate(() => crab.aim.tx > 700), await page.evaluate(() => String(crab.aim.tx)));
  await shot('8-strike');
  await tap('#fire'); await step(75); await shot('9-rain');

  // Play the rest with the game's own best shot until it's over.
  for (let i = 0; i < 60 && await untilHuman() === 'playing'; i++) {
    await page.evaluate(() => { const g = crab.game, s = g.bestShot(); g.fire(s.key, s.angle, s.power, s.tx); });
    await step(5);
    if (i === 1) await shot('10-battle');
  }
  check('match ends', await page.evaluate(() => crab.app === 'over'), `turns ${await page.evaluate(() => crab.game.turns)}`);
  await page.waitForSelector('[data-action=again]', { timeout: 5000 });
  const won = await page.evaluate(() => crab.game.winner === 0);
  check('win saves the best score', !won || await page.evaluate(() => JSON.parse(localStorage['crabclash-best']).normal > 500), `won ${won}`);
  await shot('11-over');

  await tap('[data-action=menu]');
  await tap('[data-action=board]'); await page.waitForTimeout(1500); await shot('12-board');
  await tap('[data-action=back]');
  await tap('[data-action=two]'); await step(60);
  await page.evaluate(() => { crab.game.fire('coconut', -1.2, .5); });
  await page.evaluate(() => { for (let i = 0; i < 2000 && !(crab.game.state === 'aim' && crab.game.turns === 2); i++) crab.update(1 / 60); crab.draw(); });
  await step(60);
  check('two players: blue can fire', !await page.isDisabled('#fire') && await page.evaluate(() => crab.game.turnTeam === 1));
  await shot('13-two');
  await page.goBack();
  check('Back button pauses', await page.evaluate(() => crab.app === 'paused'));
  await tap('[data-action=quit]');
  check('leaving takes two taps', await page.evaluate(() => crab.app === 'paused'));
  await tap('[data-action=quit]');
  check('back at the menu', await page.evaluate(() => crab.app === 'menu'));
  check('no page errors', !errors.length, errors.join(' | '));

  // Real time: how smooth is a CPU turn?
  await page.evaluate(() => { crab.manual = false; });
  await tap('[data-action=daily]');
  const gaps = await page.evaluate(() => new Promise(done => { const g = []; let l = performance.now(); (function f() { const n = performance.now(); g.push(n - l); l = n; g.length < 90 ? requestAnimationFrame(f) : done(g.sort((a, b) => a - b)); })(); }));
  console.log(`     [${name}] frame gap median ${gaps[45].toFixed(1)} ms, worst ${gaps[89].toFixed(0)} ms; daily seed ${await page.evaluate(() => crab.game.seed)}`);
  await ctx.close();
}

server.listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch();
  const parts = [['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
    ['sideways', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
    ['desktop', { viewport: { width: 1280, height: 720 } }]];
  for (const r of await Promise.allSettled(parts.map(([n, o]) => part(browser, n, o)))) if (r.status === 'rejected') { failed++; console.log('FAIL', r.reason.message); }
  await browser.close(); server.close();
  console.log(failed ? failed + ' failed' : 'all good');
  process.exit(failed ? 1 : 0);
});
