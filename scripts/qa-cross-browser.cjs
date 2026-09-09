const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium, webkit, firefox } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-95/cross';
const fixtures = JSON.parse(fs.readFileSync(`${process.env.QA_FIXTURES || '/tmp/earthcore-qa-nine'}/fixtures.json`, 'utf8'));
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const requested = (process.env.QA_ENGINES || 'chrome,webkit,firefox').split(','), results = [], pageErrors = [], consoleErrors = [];
fs.mkdirSync(output, { recursive: true });
let browser, engine, browserVersion, activeCase, currentBuild;
const saved = page => page.evaluate(() => { document.querySelector('[data-save-export]').click(); return JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')); });
const snapshot = () => fs.writeFileSync(`${output}/results.json`, JSON.stringify({ base, results, pageErrors, consoleErrors }, null, 2));
const selected = page => page.locator('[data-treasure-name]').textContent();
function bagSeed() { const seed = structuredClone(fixtures.inventory); seed.dirt = 1000000; seed.badges = [...fixtures.finish.badges]; return seed; }

async function open(seed = null, { width = 1280, height = 844, touch = false, legacy = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, ...(engine === 'firefox' ? {} : { isMobile: touch }) });
  await context.addInitScript(({ seed, legacy }) => {
    localStorage.setItem('earthcore-clicker-music-v1', 'false'); localStorage.setItem('earthcore-clicker-sound-v1', 'false');
    const key = legacy ? 'earthcore-clicker-save-v1' : 'earthcore-clicker-save-v2';
    if (seed && !localStorage.getItem(key) && !localStorage.getItem('earthcore-clicker-save-v2')) { seed.lastSavedAt = Date.now(); localStorage.setItem(key, JSON.stringify(seed)); }
  }, { seed, legacy });
  const page = await context.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', error => pageErrors.push({ engine, test: activeCase, message: error.message }));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push({ engine, test: activeCase, message: message.text() }); });
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  await page.evaluate(() => document.fonts.ready); currentBuild = await page.locator('script[type="module"]').getAttribute('src');
  return page;
}

async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  activeCase = name; const started = Date.now(), errorStart = pageErrors.length;
  try {
    const evidence = await run(); assert.equal(pageErrors.length, errorStart, 'No browser runtime exceptions');
    results.push({ engine, browserVersion, name, build: currentBuild, status: 'PASS', seconds: (Date.now() - started) / 1000, evidence });
  } catch (error) {
    const page = browser.contexts().at(-1)?.pages().at(-1), image = `${engine}-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}-failure.png`;
    if (page) await page.screenshot({ path: `${output}/${image}`, fullPage: true }).catch(() => {});
    results.push({ engine, browserVersion, name, build: currentBuild, status: 'FAIL', seconds: (Date.now() - started) / 1000, error: error.message, screenshot: image });
  } finally { await Promise.all(browser.contexts().map(context => context.close())); snapshot(); }
  console.log(JSON.stringify(results.at(-1)));
}

async function tab(page, name, touch = false) {
  const control = page.locator(touch ? `[data-mobile-tab="${name}"]` : `[data-store-tab="${name}"]`);
  if (touch) await control.tap(); else await control.click();
}

async function migrationPanel(page) {
  await page.locator('.save-button').click();
  const details = page.locator('.migration-tools'); if (!await details.evaluate(element => element.open)) await details.locator('summary').click();
}

