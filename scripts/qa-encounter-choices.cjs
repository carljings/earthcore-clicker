// Isolated encounter QA. Only initial fixtures and reward randomness are controlled;
// native game clocks, calibration animation, and all actions use real browser input.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-10/round1/encounter-choices';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
fs.mkdirSync(output, { recursive: true });
const entry = path.join(output, 'fixture-entry.ts'), bundle = path.join(output, 'fixture-engine.cjs');
fs.writeFileSync(entry, ['state', 'content', 'math', 'simulation'].map(name => `export * from ${JSON.stringify(path.join(root, 'src/game', name))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${bundle}`], { stdio: 'pipe' });
const engine = require(bundle), results = [], pageErrors = [], consoleErrors = [], blockedRequests = [], loadedAssets = new Set();
function seed({ core = false, slots = 10, stacked = false } = {}) {
  const state = engine.createInitialState(); state.layerIndex = core ? engine.LAYERS.length : engine.LAYERS.length - 1;
  state.sealedCaches = 1; state.badges = engine.BADGES.map(badge => badge.id);
  if (!core) { state.activeEvent = '化石富集'; state.eventSeconds = 120; }
  for (const item of engine.TREASURES.slice(0, slots)) engine.storeTreasure(state, item);
  if (stacked) {
    const item = engine.TREASURES.find(item => item.minLayer === state.layerIndex && item.rarity === '普通');
    state.inventory[engine.TREASURES[0].id] = 0; engine.storeTreasure(state, item);
  }
  return state;
}
const rewardControl = seed({ core: true, slots: 0 });
engine.calibrateCache(rewardControl, 1, () => .56);
const calibrationItems = engine.TREASURES.filter(item => rewardControl.inventory[item.id] > 0).map(item => item.id);
assert.equal(calibrationItems.length, 2, 'Fixed .56 reward randomness must produce two different treasures for partial-bag coverage');
fs.writeFileSync(path.join(output, 'fixtures.json'), JSON.stringify({ randomSource: 'Constant Math.random = 0.56; native clocks and inputs', calibrationItems, full: seed(), core: seed({ core: true }), partialCore: seed({ core: true, slots: 9 }) }, null, 2));
let browser;
async function open(state, width) {
  const context = await browser.newContext({ viewport: { width, height: width < 920 ? 844 : 1000 }, hasTouch: width < 920 });
  await context.route('**/*', route => {
    const request = route.request();
    if (/\/app-api(?:\/|$)/.test(request.url()) || !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) { blockedRequests.push({ url: request.url(), method: request.method() }); return route.abort(); }
    return route.continue();
  });
  await context.addInitScript(state => {
    state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state));
    localStorage.setItem('earthcore-clicker-game-speed-v1', '1');
    for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
    Math.random = () => .56;
    window.__encounterCalibrationInput = [];
    document.addEventListener('click', event => {
      if (event.target.closest?.('[data-calibration-stop]')) window.__encounterCalibrationInput.push({ position: parseFloat(document.querySelector('.calibration-track i').style.left), trusted: event.isTrusted, pointerType: event.pointerType || 'keyboard' });
    }, true);
  }, state);
  const page = await context.newPage(); page.setDefaultTimeout(7000);
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.goto(base, { waitUntil: 'domcontentloaded' }); await page.locator('.drill-canvas').waitFor();
  const assets = await page.evaluate(() => [...document.querySelectorAll('script[src],link[rel="stylesheet"]')].map(node => node.src || node.href));
  for (const asset of assets) loadedAssets.add(asset);
  if (process.env.QA_EXPECT_JS) assert(assets.some(asset => asset.endsWith(process.env.QA_EXPECT_JS)), `Page did not load expected ${process.env.QA_EXPECT_JS}: ${assets.join(', ')}`);
  if (process.env.QA_EXPECT_CSS) assert(assets.some(asset => asset.endsWith(process.env.QA_EXPECT_CSS)), `Page did not load expected ${process.env.QA_EXPECT_CSS}: ${assets.join(', ')}`);
  return page;
}
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')));
const assets = state => ({ caches: state.sealedCaches, opened: state.runStats.cachesOpened, dirt: state.dirt, inventory: state.inventory });
const activate = (page, selector, width) => width < 920 ? page.locator(selector).tap() : page.locator(selector).click();
async function expand(page, selector, width) { if (!await page.locator(selector).evaluate(node => node.open)) await activate(page, `${selector} > summary`, width); }
async function calibrate(page, width, grade) {
  if (await page.locator('[data-completion-dismiss]').isVisible()) await activate(page, '[data-completion-dismiss]', width);
  await expand(page, '.cache-console', width); await activate(page, '[data-calibrate]', width);
  const stop = page.locator('[data-calibration-stop]'); await stop.scrollIntoViewIfNeeded();
  const box = await stop.boundingBox(); assert(box);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  assert(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[data-calibration-stop]')), point), 'Calibration stop is covered at the intended touch point');
  const range = grade === 'perfect' ? [43, 47] : grade === 'success' ? [29, 33] : [8, 12];
  await page.waitForFunction(([low, high]) => {
    const position = parseFloat(document.querySelector('.calibration-track i').style.left);
    const previous = window.__encounterLastNeedle; window.__encounterLastNeedle = position;
    return position >= low && position <= high && position > previous;
  }, range);
  const position = await page.locator('.calibration-track i').evaluate(node => parseFloat(node.style.left));
  // Precheck the actual hit target above, then send native touch without the
  // locator's additional stability wait shifting a time-sensitive lock.
  if (width < 920) await page.touchscreen.tap(point.x, point.y); else await page.keyboard.press('Enter');
  const actualInput = await page.evaluate(() => window.__encounterCalibrationInput.at(-1)); assert(actualInput?.trusted);
  const actualScore = Math.max(0, 1 - Math.abs(actualInput.position / 100 - .5) * 2);
  assert(grade === 'perfect' ? actualScore >= .85 : grade === 'success' ? actualScore >= .55 && actualScore < .85 : actualScore < .55, `Trusted input missed ${grade}: ${JSON.stringify(actualInput)}`);
  const receipt = await page.locator('.toast').innerText();
  assert.match(receipt, grade === 'perfect' ? /完美校准/ : grade === 'success' ? /校准成功/ : /校准偏移/, `Real calibration missed the intended ${grade} band at ${position}%`);
  return { position, actualInput, receipt, input: width < 920 ? 'Real tap on verified lock-button coordinates' : 'Real Enter on focused lock button' };
}
async function check(name, state, width, action) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  let page;
  try {
    page = await open(state, width); const evidence = await action(page);
    const screenshot = `${name}.png`; await page.screenshot({ path: path.join(output, screenshot), fullPage: true });
    results.push({ name, status: 'PASS', screenshot, evidence });
  } catch (error) {
    const screenshot = `failed-${name}.png`; await page?.screenshot({ path: path.join(output, screenshot), fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', error: error.stack || String(error), screenshot });
  } finally { await page?.context().close(); }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ base, browserVersion: browser.version(), loadedAssets: [...loadedAssets], randomSource: '.56 in isolated fixtures only', calibrationItems, results, pageErrors, consoleErrors, blockedRequests }, null, 2));
  console.log(`${results.at(-1).status} ${name}`);
}
(async () => {
  browser = await chromium.launch({ executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  for (const width of [1280, 390]) {
    await check(`secure-full-rejected-${width}`, seed(), width, async page => {
      await expand(page, '.event-line', width); const before = await saved(page);
      await activate(page, '[data-event-choice="secure"]', width); const after = await saved(page);
      assert.deepEqual(assets(after), assets(before)); assert.equal(after.activeEvent, before.activeEvent);
      assert(after.eventSeconds > 0 && after.eventSeconds <= before.eventSeconds, 'Rejected secure must preserve the naturally declining event, never refill it');
      assert(await page.locator('[data-event-choice="secure"]').isEnabled());
      return { before: assets(before), after: assets(after), event: after.activeEvent, seconds: [before.eventSeconds, after.eventSeconds], receipt: await page.locator('.toast').innerText() };
    });
    await check(`secure-full-existing-stack-${width}`, seed({ stacked: true }), width, async page => {
      await expand(page, '.event-line', width); const before = await saved(page);
      await activate(page, '[data-event-choice="secure"]', width); const after = await saved(page);
      const item = engine.TREASURES.find(item => item.minLayer === before.layerIndex && item.rarity === '普通');
      assert.equal(after.inventory[item.id], before.inventory[item.id] + 1); assert.equal(after.activeEvent, null);
      assert.equal(after.dirt, before.dirt); assert.equal(after.sealedCaches, before.sealedCaches);
      return { item: item.id, count: [before.inventory[item.id], after.inventory[item.id]], event: after.activeEvent };
    });
    await check(`core-full-perfect-retains-box-${width}`, seed({ core: true }), width, async page => {
      const before = await saved(page), input = await calibrate(page, width, 'perfect'), after = await saved(page);
      assert.deepEqual(assets(after), assets(before)); assert.deepEqual(after.boosts, before.boosts);
      return { ...input, before: assets(before), after: assets(after) };
    });
    await check(`continue-event-without-consuming-${width}`, seed(), width, async page => {
      await expand(page, '.event-line', width); const before = await saved(page);
      await activate(page, '[data-event-continue]', width); await page.waitForTimeout(200);
      assert(!await page.locator('.event-line').evaluate(node => node.open));
      assert(await page.locator('.drill-canvas').evaluate(node => node === document.activeElement));
      const currentCountdown = await page.locator('.event-countdown').textContent();
      await expand(page, '.event-line', width); assert(await page.locator('[data-event-choice="secure"]').isEnabled());
      const after = await saved(page); assert.equal(after.activeEvent, before.activeEvent); assert.deepEqual(assets(after), assets(before));
      assert(parseFloat(currentCountdown) > 0 && parseFloat(currentCountdown) <= Math.ceil(before.eventSeconds));
      return { event: before.activeEvent, countdown: currentCountdown, fieldFocused: true, assetsUnchanged: true };
    });
  }
  await check('core-full-success-retains-box-1280', seed({ core: true }), 1280, async page => {
    const before = await saved(page), input = await calibrate(page, 1280, 'success'), after = await saved(page);
    assert.deepEqual(assets(after), assets(before)); assert.deepEqual(after.boosts, before.boosts);
    return { ...input, before: assets(before), after: assets(after) };
  });
  await check('core-one-slot-perfect-1280', seed({ core: true, slots: 9 }), 1280, async page => {
    const before = await saved(page), input = await calibrate(page, 1280, 'perfect'), after = await saved(page);
    assert.equal(engine.getStats(after).inventoryCount - engine.getStats(before).inventoryCount, 1);
    assert.equal(engine.getStats(after).inventorySlotsUsed, 10); assert.equal(after.sealedCaches, before.sealedCaches - 1);
    assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened + 1); assert.deepEqual(after.boosts, before.boosts);
    assert.match(input.receipt, /1 件宝物未收入/); return { ...input, before: assets(before), after: assets(after), distinctRewardIds: calibrationItems };
  });
  await check('core-full-miss-still-refunds-390', seed({ core: true }), 390, async page => {
    const before = await saved(page), input = await calibrate(page, 390, 'miss'), after = await saved(page);
    assert.equal(after.dirt - before.dirt, Math.round(engine.getLayerDirt(before) * 8));
    assert.equal(after.sealedCaches, before.sealedCaches - 1); assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened + 1);
    assert.deepEqual(after.inventory, before.inventory); assert.deepEqual(after.boosts, before.boosts);
    return { ...input, dirtAdded: after.dirt - before.dirt, caches: [before.sealedCaches, after.sealedCaches] };
  });
  await check('pre-core-full-perfect-retains-useful-boosts-1280', seed(), 1280, async page => {
    const before = await saved(page), input = await calibrate(page, 1280, 'perfect'), after = await saved(page);
    assert.equal(after.sealedCaches, before.sealedCaches - 1); assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened + 1);
    assert.deepEqual(after.inventory, before.inventory); assert(after.boosts.damage > 89 && after.boosts.find > 89);
    return { ...input, boosts: after.boosts, caches: [before.sealedCaches, after.sealedCaches] };
  });
  await browser.close(); if (pageErrors.length || consoleErrors.length || results.some(result => result.status === 'FAIL')) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
