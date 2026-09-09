const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild'), { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-98/round3/completed';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
fs.mkdirSync(output, { recursive: true });
buildSync({ stdin: { contents: `export { createInitialState } from './src/game/state'; export { BADGES, LAYERS } from './src/game/content'; export { emptyTerrain } from './src/game/terrain';`, resolveDir: path.resolve(__dirname, '..'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(output, 'fixtures.cjs') });
const game = require(path.join(output, 'fixtures.cjs')), results = [], errors = [], builds = new Set();
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-envelope-v2')).state);
let browser;
(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  try {
    for (const [width, height] of [[1280, 844], [390, 700]]) for (const completed of [true, false]) {
      const name = `${completed ? 'completed reward choices' : 'active power control'} ${width}`;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: width <= 920, isMobile: width <= 920 });
      let page;
      try {
        const state = game.createInitialState(); state.sealedCaches = 3; state.badges = game.BADGES.map(item => item.id);
        if (completed) { state.layerIndex = game.LAYERS.length; state.runStats.layersCleared = game.LAYERS.length; state.dirt = 1e9; state.workers.crawler = state.workers.hauler = state.workers.surveyor = 1; game.emptyTerrain(state); }
        await context.route('**/*', route => new URL(route.request().url()).origin !== new URL(base).origin || new URL(route.request().url()).pathname.includes('/app-api/') || !['GET', 'HEAD'].includes(route.request().method()) ? route.abort() : route.continue());
        await context.addInitScript(seed => { seed.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed)); for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false'); }, state);
        page = await context.newPage(); page.setDefaultTimeout(6000); page.on('pageerror', error => errors.push({ name, message: error.message }));
        await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
        builds.add(await page.locator('script[type="module"]').getAttribute('src'));
        const activate = locator => width <= 920 ? locator.tap() : locator.click();
        if (completed) { await activate(page.locator('[data-completion-dismiss]')); assert(!await page.locator('.command-zone').isVisible()); assert(!await page.locator('.field-commands').isVisible()); }
        if (width <= 920) await activate(page.locator('[data-mobile-tab="discoveries"]'));
        if (!await page.locator('.cache-console').evaluate(element => element.open)) await activate(page.locator('.cache-summary'));
        const power = page.locator('[data-cache="power"]');
        if (!completed) {
          assert(!await power.isDisabled()); await activate(power);
          const after = await stored(page); assert.equal(after.sealedCaches, 2); assert(after.boosts.damage > 58);
          assert((await page.locator('.toast').innerText()).includes('伤害 ×'));
          results.push({ name, status: 'PASS', damage: after.boosts.damage, caches: after.sealedCaches });
        } else {
          assert(await power.isDisabled()); assert((await power.innerText()).includes('超载不再生效'));
          const box = await power.boundingBox(); assert(box); // A real pointer click on disabled control must spend nothing.
          if (width <= 920) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          assert.equal((await stored(page)).sealedCaches, 3);
          await activate(page.locator('[data-cache="wealth"]')); const wealth = await stored(page), wealthMessage = await page.locator('.toast').innerText();
          assert.equal(wealth.sealedCaches, 2); assert(wealth.dirt > state.dirt); assert.equal(wealth.boosts.yield, 0); assert(!/强化|产土/.test(wealthMessage));
          await activate(page.locator('[data-cache="survey"]')); const survey = await stored(page), surveyMessage = await page.locator('.toast').innerText();
          assert.equal(survey.sealedCaches, 1); assert.equal(Object.values(survey.inventory).reduce((a, b) => a + b, 0), 1); assert.equal(survey.boosts.find, 0); assert(!/强化|发现率/.test(surveyMessage));
          await activate(page.locator('[data-calibrate]')); assert(!/90游戏秒|60游戏秒/.test(await page.locator('.calibration-help').innerText()));
          await activate(page.locator('[data-calibration-cancel]')); assert.equal((await stored(page)).sealedCaches, 1); assert(await power.isDisabled());
          await activate(page.locator('[data-calibrate]')); await activate(page.locator('[data-calibration-stop]'));
          const after = await stored(page), calibrationMessage = await page.locator('.toast').innerText();
          assert.equal(after.sealedCaches, 0); assert.equal(after.runStats.cachesOpened, 3); assert.deepEqual(after.boosts, { damage: 0, yield: 0, find: 0 }); assert(!/伤害|发现率|强化/.test(calibrationMessage));
          assert(after.dirt > survey.dirt || Object.values(after.inventory).reduce((a, b) => a + b, 0) > 1);
          results.push({ name, status: 'PASS', wealthMessage, surveyMessage, calibrationMessage, caches: after.sealedCaches });
        }
      } catch (error) { results.push({ name, status: 'FAIL', error: error.stack }); }
      finally { if (page) await page.screenshot({ path: path.join(output, `${completed ? 'completed' : 'active'}-${width}.png`) }); await context.close(); }
      console.log(JSON.stringify(results.at(-1)));
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ base, builds: [...builds], results, errors }, null, 2));
  if (errors.length || results.some(result => result.status !== 'PASS')) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
