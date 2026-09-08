const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium } = require('playwright');
const { build } = require('esbuild');

const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-nine';
const base = process.env.QA_URL || 'http://127.0.0.1:4188/earthcore/';
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`)), results = [], pageErrors = [];
let browser, badges;

async function open(seed, width, height) {
  const touch = width <= 920, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  seed = structuredClone(seed); seed.badges = badges;
  await context.addInitScript(seed => {
    seed.lastSavedAt = Date.now();
    localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
    localStorage.setItem('earthcore-clicker-music-v1', 'false');
    localStorage.setItem('earthcore-clicker-sound-v1', 'false');
  }, seed);
  const page = await context.newPage(); page.setDefaultTimeout(5000);
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  return { page, activate: locator => touch ? locator.tap() : locator.click() };
}

const fresh = () => { const seed = structuredClone(fixtures.live); seed.workers.crawler = 0; return seed; };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')));
async function focusVisible(page, selector, keyboard = false) {
  assert(await page.locator(selector).evaluate(element => element.contains(document.activeElement)), `Focus must reach ${selector}`);
  const focus = await page.evaluate(() => {
    const element = document.activeElement, box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { visible: box.width > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight && Boolean(hit && element.contains(hit)), outline: getComputedStyle(element).outlineStyle };
  });
  assert(focus.visible, 'The focused destination must be visible and unobscured');
  if (keyboard) assert.notEqual(focus.outline, 'none', 'The keyboard destination must have a visible focus treatment');
}

async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  try { await run(); results.push({ name, status: 'PASS' }); }
  catch (error) { results.push({ name, status: 'FAIL', error: error.message }); }
  finally { await Promise.all(browser.contexts().map(context => context.close())); }
  console.log(JSON.stringify(results.at(-1)));
}

(async () => {
  await build({ entryPoints: ['src/game/content.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: `${output}/guidance-catalog.cjs` });
  badges = require(`${output}/guidance-catalog.cjs`).BADGES.map(badge => badge.id);
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  try {
    for (const [width, height] of [[320, 568], [390, 700], [1280, 844]]) {
      const showGoal = async (page, activate) => { if (width <= 920) await activate(page.locator('[data-mobile-tab="tools"]')); };
      for (const dirt of [0, 100]) await check(`first spoon navigation at ${dirt} dirt ${width}px`, async () => {
        const seed = fresh(); seed.dirt = dirt;
        const { page, activate } = await open(seed, width, height); await showGoal(page, activate);
        const goal = page.locator('.next-goal'), before = await saved(page);
        assert((await goal.innerText()).includes('24 泥土'));
        assert((await goal.innerText()).includes(dirt ? '已可购买' : '还差 24 泥土'));
        if (width <= 920) assert((await goal.locator('button').boundingBox()).height >= 44);
        await activate(goal.locator('button')); await focusVisible(page, '[data-purchase="striker"]');
        assert.deepEqual(await saved(page), before, 'Guidance must not purchase a tool');
      });
      await check(`first worker shows real shortage and locates its disabled card ${width}px`, async () => {
        const seed = fresh(); seed.tools.striker = 1; seed.dirt = 76;
        const { page, activate } = await open(seed, width, height); await showGoal(page, activate);
        const text = await page.locator('.next-goal').innerText(), before = await saved(page);
        assert(text.includes('孢子工') && text.includes('90 泥土') && text.includes('还差 14 泥土'));
        await page.locator('.next-goal-action').press('Enter'); await focusVisible(page, '[data-purchase="sporeling"]', true);
        assert(await page.locator('[data-purchase="sporeling"]').isDisabled());
        assert.deepEqual(await saved(page), before, 'Guidance must not hire a worker');
        await page.screenshot({ path: `${output}/guidance-worker-${width}.png` });
      });
      await check(`full backpack explains stacking and opens organization ${width}px`, async () => {
        const { page, activate } = await open(fixtures.full, width, height); await showGoal(page, activate);
        const before = await saved(page); assert((await page.locator('.next-goal').innerText()).includes('同种宝物仍可堆叠'));
        await activate(page.locator('.next-goal-action')); await focusVisible(page, '.backpack-panel .store-heading');
        assert.deepEqual(await saved(page), before, 'Guidance must not sell inventory');
      });
      await check(`descent outranks first purchase and only locates the action ${width}px`, async () => {
        const seed = fresh(); Object.assign(seed, { awaitingDescent: true, blockIndex: 11, blockHealth: 83, dirt: 5000 });
        const { page, activate } = await open(seed, width, height); await showGoal(page, activate);
        const before = await saved(page); assert((await page.locator('.next-goal').innerText()).includes('已勘通'));
        await activate(page.locator('.next-goal-action')); await focusVisible(page, '.descend-button');
        assert.deepEqual(await saved(page), before, 'Guidance must not descend automatically');
      });
      await check(`sediment cache goal opens choices without spending a cache ${width}px`, async () => {
        // Support-only crews now correctly receive the first-digger goal; this cache case needs a real digger.
        const seed = fresh(); seed.layerIndex = 1; seed.tools.striker = 1; seed.workers.crawler = 1; seed.blockHealth = 10000; seed.sealedCaches = 1;
        const { page, activate } = await open(seed, width, height); await showGoal(page, activate);
        const before = await saved(page); assert((await page.locator('.next-goal').innerText()).includes('物资箱'));
        await activate(page.locator('.next-goal-action')); await focusVisible(page, '.cache-console summary');
        assert(await page.locator('.cache-console').evaluate(element => element.open));
        assert.deepEqual(await saved(page), before, 'Guidance must not consume a cache');
      });
      for (const entry of ['completion', 'goal']) await check(`core ${entry} reaches research and adjacent next run ${width}px`, async () => {
        const { page, activate } = await open(fixtures.finish, width, height), before = await saved(page);
        if (entry === 'goal') { await showGoal(page, activate); await activate(page.locator('.next-goal-action')); }
        else await activate(page.locator('[data-completion-archive]'));
        await focusVisible(page, '.research-zone .store-heading');
        const action = page.locator('.research-zone .prestige-button'); assert(await action.isVisible());
        const reachable = await action.evaluate(element => { const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return Boolean(hit && element.contains(hit)); });
        assert(reachable, 'The next-run action must be visible beside research without searching through the collection');
        assert.deepEqual(await saved(page), before, 'Navigation must not start the next run or spend research');
        if (entry === 'completion') await page.screenshot({ path: `${output}/guidance-research-${width}.png` });
      });
    }
  } finally { await browser.close(); }
  fs.writeFileSync(`${output}/guidance-results.json`, JSON.stringify({ results, pageErrors }, null, 2));
  if (pageErrors.length || results.some(result => result.status === 'FAIL')) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
