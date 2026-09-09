const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { build } = require('esbuild');

const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-growth-choices';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const results = [], pageErrors = [], builds = new Set();
let browser, game, currentPage;

function fresh() {
  const state = game.createInitialState(0);
  state.badges = game.BADGES.map(item => item.id);
  return state;
}

async function open(state, width, height) {
  const touch = width <= 920, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  await context.addInitScript(seed => {
    seed.lastSavedAt = Date.now();
    localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
    localStorage.setItem('earthcore-clicker-music-v1', 'false');
    localStorage.setItem('earthcore-clicker-sound-v1', 'false');
  }, structuredClone(state));
  const page = await context.newPage(); currentPage = page; page.setDefaultTimeout(6000);
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/app-api/**', route => route.abort());
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  builds.add(await page.locator('script[src]').first().getAttribute('src'));
  return { page, context, activate: locator => touch ? locator.tap() : locator.click() };
}

// Flush through the existing export action, without exposing or modifying game internals.
async function saved(page) {
  return page.evaluate(() => {
    document.querySelector('[data-save-export]').click();
    return JSON.parse(localStorage.getItem('earthcore-clicker-envelope-v2')).state;
  });
}

async function archive(page, activate) { await activate(page.locator('[data-store-tab="archive"]')); }
const choice = (page, id) => page.locator(`[data-collection-treasure="${id}"]`);
const closeTo = (actual, expected, message) => assert(Math.abs(actual - expected) < 1e-7, `${message}: ${actual} != ${expected}`);

async function visibleFocus(page, selector) {
  const result = await page.locator(selector).evaluate(element => {
    const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { focused: element.contains(document.activeElement), visible: box.top >= 0 && box.bottom <= innerHeight && Boolean(hit && element.contains(hit)) };
  });
  assert(result.focused && result.visible, `Expected visible focus in ${selector}: ${JSON.stringify(result)}`);
}

async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  currentPage = undefined;
  const errorsBefore = pageErrors.length, image = `${name.replace(/[^a-z0-9]+/gi, '-')}.png`;
  try {
    const evidence = await run();
    assert.equal(pageErrors.length, errorsBefore, 'No page exceptions are allowed');
    results.push({ name, status: 'PASS', evidence, screenshot: image });
  } catch (error) { results.push({ name, status: 'FAIL', error: error.stack, screenshot: image }); }
  finally {
    if (currentPage && !currentPage.isClosed()) await currentPage.screenshot({ path: path.join(output, image) });
    await Promise.all(browser.contexts().map(context => context.close()));
  }
  console.log(JSON.stringify({ name, status: results.at(-1).status, error: results.at(-1).error }));
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const fixtureModule = path.join(output, 'growth-choices-fixtures.cjs');
  await build({ stdin: { contents: `export { createInitialState } from './src/game/state'; export { getStats, blockHealth, formatNumber } from './src/game/math'; export { BADGES, LAYERS, TREASURES } from './src/game/content'; export { emptyTerrain } from './src/game/terrain';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: fixtureModule });
  game = require(fixtureModule);
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  try {
    for (const [width, height] of [[1280, 844], [390, 700]]) {
      await check(`capped three-slot replacement ${width}`, async () => {
        const state = fresh(); state.layerIndex = 6; state.blockHealth = game.blockHealth(game.LAYERS[6], 0); state.workers.crawler = 1; state.tools.scanner = 50;
        state.discoveries = ['rootIdol', 'clayWhistle', 'amber', 'surveyToken']; state.equipped = ['rootIdol', 'clayWhistle', 'amber'];
        const { page, activate } = await open(state, width, height); await archive(page, activate);
        const card = choice(page, 'surveyToken'), text = await card.innerText();
        assert(text.includes('宝物发现率 92% → 92%') && text.includes('自动破岩 194.4 → 190.8 力/秒'), text);
        assert(text.includes('已封顶 92%') && text.includes('替换【根脉雕像】会失去其装配加成'), text);
        assert(await card.evaluate(element => element.classList.contains('caution')));
        await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(output, `replacement-preview-${width}.png`) });
        const before = game.getStats(await saved(page)); await activate(card);
        const afterState = await saved(page), after = game.getStats(afterState);
        closeTo(before.autoDamage, 194.4, 'Initial automatic power'); closeTo(after.autoDamage, 190.8, 'Actual replacement power');
        assert.equal(before.findChance, .92); assert.equal(after.findChance, .92);
        assert.deepEqual(afterState.equipped, ['clayWhistle', 'amber', 'surveyToken']);
        assert.equal(await card.getAttribute('aria-pressed'), 'true');
        const receipt = await page.locator('.toast').textContent();
        assert(receipt.includes('自动破岩 194.4 → 190.8') && receipt.includes('宝物发现率 92% → 92%'), receipt);
        return { preview: text, receipt, before: { auto: before.autoDamage, find: before.findChance }, after: { auto: after.autoDamage, find: after.findChance } };
      });

      await check(`collection node survives combo and boost expiry ${width}`, async () => {
        const state = fresh(); state.discoveries = ['amber']; state.combo = 10; state.boosts.damage = 3;
        const { page, activate } = await open(state, width, height); await archive(page, activate);
        const card = choice(page, 'amber'); await card.scrollIntoViewIfNeeded(); await card.focus();
        const node = await card.elementHandle(), before = await saved(page), textBefore = await card.innerText();
        assert(before.boosts.damage > 0, 'Fixture must reach the card before its boost expires');
        await page.keyboard.down('Space');
        await page.waitForTimeout(3300);
        const stable = await node.evaluate(element => ({ connected: element.isConnected, same: element === document.querySelector('[data-collection-treasure="amber"]'), focused: element === document.activeElement, text: element.innerText }));
        assert(stable.connected && stable.same && stable.focused, JSON.stringify(stable));
        assert.notEqual(stable.text, textBefore, 'The existing node must update its live preview');
        const expired = await saved(page); assert.equal(expired.boosts.damage, 0); assert(expired.combo < before.combo);
        await page.keyboard.up('Space');
        assert.deepEqual((await saved(page)).equipped, ['amber'], 'The pending keyboard click must equip exactly once');
        await visibleFocus(page, '[data-collection-treasure="amber"]');
        return { beforeCombo: before.combo, afterCombo: expired.combo, textBefore, textAfter: stable.text, stable };
      });

      await check(`inactive crew and completed expedition explanations ${width}`, async () => {
        const state = fresh(); state.discoveries = ['rootIdol']; state.workers.hauler = 1;
        let opened = await open(state, width, height); await archive(opened.page, opened.activate);
        const inactive = await choice(opened.page, 'rootIdol').innerText();
        assert(inactive.includes('自动破岩 0 → 0') && inactive.includes('当前没有挖土工'), inactive);
        await opened.activate(choice(opened.page, 'rootIdol')); assert.equal(game.getStats(await saved(opened.page)).autoDamage, 0);
        await opened.context.close();
        const completed = fresh(); completed.layerIndex = game.LAYERS.length; completed.runStats.layersCleared = game.LAYERS.length;
        completed.workers.crawler = 1; completed.discoveries = ['rootIdol']; game.emptyTerrain(completed);
        opened = await open(completed, width, height); await archive(opened.page, opened.activate);
        const core = await choice(opened.page, 'rootIdol').innerText();
        assert(core.includes('已抵达地心') && core.includes('挖掘数值仅为保留参数') && core.includes('出售仍可进行'), core);
        const before = await saved(opened.page); await opened.activate(choice(opened.page, 'rootIdol'));
        const after = await saved(opened.page); assert.equal(after.dirt, before.dirt); assert.equal(after.layerIndex, game.LAYERS.length);
        return { inactive, core };
      });

      await check(`equipment changes only the next event duration ${width}`, async () => {
        const state = fresh(), item = game.TREASURES.find(entry => entry.effect === 'event');
        state.discoveries = [item.id]; state.activeEvent = '地下空洞'; state.eventSeconds = 30;
        const { page, activate } = await open(state, width, height); await archive(page, activate);
        const card = choice(page, item.id), text = await card.innerText();
        assert(text.includes('下次事件时长系数') && text.includes('当前事件倒计时不变') && text.includes('仅用于下次新事件'), text);
        const before = await saved(page); await activate(card); const after = await saved(page);
        assert(after.eventSeconds <= before.eventSeconds && before.eventSeconds - after.eventSeconds < 2, 'Equipping must neither extend nor reset the current event');
        assert.deepEqual(after.equipped, [item.id]); assert.equal(after.activeEvent, before.activeEvent);
        return { preview: text, beforeSeconds: before.eventSeconds, afterSeconds: after.eventSeconds };
      });

      await check(`amber valuation matches single stack and all sales ${width}`, async () => {
        const sales = [];
        for (const method of ['single-then-stack', 'stack', 'all']) {
          const state = fresh(); state.inventory.amber = 1000; state.discoveries = ['amber']; state.research.geology = 1;
          const { page, context, activate } = await open(state, width, height);
          await activate(page.locator(width <= 920 ? '[data-mobile-tab="backpack"]' : '[data-store-tab="backpack"]'));
          const before = await saved(page), estimate = game.getStats(before).inventoryValue;
          assert.equal(estimate, 20000); assert.equal(await page.locator('[data-backpack-value]').innerText(), '20.0K');
          assert((await page.locator('[data-treasure-price]').innerText()).includes('20 土/件'));
          if (method === 'single-then-stack') {
            await activate(page.locator('[data-sell-one]')); const one = await saved(page);
            assert.equal(one.dirt - before.dirt, 20); assert.equal(one.inventory.amber, 999);
            assert.equal(game.getStats(one).inventoryValue, 19980);
            await activate(page.locator('[data-sell-stack]'));
          } else await activate(page.locator(method === 'stack' ? '[data-sell-stack]' : '.backpack-sell-all'));
          const after = await saved(page);
          assert.equal(after.dirt - before.dirt, estimate); assert.equal(after.inventory.amber, 0); assert.equal(after.runStats.itemsSold, 1000);
          assert.equal(game.getStats(after).inventoryValue, 0); assert(await page.locator('.backpack-sell-all').isDisabled());
          sales.push({ method, estimate, received: after.dirt - before.dirt, sold: after.runStats.itemsSold });
          if (method !== 'all') await context.close();
        }
        return sales;
      });

      await check(`ready contract navigation and keyboard claim ${width}`, async () => {
        const state = fresh(); state.dirt = 10; state.runStats.itemsSold = 5;
        const { page, activate } = await open(state, width, height);
        if (width <= 920) await activate(page.locator('[data-mobile-tab="tools"]'));
        const goal = await page.locator('.next-goal').innerText(), summary = page.locator('.contract-zone summary');
        assert(goal.includes('第一批货已完成') && goal.includes('350 泥土'), goal);
        assert((await summary.innerText()).includes('1 项奖励可领取'));
        const before = await saved(page); await page.locator('.next-goal-action').press('Enter');
        const contract = page.locator('.contract-card').filter({ has: page.locator('b', { hasText: '第一批货' }) });
        assert(await page.locator('.contract-zone').evaluate(element => element.open));
        await visibleFocus(page, '.contract-card.ready');
        const located = await saved(page); assert.equal(located.dirt, before.dirt); assert.deepEqual(located.claimedContracts, []);
        await contract.press('Enter'); const claimed = await saved(page);
        assert.equal(claimed.dirt - before.dirt, 350); assert.deepEqual(claimed.claimedContracts, ['firstSale']);
        assert(await contract.isDisabled()); assert((await summary.innerText()).includes('完成后领取奖励'));
        await visibleFocus(page, '.contract-zone summary');
        const box = await contract.boundingBox();
        if (width <= 920) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        const repeated = await saved(page); assert.equal(repeated.dirt, claimed.dirt); assert.deepEqual(repeated.claimedContracts, ['firstSale']);
        return { goal, navigationDirt: located.dirt, claimedDirt: claimed.dirt, summary: await summary.innerText() };
      });
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(output, 'growth-choices-results.json'), JSON.stringify({ base, builds: [...builds], method: 'Isolated source-built fixtures, native mouse/touch/keyboard actions, existing export action for state snapshots; no accounts or API requests', results, pageErrors }, null, 2));
  if (pageErrors.length || results.some(result => result.status === 'FAIL')) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
