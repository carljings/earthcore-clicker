// Real UI QA in isolated saves. The initial fixtures and treasure randomness are
// controlled; game callbacks, clocks, discoveries, sales and navigation stay native.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-10/round2/routes';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
fs.mkdirSync(output, { recursive: true });
const entry = path.join(output, 'fixture-entry.ts'), bundle = path.join(output, 'fixture-engine.cjs');
fs.writeFileSync(entry, ['state', 'content', 'math', 'simulation'].map(name => `export * from ${JSON.stringify(path.join(root, 'src/game', name))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${bundle}`], { stdio: 'pipe' });
const engine = require(bundle), results = [], pageErrors = [], consoleErrors = [], blockedRequests = [], builds = new Set(), styles = new Set();
function collectionSeed(options = {}) {
  const state = engine.createInitialState(); state.layerIndex = options.core ? engine.LAYERS.length : 2;
  state.blockHealth = options.core ? 0 : engine.blockHealth(engine.LAYERS[state.layerIndex], 0);
  state.badges = engine.BADGES.map(item => item.id);
  for (const index of [0, 3, 6, 8, 12, 15]) engine.storeTreasure(state, engine.TREASURES[index]);
  state.sealedCaches = options.caches || 0;
  if (options.waiting) { state.layerIndex = 1; state.awaitingDescent = true; state.blockIndex = engine.LAYERS[1].blocks - 1; state.blockHealth = Math.ceil(engine.blockHealth(engine.LAYERS[1], state.blockIndex) * 1.25); }
  if (options.all) state.discoveries = engine.TREASURES.map(item => item.id);
  return state;
}
fs.writeFileSync(path.join(output, 'fixtures.json'), JSON.stringify({ collection: collectionSeed(), waiting: collectionSeed({ waiting: true }), coreCaches: collectionSeed({ core: true, caches: 1 }), coreNoCaches: collectionSeed({ core: true }), all: collectionSeed({ core: true, all: true }) }, null, 2));
let browser;
const activate = (page, selector, width) => width <= 920 ? page.locator(selector).tap() : page.locator(selector).click();
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')));
const stableAssets = state => ({ dirt: state.dirt, coreData: state.coreData, cores: state.coresReached, layer: state.layerIndex, waiting: state.awaitingDescent, caches: state.sealedCaches, opened: state.runStats.cachesOpened, purchases: state.runStats.purchases, inventory: state.inventory, discoveries: state.discoveries, equipped: state.equipped });
async function open(state, width) {
  const context = await browser.newContext({ viewport: { width, height: width <= 920 ? 844 : 1000 }, hasTouch: width <= 920 });
  await context.route('**/*', route => {
    const request = route.request();
    if (/\/app-api(?:\/|$)/.test(request.url()) || !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) { blockedRequests.push({ method: request.method(), url: request.url() }); return route.abort(); }
    return route.continue();
  });
  await context.addInitScript(state => {
    state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state));
    for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
    localStorage.setItem('earthcore-clicker-game-speed-v1', '1'); Math.random = () => .56;
  }, state);
  const page = await context.newPage(); page.setDefaultTimeout(7000);
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.goto(base, { waitUntil: 'domcontentloaded' }); await page.locator('.drill-canvas').waitFor();
  const build = await page.locator('script[type="module"][src]').getAttribute('src'); builds.add(build);
  if (process.env.QA_EXPECT_JS) assert(build.endsWith(process.env.QA_EXPECT_JS), `Expected ${process.env.QA_EXPECT_JS}, got ${build}`);
  const css = await page.locator('link[rel="stylesheet"]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))); for (const asset of css) styles.add(asset);
  if (process.env.QA_EXPECT_CSS) assert(css.some(asset => asset.endsWith(process.env.QA_EXPECT_CSS)), `Expected ${process.env.QA_EXPECT_CSS}, got ${css.join(', ')}`);
  return page;
}
async function archive(page, width) { await activate(page, '[data-store-tab="archive"]', width); }
async function expandProgress(page, width) { if (!await page.locator('.collection-progress').evaluate(node => node.open)) await activate(page, '.collection-progress > summary', width); }
async function assertLayers(page, state) {
  const rows = await page.locator('[data-collection-layer]').evaluateAll(nodes => nodes.map(node => ({ index: Number(node.dataset.collectionLayer), count: node.querySelector('span').textContent, complete: node.classList.contains('complete'), status: node.querySelector('small').textContent })));
  assert.equal(rows.length, engine.LAYERS.length);
  for (const row of rows) {
    const pool = engine.TREASURES.filter(item => item.minLayer === row.index), found = pool.filter(item => state.discoveries.includes(item.id)).length;
    assert.equal(row.count, `${found}/${pool.length}`); assert.equal(row.complete, found === pool.length);
  }
  return rows;
}
async function assertLoadout(page, expected) {
  assert.equal((await page.locator('[data-collection-count]').innerText()).replace(/\s/g, ''), `${expected.length}/3`);
  const slots = await page.locator('.collection-slot').evaluateAll(nodes => nodes.map(node => ({ empty: node.classList.contains('empty'), label: node.querySelector('b').textContent })));
  assert.equal(slots.length, 3); assert.equal(slots.filter(slot => slot.empty).length, 3 - expected.length);
  for (let index = 0; index < 3; index++) assert.equal(slots[index].label, index < expected.length ? engine.TREASURES.find(item => item.id === expected[index]).name : `空位 ${index + 1}`);
  return slots;
}
async function flushThroughVisibleExport(page, width) {
  await activate(page, '.save-button', width);
  if (!await page.locator('.migration-tools').evaluate(node => node.open)) await activate(page, '.migration-tools > summary', width);
  await activate(page, '[data-save-export]', width); const state = await saved(page);
  await activate(page, '.save-close', width); return state;
}
async function check(name, state, width, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  let page;
  try {
    page = await open(state, width); const evidence = await run(page), screenshot = `${name}.png`;
    await page.screenshot({ path: path.join(output, screenshot), fullPage: true }); results.push({ name, status: 'PASS', evidence, screenshot });
  } catch (error) {
    const screenshot = `failed-${name}.png`; await page?.screenshot({ path: path.join(output, screenshot), fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', error: error.stack || String(error), screenshot });
  } finally { await page?.context().close(); }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ base, browserVersion: browser.version(), builds: [...builds], styles: [...styles], boundary: 'Isolated initial saves, fixed Math.random .56, native input and game clocks. No real accounts or server writes.', results, pageErrors, consoleErrors, blockedRequests }, null, 2));
  console.log(`${results.at(-1).status} ${name}`);
}
(async () => {
  browser = await chromium.launch({ executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  for (const width of [1280, 390]) {
    await check(`layer-counts-folding-and-focus-${width}`, collectionSeed(), width, async page => {
      await archive(page, width); assert(!await page.locator('.collection-progress').evaluate(node => node.open));
      await expandProgress(page, width); const summary = page.locator('.collection-progress > summary'); await summary.focus();
      const node = await page.locator('.collection-progress').elementHandle(); const before = await saved(page), rows = await assertLayers(page, before);
      await page.waitForTimeout(700); assert(await node.evaluate(node => node === document.querySelector('.collection-progress') && node.open));
      assert(await summary.evaluate(node => node === document.activeElement));
      await page.keyboard.press('Enter'); assert(!await page.locator('.collection-progress').evaluate(node => node.open));
      await page.keyboard.press('Enter'); assert(await page.locator('.collection-progress').evaluate(node => node.open));
      return { rows, initialClosed: true, stableNode: true, focusPreserved: true };
    });
    await check(`loadout-zero-one-two-three-and-replace-${width}`, collectionSeed(), width, async page => {
      await archive(page, width); await expandProgress(page, width); const initial = await saved(page), ids = initial.discoveries.slice(0, 4), snapshots = [await assertLoadout(page, [])];
      for (let count = 1; count <= 3; count++) {
        const selector = `[data-collection-treasure="${ids[count - 1]}"]`; await activate(page, selector, width);
        assert.deepEqual((await saved(page)).equipped, ids.slice(0, count)); snapshots.push(await assertLoadout(page, ids.slice(0, count)));
        assert(await page.locator(selector).evaluate(node => node === document.activeElement)); assert(await page.locator('.collection-progress').evaluate(node => node.open));
      }
      await activate(page, `[data-collection-treasure="${ids[3]}"]`, width); assert.deepEqual((await saved(page)).equipped, ids.slice(1)); snapshots.push(await assertLoadout(page, ids.slice(1)));
      await activate(page, `[data-collection-treasure="${ids[2]}"]`, width); assert.deepEqual((await saved(page)).equipped, [ids[1], ids[3]]); snapshots.push(await assertLoadout(page, [ids[1], ids[3]]));
      return { ids, snapshots, expandedAfterEquipmentChanges: await page.locator('.collection-progress').evaluate(node => node.open) };
    });
    const discovery = collectionSeed({ caches: 1 }); discovery.discoveries = ['amber', 'fossil']; for (const id in discovery.inventory) discovery.inventory[id] = discovery.discoveries.includes(id) ? 1 : 0;
    await check(`new-discovery-and-sale-keep-collection-${width}`, discovery, width, async page => {
      await archive(page, width); await expandProgress(page, width); const before = await saved(page); await assertLayers(page, before);
      if (!await page.locator('.cache-console').evaluate(node => node.open)) await activate(page, '.cache-console > summary', width);
      await activate(page, '[data-cache="survey"]', width); const found = await saved(page), added = found.discoveries.filter(id => !before.discoveries.includes(id));
      assert.equal(added.length, 1); assert.equal(found.inventory[added[0]], 1); assert(await page.locator('.collection-progress').evaluate(node => node.open)); await assertLayers(page, found);
      await activate(page, width <= 920 ? '[data-mobile-tab="backpack"]' : '[data-store-tab="backpack"]', width);
      await activate(page, '.backpack-sell-all', width); const sold = await saved(page);
      assert.equal(engine.getStats(sold).inventoryCount, 0); assert(sold.dirt > found.dirt); assert.deepEqual(sold.discoveries, found.discoveries);
      await archive(page, width); assert(await page.locator('.collection-progress').evaluate(node => node.open)); const rows = await assertLayers(page, sold);
      assert(await page.locator(`[data-collection-treasure="${added[0]}"]`).isVisible()); return { added, rows, inventoryAfterSale: 0, discoveriesAfterSale: sold.discoveries };
    });
    for (const route of ['waiting', 'core-cache', 'core-research']) {
      const state = collectionSeed(route === 'waiting' ? { waiting: true } : { core: true, caches: route === 'core-cache' ? 1 : 0 });
      await check(`route-${route}-never-consumes-${width}`, state, width, async page => {
        await archive(page, width); await expandProgress(page, width); const before = await saved(page), label = await page.locator('[data-collection-route]').innerText();
        await activate(page, '[data-collection-route]', width); await page.waitForTimeout(150);
        if (route === 'waiting') { assert.match(label, /留在本层/); assert(await page.locator('.drill-canvas').evaluate(node => node === document.activeElement)); assert(await page.locator('.descend-button').isVisible()); }
        else if (route === 'core-cache') { assert.match(label, /宝箱/); assert(await page.locator('.cache-console').evaluate(node => node.open)); assert(await page.locator('.cache-console > summary').evaluate(node => node === document.activeElement)); }
        else { assert.match(label, /下一轮/); assert(await page.locator('.research-zone .store-heading').evaluate(node => node === document.activeElement)); assert(await page.locator('.prestige-button').isEnabled()); }
        const after = await flushThroughVisibleExport(page, width); assert.deepEqual(stableAssets(after), stableAssets(before));
        return { label, target: route, before: stableAssets(before), after: stableAssets(after), focusedBeforeExport: true };
      });
    }
    await check(`all-forty-two-stay-complete-${width}`, collectionSeed({ core: true, all: true }), width, async page => {
      await archive(page, width); await expandProgress(page, width); const rows = await assertLayers(page, await saved(page)), guidance = await page.locator('[data-collection-guidance]').innerText();
      assert.equal(await page.locator('[data-collection-treasure]').count(), 42); assert(rows.every(row => row.complete && row.status === '已集齐'));
      assert.match(guidance, /所有藏品已集齐/); assert(!/待发现|补齐|继续寻找/.test(guidance)); return { guidance, rows, candidates: 42 };
    });
  }
  await check('new-player-hint-needs-a-real-hit-320', engine.createInitialState(), 320, async page => {
    const label = page.locator('.scene-label'); assert(await label.isVisible()); assert.equal((await label.innerText()).trim(), '点工具挖土');
    const layout = await label.evaluate(node => {
      const text = [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim()), range = document.createRange(); range.selectNodeContents(text);
      const lines = [...range.getClientRects()].filter(rect => rect.width > 0), box = node.getBoundingClientRect();
      return { textWidth: node.scrollWidth, width: node.clientWidth, height: box.height, textLines: lines.length, textInside: lines.every(line => line.left >= box.left && line.right <= box.right) };
    });
    assert(layout.textWidth <= layout.width + 1 && layout.textInside); assert.equal(layout.textLines, 1, `Hint wraps: ${JSON.stringify(layout)}`);
    const canvas = page.locator('.drill-canvas'), box = await canvas.boundingBox(); assert(box);
    const empty = { x: box.x + box.width * .85, y: box.y + box.height * .25 };
    assert(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('drill-canvas'), empty));
    const before = await saved(page); await page.mouse.move(empty.x, empty.y); await page.waitForTimeout(150); assert(await label.isVisible());
    await page.touchscreen.tap(empty.x, empty.y); await page.waitForTimeout(200); assert(await label.isVisible());
    const afterEmpty = await flushThroughVisibleExport(page, 320); assert.deepEqual(stableAssets(afterEmpty), stableAssets(before)); assert.deepEqual(afterEmpty.terrain, before.terrain);
    await canvas.focus(); let reached = false;
    for (let step = 0; step < 12; step++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => Boolean(document.activeElement?.closest('.tool-access-list'))); if (reached) break; }
    assert(reached, 'Native Tab must reach a tool shortcut'); await page.keyboard.press('Enter');
    const afterHit = await saved(page); assert(afterHit.dirt > afterEmpty.dirt); assert.notDeepEqual(afterHit.terrain, afterEmpty.terrain); assert(await label.isHidden());
    await page.locator('.drill-instruction').focus(); await page.keyboard.down('Space'); await page.waitForTimeout(650); await page.keyboard.up('Space');
    const afterHold = await flushThroughVisibleExport(page, 320); assert(afterHold.dirt > afterHit.dirt); assert(await label.isHidden());
    return { layout, emptyPoint: empty, emptyDidNotChangeState: true, keyboardToolHit: true, dirt: [before.dirt, afterEmpty.dirt, afterHit.dirt, afterHold.dirt] };
  });
  const mature = engine.createInitialState(); mature.dirt = 1000; mature.runStats.blocksBroken = 1;
  await check('mature-player-has-no-hint-and-can-hold-390', mature, 390, async page => {
    assert(await page.locator('.scene-label').isHidden()); const before = await saved(page);
    await page.locator('.drill-instruction').focus(); await page.keyboard.down('Space'); await page.waitForTimeout(650); await page.keyboard.up('Space');
    const after = await flushThroughVisibleExport(page, 390); assert(after.dirt > before.dirt); assert(await page.locator('.scene-label').isHidden()); return { dirt: [before.dirt, after.dirt], heldSpace: true };
  });
  await browser.close(); if (pageErrors.length || consoleErrors.length || results.some(row => row.status === 'FAIL')) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