async function explicitSale(page, touch = false) {
  const item = fixtures.catalog.treasures[4], other = fixtures.catalog.treasures[1], before = await saved(page);
  const slot = page.locator(`[data-treasure-id="${item.id}"]`);
  if (touch) await slot.tap(); else { await slot.focus(); await slot.press('Enter'); }
  assert.deepEqual((await saved(page)).inventory, before.inventory, 'Selecting by touch or keyboard must not sell');
  assert.equal(await selected(page), item.name);
  if (!touch) { await page.locator(`[data-treasure-id="${other.id}"]`).hover(); assert.equal(await selected(page), item.name, 'Moving the pointer must not replace the selected sale target'); }
  const sell = page.locator('[data-sell-one]'); await sell.scrollIntoViewIfNeeded();
  const placement = await sell.evaluate(element => {
    const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { rect: box.toJSON(), innerHeight, scrollY, hit: hit?.outerHTML.slice(0, 250), reachable: box.top >= 0 && box.bottom <= innerHeight && element.contains(hit), dock: document.querySelector('.mobile-dock').getBoundingClientRect().toJSON() };
  });
  assert(placement.reachable, `Explicit sale button must be visible and receive pointer input: ${JSON.stringify(placement)}`);
  if (touch) await sell.tap(); else { await sell.focus(); await sell.press('Enter'); }
  const after = await saved(page);
  assert.equal(after.inventory[item.id], before.inventory[item.id] - 1); assert.equal(after.inventory[other.id], before.inventory[other.id]); assert(after.dirt > before.dirt);
  return { id: item.id, selectedBeforeSale: true, sold: 1, preservedOther: other.id };
}

async function skillInteraction(page, touch = false, drag = false) {
  await tab(page, 'skills', touch); const viewport = page.locator('.skill-map-viewport'), canvas = page.locator('.skill-map-canvas');
  await viewport.waitFor();
  // Activation initializes the transform on the next animation frame.
  await page.waitForFunction(() => Boolean(document.querySelector('.skill-map-canvas').style.transform));
  const beforeZoom = await canvas.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
  if (touch) await page.locator('[data-skill-zoom-in]').tap(); else await page.locator('[data-skill-zoom-in]').click();
  const zoomed = await canvas.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a); assert(zoomed > beforeZoom, `Zoom button changes the map scale: ${beforeZoom} -> ${zoomed}`);
  if (drag) {
    const point = await viewport.evaluate(element => {
      const box = element.getBoundingClientRect();
      for (const x of [.8, .5, .2]) for (const y of [.8, .5, .2]) {
        const p = { x: box.x + box.width * x, y: box.y + box.height * y }, target = document.elementFromPoint(p.x, p.y);
        if (target?.closest('.skill-map-viewport') && !target.closest('button')) return p;
      }
      return null;
    });
    assert(point, 'A visible map background is available for dragging');
    const before = await canvas.getAttribute('style'); await page.mouse.move(point.x, point.y); await page.mouse.down();
    await page.mouse.move(point.x - 70, point.y - 35, { steps: 5 }); await page.mouse.up();
    assert.notEqual(await canvas.getAttribute('style'), before, 'Pointer drag pans the map');
  }
  await page.mouse.move(0, 0); await page.locator('[data-purchase="force"]').focus();
  if (touch) await page.locator('[data-skill-locate]').tap(); else await page.locator('[data-skill-locate]').click();
  const before = await saved(page);
  if (touch) await page.locator('[data-purchase="force"]').tap();
  assert.equal((await saved(page)).skills.force, before.skills.force, 'Inspection does not purchase a skill');
  if (touch) await page.locator('[data-skill-upgrade]').tap(); else await page.locator('[data-skill-upgrade]').click();
  assert.equal((await saved(page)).skills.force, before.skills.force + 1);
  if (touch) await tab(page, 'field', true); else await page.keyboard.press('Escape');
  assert(!await page.locator('.store-panel').evaluate(element => element.classList.contains('skill-mode'))); assert(await page.locator('.drill-canvas').isVisible());
  return { zoomed, dragged: drag, explicitUpgrade: true, returnedToField: true };
}

