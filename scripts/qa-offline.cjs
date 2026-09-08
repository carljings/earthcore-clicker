const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { build } = require('esbuild');

const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-nine';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const saveKey = 'earthcore-clicker-save-v2', results = [], pageErrors = [];
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`));
let browser, engine;

function waitingSeed(maximum = false) {
  const seed = structuredClone(fixtures.live);
  Object.assign(seed, { dirt: 0, blockIndex: engine.LAYERS[0].blocks - 1, awaitingDescent: true, activeEvent: null, eventSeconds: 0 });
  seed.blockHealth = Math.ceil(engine.blockHealth(engine.LAYERS[0], seed.blockIndex, seed.runRules) * 1.25);
  seed.discoveries = engine.TREASURES.filter(item => item.minLayer === 0).map(item => item.id);
  seed.relicFragments = [engine.RELIC_FRAGMENTS[0].id]; seed.badges = engine.BADGES.map(badge => badge.id);
  for (const id of seed.discoveries) seed.inventory[id] = 1;
  if (maximum) {
    for (const item of engine.TOOLS) seed.tools[item.id] = item.maxLevel;
    for (const item of engine.WORKERS) seed.workers[item.id] = item.maxLevel;
    for (const item of engine.SKILLS) seed.skills[item.id] = item.maxLevel;
    for (const id of Object.keys(seed.research)) seed.research[id] = 100;
  }
  return seed;
}

function expectedWaitingIncome(seed, seconds) {
  const stats = engine.getStats(seed), health = Math.ceil(engine.blockHealth(engine.LAYERS[seed.layerIndex], seed.blockIndex, seed.runRules) * 1.25);
  const damage = stats.autoDamage * seconds, completed = Math.floor((damage + health - seed.blockHealth) / health), reward = engine.getBlockDirtReward(seed, stats);
  return { dirt: engine.getAutomaticMiningBaseIncome(seed, stats) * seconds + reward * .75 * damage / health + reward * .25 * completed, completed };
}

async function open(seed, offlineSeconds = 0, viewport = { width: 1280, height: 844 }) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width <= 920, isMobile: viewport.width <= 920 });
  await context.addInitScript(({ seed, offlineSeconds, origin, saveKey }) => {
    if (location.origin !== origin || localStorage.getItem(saveKey)) return;
    seed.lastSavedAt = Date.now() - offlineSeconds * 1000;
    localStorage.setItem(saveKey, JSON.stringify(seed));
    localStorage.setItem('earthcore-clicker-music-v1', 'false');
    localStorage.setItem('earthcore-clicker-sound-v1', 'false');
  }, { seed, offlineSeconds, origin: new URL(base).origin, saveKey });
  const page = await context.newPage(); page.setDefaultTimeout(5000);
  page.on('pageerror', error => pageErrors.push(error.message));
  const started = performance.now();
  await page.goto(base, { waitUntil: 'domcontentloaded' }); await page.locator('.drill-canvas').waitFor();
  return { context, page, started };
}

const readSave = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const launch = () => chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });

function assertOfflineCredit(before, after, earliest, latest) {
  const minimumSeconds = (earliest - before.lastSavedAt) / 1000, maximumSeconds = (latest - before.lastSavedAt) / 1000;
  const minimumDirt = expectedWaitingIncome(before, minimumSeconds).dirt, maximumDirt = expectedWaitingIncome(before, maximumSeconds).dirt;
  const credited = after.dirt - before.dirt;
  assert(credited >= minimumDirt - .0001 && credited <= maximumDirt + .0001, `Expected one ×1 credit in [${minimumDirt}, ${maximumDirt}], got ${credited}`);
  return { elapsedSeconds: [minimumSeconds, maximumSeconds], expectedDirt: [minimumDirt, maximumDirt], creditedDirt: credited };
}

async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  try { results.push({ name, status: 'PASS', ...await run() }); }
  catch (error) { results.push({ name, status: 'FAIL', error: error.message }); }
  finally { await Promise.all(browser.contexts().map(context => context.close())); }
  console.log(JSON.stringify(results.at(-1)));
}

(async () => {
  const bundled = path.join(output, 'offline-qa-engine.cjs');
  await build({ stdin: { contents: 'export * from "./src/game/content"; export * from "./src/game/math"; export * from "./src/game/mining-income";', resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', outfile: bundled });
  engine = require(bundled);
  browser = await launch();
  try {
    for (const hours of [2, 8]) await check(`${hours}h first-layer waiting income is not truncated`, async () => {
      const seed = waitingSeed(), expected = expectedWaitingIncome(seed, hours * 3600);
      assert(expected.completed > 10000, 'The fixture must exceed the old per-block guard');
      const { page } = await open(seed, hours * 3600), saved = await readSave(page);
      const tolerance = Math.max(.1, expected.dirt * .0001);
      assert(Math.abs(saved.dirt - expected.dirt) <= tolerance, `Expected ${expected.dirt}, got ${saved.dirt}`);
      assert.equal(saved.layerIndex, 0); assert(saved.awaitingDescent);
      const receipt = await page.locator('.toast').textContent(); assert(receipt.includes('按 ×1 结算'));
      if (hours === 8) assert(receipt.includes('8 小时上限'));
      await page.screenshot({ path: `${output}/offline-${hours}h.png` });
      return { expectedDirt: expected.dirt, actualDirt: saved.dirt, completedBlocks: saved.runStats.blocksBroken, receipt };
    });
    await check('UI-maximum 8h load keeps save and backpack responsive within 5s', async () => {
      const { page, started } = await open(waitingSeed(true), 8 * 3600);
      await page.locator('.save-button').click(); assert(await page.locator('.save-drawer').isVisible());
      await page.locator('.save-close').click(); await page.locator('[data-store-tab="backpack"]').click();
      assert(await page.locator('.backpack-panel').isVisible());
      const readyMs = performance.now() - started; assert(readyMs < 5000, `UI took ${readyMs.toFixed(0)}ms to respond`);
      await page.screenshot({ path: `${output}/offline-ui-maximum.png` });
      return { readyMs: Math.round(readyMs) };
    });
    await check('million-plus inventory and caches survive reload and migration code round-trip', async () => {
      const seed = structuredClone(fixtures.finish), item = engine.TREASURES[0].id;
      seed.badges = engine.BADGES.map(badge => badge.id); seed.inventory[item] = 1234567; seed.sealedCaches = 7654321;
      const { page } = await open(seed);
      const verify = async () => { const saved = await readSave(page); assert.equal(saved.inventory[item], seed.inventory[item]); assert.equal(saved.sealedCaches, seed.sealedCaches); };
      await verify(); await page.reload({ waitUntil: 'domcontentloaded' }); await page.locator('.drill-canvas').waitFor(); await verify();
      await page.locator('.save-button').click(); await page.locator('.migration-tools summary').click(); await page.locator('[data-save-export]').click();
      const code = await page.locator('.save-code').inputValue(); assert(code.length > 100);
      await page.locator('[data-save-import]').click(); await page.locator('[data-confirm-accept]').click();
      await page.waitForFunction(() => document.querySelector('.save-status').textContent.includes('存档已导入')); await verify();
      return { inventory: seed.inventory[item], caches: seed.sealedCaches, migrationCodeLength: code.length };
    });
    for (const [width, height] of [[1280, 844], [320, 568]]) await check(`large stack labels fit and retain exact accessible counts at ${width}px`, async () => {
      const seed = structuredClone(fixtures.finish), counts = [1234567, 1234567890123]; seed.badges = engine.BADGES.map(badge => badge.id);
      for (let index = 0; index < counts.length; index++) seed.inventory[engine.TREASURES[index].id] = counts[index];
      const { page } = await open(seed, 0, { width, height }), touch = width <= 920;
      const tab = page.locator(touch ? '[data-mobile-tab="backpack"]' : '[data-store-tab="backpack"]');
      if (touch) await tab.tap(); else await tab.click();
      const labels = [];
      for (let index = 0; index < counts.length; index++) {
        const slot = page.locator(`[data-treasure-id="${engine.TREASURES[index].id}"]`), count = counts[index];
        if (touch) await slot.tap(); else await slot.press('Enter');
        assert((await slot.getAttribute('aria-label')).includes(`${count}件`));
        assert((await page.locator('[data-treasure-info]').textContent()).includes(`拥有 ${count.toLocaleString('zh-CN')} 件`));
        const label = await slot.locator('b').evaluate(element => {
          const label = element.getBoundingClientRect(), slot = element.parentElement.getBoundingClientRect();
          return { text: element.textContent, width: label.width, slotWidth: slot.width, inside: label.left >= slot.left && label.right <= slot.right };
        });
        assert(label.inside, `Stack label ${label.text} exceeds its ${label.slotWidth}px cell`); labels.push(label);
      }
      await page.locator('.treasure-details').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${output}/offline-large-counts-${width}.png` });
      return { labels };
    });
  } finally { await browser.close(); }

  // Playwright 1.59.1 forces focus through its own CDP session. Disable only
  // that emulation so real tab activation emits visibilitychange in Chromium.
  // document.hidden, browser timers and application lifecycle handlers stay native.
  const { CRSession } = require(path.join(path.dirname(require.resolve('playwright-core')), 'lib/server/chromium/crConnection.js'));
  const originalSend = CRSession.prototype.send;
  CRSession.prototype.send = function (method, params) {
    return originalSend.call(this, method, method === 'Emulation.setFocusEmulationEnabled' ? { enabled: false } : params);
  };
  try {
    browser = await launch();
    await check('real 11s background preserves departure save and credits x1 once after returning at x4', async () => {
      const { context, page } = await open(waitingSeed());
      await page.locator('button[data-game-speed="4"]').click();
      const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
      await page.waitForFunction(() => document.hidden, undefined, { polling: 50 });
      const departed = await readSave(page);
      await wait(11000);
      assert.equal(await page.evaluate(() => document.visibilityState), 'hidden');
      assert.deepEqual(await readSave(page), departed, 'Background autosave must not move the departure timestamp or state');
      const earliest = Date.now(); await page.bringToFront(); await page.waitForFunction(() => !document.hidden, undefined, { polling: 50 });
      const latest = Date.now(), returned = await readSave(page), credit = assertOfflineCredit(departed, returned, earliest, latest);
      assert(credit.elapsedSeconds[0] >= 11); assert.equal(await page.locator('button[data-game-speed="4"]').getAttribute('aria-pressed'), 'true');
      const receipt = await page.locator('.toast').textContent(); assert(receipt.includes('离线作业') && receipt.includes('按 ×1 结算'));
      await page.bringToFront(); await wait(250);
      assert.deepEqual(await readSave(page), returned, 'Repeated focus must not settle the same absence again');
      await page.screenshot({ path: `${output}/offline-real-background-return.png` });
      return { ...credit, receipt, departureTimestamp: departed.lastSavedAt, backgroundAutosaveUnchanged: true };
    });
    await check('closing a truly hidden page preserves its absence for reopening', async () => {
      const { context, page } = await open(waitingSeed()), other = await context.newPage();
      const empty = new URL('qa-lifecycle-empty', base).href;
      await other.route(empty, route => route.fulfill({ contentType: 'text/html', body: '<title>Isolated lifecycle observer</title>' }));
      await other.goto(empty); await other.bringToFront();
      await page.waitForFunction(() => document.hidden, undefined, { polling: 50 });
      const departed = await readSave(page); await wait(3000);
      const closed = page.waitForEvent('close'); await page.close({ runBeforeUnload: true }); await closed;
      assert.equal((await readSave(other)).lastSavedAt, departed.lastSavedAt, 'Closing while hidden must retain the departure timestamp');
      await wait(2000); other.on('pageerror', error => pageErrors.push(error.message));
      const earliest = Date.now(); await other.goto(base, { waitUntil: 'domcontentloaded' });
      // Bootstrap awaits the tab lock, so DOMContentLoaded can precede loadGame.
      await other.locator('.drill-canvas').waitFor(); const latest = Date.now();
      const reopened = await readSave(other), credit = assertOfflineCredit(departed, reopened, earliest, latest);
      assert(credit.elapsedSeconds[0] >= 5);
      const receipt = await other.locator('.toast').textContent(); assert(receipt.includes('按 ×1 结算'));
      await other.screenshot({ path: `${output}/offline-background-close-reopen.png` });
      return { ...credit, receipt };
    });
  } finally { try { await browser?.close(); } finally { CRSession.prototype.send = originalSend; } }
  fs.writeFileSync(`${output}/offline-browser-results.json`, JSON.stringify({ results, pageErrors }, null, 2));
  if (pageErrors.length || results.some(result => result.status === 'FAIL')) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