(async () => {
  for (engine of requested) {
    try {
      browser = await ({ chrome: chromium, webkit, firefox }[engine]).launch({ headless: true, ...(engine === 'chrome' ? { executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--no-proxy-server'] } : {}) });
      browserVersion = browser.version();
    } catch (error) { results.push({ engine, name: 'browser launch', status: 'FAIL', error: error.message }); snapshot(); console.log(JSON.stringify(results.at(-1))); continue; }
    await check('fresh keyboard digging and tool purchase', async () => {
      const page = await open(), initial = await saved(page); assert.equal(initial.dirt, 0); assert.equal(initial.runRules, 2);
      const tool = page.locator('.tool-access-list button').first(); await tool.focus(); await tool.press('Enter');
      let state = await saved(page); assert(state.dirt > initial.dirt); assert.notDeepEqual(state.terrain, initial.terrain);
      for (let hit = 0; hit < 25 && state.dirt < 24; hit++) { await tool.focus(); await tool.press('Enter'); state = await saved(page); }
      assert(state.dirt >= 24); await tab(page, 'tools'); await page.locator('[data-purchase="striker"]').click();
      const purchased = await saved(page); assert.equal(purchased.tools.striker, 1); assert.equal(purchased.runStats.purchases, state.runStats.purchases + 1); assert.equal(state.dirt - purchased.dirt, 24);
      return { firstDigDirt: state.dirt, boughtStriker: true };
    });
    await check('keyboard selects backpack target before explicit sale', async () => { const page = await open(bagSeed()); await tab(page, 'backpack'); return explicitSale(page); });
    await check('ready contract goal navigates before an explicit one-time claim', async () => {
      const seed = bagSeed(); seed.inventory = Object.fromEntries(Object.keys(seed.inventory).map(id => [id, 0])); seed.discoveries = []; seed.runStats.itemsSold = 5;
      const page = await open(seed), before = await saved(page), action = page.locator('.next-goal-action');
      assert((await action.textContent()).includes('查看可领奖励')); await action.click();
      const contract = page.locator('.contract-card').first(); assert(await page.locator('.contract-zone').evaluate(element => element.open));
      assert(await contract.evaluate(element => element === document.activeElement)); assert(await contract.isEnabled());
      const viewed = await saved(page); assert.equal(viewed.dirt, before.dirt); assert.deepEqual(viewed.claimedContracts, before.claimedContracts);
      await contract.focus(); await contract.press('Enter'); const claimed = await saved(page);
      assert.equal(claimed.dirt, before.dirt + 350); assert.deepEqual(claimed.claimedContracts, ['firstSale']); assert(await contract.isDisabled());
      assert(await page.locator('.contract-zone summary').evaluate(element => element === document.activeElement));
      return {navigatedWithoutClaiming:true,reward:350,claimedOnce:true};
    });
    await check('desktop skill drag zoom upgrade and Escape return', async () => skillInteraction(await open(bagSeed()), false, true));
    await check('queued node reveal preserves a later explicit zoom', async () => {
      const seed = bagSeed(); seed.skills.force = 1; const page = await open(seed); await tab(page, 'skills');
      await page.waitForFunction(() => Boolean(document.querySelector('.skill-map-canvas').style.transform));
      const trace = await page.evaluate(() => new Promise(resolve => {
        const canvas = document.querySelector('.skill-map-canvas'), before = canvas.style.transform; let chosen;
        document.querySelector('[data-purchase="force"]').click();
        queueMicrotask(() => { document.querySelector('[data-skill-zoom-in]').click(); chosen = canvas.style.transform; });
        requestAnimationFrame(() => requestAnimationFrame(() => resolve({ before, chosen, afterFrames: canvas.style.transform })));
      }));
      assert.equal((await saved(page)).skills.force, 2); assert.notEqual(trace.chosen, trace.before);
      assert.equal(trace.afterFrames, trace.chosen, 'Already queued automatic positioning cannot overwrite explicit zoom');
      return trace;
    });
    await check('portable save export and confirmed import in a fresh context', async () => {
      const seed = bagSeed(); seed.tools.striker = 3; seed.inventory.amber = 17; const source = await open(seed);
      await migrationPanel(source); await source.locator('[data-save-export]').click(); const code = await source.locator('.save-code').inputValue(); assert(code.startsWith('EC1.'));
      const target = await open(); await migrationPanel(target); await target.locator('.save-code').fill(code); await target.locator('[data-save-import]').click();
      await target.locator('[data-confirm-accept]').click(); await target.waitForFunction(() => document.querySelector('.save-status').textContent.includes('已导入'));
      const imported = await saved(target); assert.deepEqual(imported.inventory, seed.inventory); assert.equal(imported.tools.striker, 3); assert.equal(imported.dirt, seed.dirt);
      await target.reload({ waitUntil: 'networkidle' }); assert.deepEqual((await saved(target)).inventory, seed.inventory);
      return { codeLength: code.length, newContextImport: true, survivedReload: true };
    });
    await check('classic namespace migration keeps exact independent tile progress', async () => {
      const seed = bagSeed(); seed.version = 6; delete seed.runRules; seed.dirt = 12345; seed.terrain = Array.from({ length: 140 }, () => ({ stage: 0, health: 12 })); seed.terrain[20] = { stage: 2, health: 1234 };
      const page = await open(seed, { legacy: true }); let state = await saved(page); assert.equal(state.runRules, 1); assert.equal(state.dirt, 12345); assert.deepEqual(state.terrain, seed.terrain);
      await page.evaluate(() => localStorage.setItem('earthcore-clicker-save-v1', JSON.stringify({ version: 6, dirt: 0 })));
      await page.reload({ waitUntil: 'networkidle' }); state = await saved(page); assert.equal(state.dirt, 12345); assert.equal(state.runRules, 1); assert.deepEqual(state.terrain, seed.terrain);
      return { runRules: state.runRules, partialTile: state.terrain[20], ignoredLaterLegacyWrite: true };
    });
    await check('exhausted classic save can finish the last rock', async () => {
      const seed = bagSeed(); seed.runRules = 1; seed.layerIndex = 6; seed.blockIndex = 35; seed.blockHealth = 100; seed.tools.striker = 5; seed.terrain = Array.from({ length: 140 }, () => ({ stage: 4, health: 0 }));
      const page = await open(seed); assert((await saved(page)).terrain.some(tile => tile.stage < 4));
      for (let hits = 0; hits < 25 && (await saved(page)).layerIndex < 7; hits++) { const tool = page.locator('.tool-access-list button').first(); await tool.focus(); await tool.press('Enter'); }
      const state = await saved(page); assert.equal(state.layerIndex, 7); assert(state.terrain.every(tile => tile.stage === 4)); assert(await page.locator('.core-completion').isVisible());
      return { reachedCore: true, emptyTiles: 140 };
    });
    for (const [width, height] of [[320, 568], [390, 700], [844, 390]]) await check(`touch layout and explicit controls ${width}x${height}`, async () => {
      const page = await open(bagSeed(), { width, height, touch: true }); const before = await saved(page);
      await page.locator('.drill-instruction').tap(); assert((await saved(page)).dirt > before.dirt, 'Touching the drilling instruction digs');
      await tab(page, 'backpack', true); const sale = await explicitSale(page, true);
      const layout = await page.evaluate(() => {
        const grid = document.querySelector('.backpack-grid').getBoundingClientRect(), detail = document.querySelector('.treasure-details').getBoundingClientRect();
        return { overflow: document.documentElement.scrollWidth - innerWidth, separated: grid.bottom <= detail.top + 1 || detail.bottom <= grid.top + 1 || grid.right <= detail.left + 1 || detail.right <= grid.left + 1, coarsePointer: matchMedia('(pointer: coarse)').matches };
      });
      assert(layout.overflow <= 1, 'No horizontal page overflow'); assert(layout.separated, 'Treasure details do not overlap the grid');
      await page.screenshot({ path: `${output}/${engine}-backpack-${width}x${height}.png` });
      const skill = await skillInteraction(page, true); assert(await page.locator('.mobile-dock').isVisible());
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      return { width, height, sale, layout, skill };
    });
    await browser.close(); browser = null;
  }
  snapshot(); const failed = results.filter(result => result.status === 'FAIL');
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, pageErrors: pageErrors.length, output }));
  if (failed.length || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
