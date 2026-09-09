// Synthetic boundary fixtures, not a from-zero playthrough or a pacing measurement.
// The application runs unchanged; snapshots use its public save-export action.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync } = require('node:child_process'), { chromium, webkit, firefox } = require('playwright');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-finale-browser';
const base = process.env.QA_URL || 'http://127.0.0.1:4173/earthcore/', origin = new URL(base).origin;
const engine = process.env.QA_ENGINE || 'chromium', browserType = { chromium, webkit, firefox }[engine];
const browserPath = process.env.QA_BROWSER || path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const saveKey = 'earthcore-clicker-save-v2', goalSelector = '[data-finale-skill]';
fs.mkdirSync(output, { recursive: true });
assert(browserType, `Unsupported QA_ENGINE: ${engine}`);
if (engine === 'chromium') {
  assert(browserPath.includes('Google Chrome for Testing'), 'Use the bundled Chrome for Testing, not system Chrome');
  assert(fs.existsSync(browserPath), `Chrome for Testing is missing: ${browserPath}`);
}
const fixtureEntry = path.join(output, 'fixture-entry.ts'), fixtureBundle = path.join(output, 'fixture-engine.cjs');
fs.writeFileSync(fixtureEntry, ['state', 'content', 'math'].map((name) => `export * from ${JSON.stringify(path.join(root, 'src/game', name))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [fixtureEntry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${fixtureBundle}`], { stdio: 'pipe' });
const game = require(fixtureBundle), pageErrors = [], consoleErrors = [], builds = new Set(), styles = new Set(), results = [];
const report = { fixtureScope: 'Synthetic save fixtures exercise migration, payment and UI boundaries only. No from-zero progression or human pacing claim. No game clocks, rewards, callbacks or random sources are patched.', url: base, engine, executablePath: engine === 'chromium' ? browserPath : browserType.executablePath(), results, pageErrors, consoleErrors };
const writeReport = () => fs.writeFileSync(path.join(output, 'finale-browser.json'), JSON.stringify({ ...report, builds: [...builds], styles: [...styles] }, null, 2));

function initial() {
  const state = game.createInitialState(0); state.badges = game.BADGES.map((badge) => badge.id);
  state.tools.striker = 1; return state;
}
function oldCompleted(active = false) {
  const state = initial(); state.version = 7; state.layerIndex = game.LAYERS.length; state.blockHealth = 0;
  state.dirt = 49_123_456.75; state.tools.resonator = 2; state.workers.engineer = 1; state.workers.crawler = active ? 1 : 0;
  state.skills.force = 2; state.inventory.amber = 3; state.discoveries = ['amber']; state.equipped = ['amber'];
  state.research.drive = 2; state.coreData = 7; state.sealedCaches = 3; state.relicFragments = ['innerCoreRelic'];
  state.runStats.layersCleared = game.LAYERS.length;
  state.terrain = state.terrain.map(() => ({ stage: 4, health: 0 })); return state;
}
function funded(amount, extraction = true) {
  const state = initial(); state.layerIndex = game.LAYERS.length - 1; state.blockIndex = game.LAYERS.at(-1).blocks - 1;
  state.awaitingDescent = extraction; state.blockHealth = extraction ? Math.ceil(game.blockHealth(game.LAYERS.at(-1), state.blockIndex) * 1.25) : 1;
  state.runStats.layersCleared = extraction ? game.LAYERS.length : game.LAYERS.length - 1; state.dirt = amount;
  for (const skill of game.SKILLS) state.skills[skill.id] = skill.id === 'coreMastery' ? 0 : skill.maxLevel;
  state.terrain = state.terrain.map(() => extraction ? { stage: 4, health: 0 } : { stage: 3, health: 1 });
  return state;
}
fs.writeFileSync(path.join(output, 'fixtures.json'), JSON.stringify({ scope: report.fixtureScope, oldCompleted: oldCompleted(), oldWithWorker: oldCompleted(true), shortfall: funded(1e10 - 1), exact: funded(1e10), early: funded(1e10, false) }, null, 2));

let browser, currentPage;
const activate = (page, selector, width) => width <= 920 ? page.locator(selector).tap() : page.locator(selector).click();
const snapshot = (page) => page.evaluate((key) => {
  document.querySelector('[data-save-export]').click(); return JSON.parse(localStorage.getItem(key));
}, saveKey);
async function open(seed, width) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width <= 920 });
  await context.route('**/*', (route) => {
    const request = route.request();
    return new URL(request.url()).origin !== origin || !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) || request.url().includes('/app-api/') ? route.abort() : route.continue();
  });
  await context.addInitScript(({ seed, saveKey, origin }) => {
    if (location.origin !== origin || localStorage.getItem(saveKey)) return;
    seed.lastSavedAt = Date.now(); localStorage.setItem(saveKey, JSON.stringify(seed));
    for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
    localStorage.setItem('earthcore-clicker-game-speed-v1', '1');
  }, { seed, saveKey, origin });
  const page = await context.newPage(); currentPage = page; page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  const build = await page.locator('script[type="module"][src]').getAttribute('src'); builds.add(build);
  if (process.env.QA_EXPECT_JS) assert(build.endsWith(process.env.QA_EXPECT_JS), `Unexpected runtime bundle: ${build}`);
  const css = await page.locator('link[rel="stylesheet"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
  for (const asset of css) styles.add(asset);
  if (process.env.QA_EXPECT_CSS) assert(css.some((asset) => asset.endsWith(process.env.QA_EXPECT_CSS)), `Unexpected styles: ${css.join(', ')}`);
  return page;
}
async function noOverflow(page, name) {
  const layout = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  assert(layout.document <= layout.viewport + 1 && layout.body <= layout.viewport + 1, `${name} horizontal overflow: ${JSON.stringify(layout)}`);
  return layout;
}
async function capture(page, name) {
  await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
}
async function firstScreenGoal(page, width) {
  if (width > 920) return null;
  const placement = await page.locator(goalSelector).evaluate((button) => {
    const rect = button.getBoundingClientRect(), dock = document.querySelector('.mobile-dock').getBoundingClientRect();
    const points = [[.5, .5], [.1, .1], [.9, .9]];
    return { scrollY, viewportHeight: innerHeight, button: rect.toJSON(), dock: dock.toJSON(), hit: points.every(([x, y]) => button.contains(document.elementFromPoint(rect.x + rect.width * x, rect.y + rect.height * y))) };
  });
  assert.equal(placement.scrollY, 0, 'Initial goal placement must be checked before auto-scrolling');
  assert(placement.button.top >= 0 && placement.button.bottom <= placement.dock.top, `First-screen goal is covered by navigation: ${JSON.stringify(placement)}`);
  assert(placement.hit, `First-screen goal must receive pointer input: ${JSON.stringify(placement)}`);
  return placement;
}
async function activeFinale(page) {
  assert(await page.locator('.finale-panel').isVisible(), 'Finale extraction panel should be visible');
  assert(!(await page.locator('.core-completion').isVisible()), 'Contact alone must not show victory');
  assert(!(await page.locator('.descend-button').isVisible()), 'There is no next layer after inner-core extraction');
  assert(await page.locator('.prestige-button').isDisabled(), 'Prestige must remain locked until paid mastery');
}
async function inspectFinalGoal(page, width) {
  const before = await snapshot(page); await activate(page, goalSelector, width);
  await page.waitForFunction(() => document.querySelector('.store-panel')?.classList.contains('skill-mode'));
  const after = await snapshot(page), id = await page.locator('[data-skill-inspector]').getAttribute('data-skill-id');
  assert.deepEqual(after.skills, before.skills, 'Goal navigation must not buy any skill');
  assert.equal(after.dirt, before.dirt, 'Goal navigation must not spend dirt');
  assert.equal(after.runStats.purchases, before.runStats.purchases, 'Goal navigation must not purchase');
  assert(await page.locator(`.skill-node[data-purchase="${id}"]`).isVisible(), `Inspected goal ${id} must be visible`);
  assert.equal(await page.locator(`.skill-node[data-purchase="${id}"]`).evaluate((node) => node === document.activeElement), true);
  await noOverflow(page, `skill goal ${width}`); return id;
}
async function runCase(name, seed, width, run) {
  const page = await open(seed, width);
  try {
    const evidence = await run(page); results.push({ name, width, status: 'passed', ...evidence }); writeReport();
    console.log(JSON.stringify({ name, width, status: 'passed' }));
  } catch (error) {
    await capture(page, `failure-${name}-${width}`).catch(() => {}); throw error;
  } finally { await page.context().close(); currentPage = null; }
}

(async () => {
  browser = await browserType.launch({ headless: true, ...(engine === 'chromium' ? { executablePath: browserPath, args: ['--no-proxy-server'] } : {}) });
  report.browserVersion = browser.version();
  for (const width of [1280, 390, 320]) {
    const old = oldCompleted();
    await runCase('legacy-save-extraction-and-goal-navigation', old, width, async (page) => {
      await activeFinale(page); const restored = await snapshot(page);
      assert.equal(restored.version, 8); assert.equal(restored.layerIndex, 6); assert.equal(restored.awaitingDescent, true); assert(restored.blockHealth > 0);
      for (const key of ['dirt', 'tools', 'workers', 'skills', 'inventory', 'discoveries', 'equipped', 'research', 'coreData', 'coresReached', 'badges', 'relicFragments', 'sealedCaches']) assert.deepEqual(restored[key], old[key], `Migration must preserve ${key}`);
      const layout = await noOverflow(page, `legacy finale ${width}`), firstScreen = await firstScreenGoal(page, width); await capture(page, `legacy-finale-${width}`);
      const inspectedSkill = await inspectFinalGoal(page, width); await capture(page, `legacy-skill-goal-${width}`);
      await activate(page, '[data-skill-close]', width);
      await page.locator('.drill-instruction').press('Enter'); const mined = await snapshot(page);
      assert(mined.dirt > restored.dirt, 'Manual extraction must continue on the old exhausted field'); assert.equal(mined.layerIndex, 6);
      return { restored, mined, inspectedSkill, layout, firstScreen };
    });
    await runCase('one-dirt-short-refuses-final-purchase', funded(1e10 - 1), width, async (page) => {
      await activeFinale(page); const firstScreen = await firstScreenGoal(page, width); assert.equal(await inspectFinalGoal(page, width), 'coreMastery');
      assert(await page.locator('[data-skill-upgrade]').isDisabled());
      const before = await snapshot(page); await page.locator('.skill-node[data-purchase="coreMastery"]').press('Enter');
      const after = await snapshot(page); assert.equal(after.dirt, 1e10 - 1); assert.equal(after.skills.coreMastery, 0); assert.equal(after.runStats.purchases, before.runStats.purchases);
      assert(!(await page.locator('.core-completion').isVisible()));
      await capture(page, `one-dirt-short-${width}`); return { before, after, firstScreen };
    });
    await runCase('exact-ten-billion-completes-and-persists', funded(1e10), width, async (page) => {
      await activeFinale(page); const firstScreen = await firstScreenGoal(page, width); assert.equal(await inspectFinalGoal(page, width), 'coreMastery');
      assert((await page.locator('[data-skill-inspector]').textContent()).includes('完成后停止作业'));
      await activate(page, '[data-skill-upgrade]', width); const paid = await snapshot(page);
      assert.equal(paid.dirt, 0); assert.equal(paid.skills.coreMastery, 1); assert.equal(paid.layerIndex, 7); assert.equal(paid.blockHealth, 0); assert.equal(paid.awaitingDescent, false);
      if (await page.locator('.store-panel').evaluate((node) => node.classList.contains('skill-mode'))) await activate(page, '[data-skill-close]', width);
      await page.locator('.core-completion').waitFor({ state: 'visible' });
      assert(!(await page.locator('.finale-panel').isVisible())); assert(await page.locator('.prestige-button').isEnabled());
      const layout = await noOverflow(page, `completion ${width}`); await capture(page, `paid-completion-${width}`);
      await page.reload({ waitUntil: 'networkidle' }); await page.locator('.core-completion').waitFor({ state: 'visible' });
      const reloaded = await snapshot(page); assert.equal(reloaded.dirt, 0); assert.equal(reloaded.skills.coreMastery, 1); assert.equal(reloaded.layerIndex, 7);
      assert.equal(reloaded.runStats.purchases, paid.runStats.purchases); await noOverflow(page, `reloaded completion ${width}`);
      return { paid, reloaded, layout, firstScreen };
    });
  }
  await runCase('legacy-auto-extraction-continues', oldCompleted(true), 1280, async (page) => {
    await activeFinale(page); const before = await snapshot(page);
    await page.waitForTimeout(2000); const after = await snapshot(page);
    assert(after.dirt > before.dirt, 'Real browser worker contacts must continue producing dirt'); assert(after.blockHealth < before.blockHealth);
    assert.equal(after.layerIndex, 6); assert.equal(after.skills.coreMastery, 0); return { before, after };
  });
  await runCase('early-mastery-still-requires-inner-core-clear', funded(1e10, false), 1280, async (page) => {
    await activate(page, '[data-store-tab="skills"]', 1280);
    await page.locator('.skill-node[data-purchase="coreMastery"]').focus();
    await activate(page, '[data-skill-upgrade]', 1280); const purchased = await snapshot(page);
    assert.equal(purchased.dirt, 0); assert.equal(purchased.skills.coreMastery, 1); assert.equal(purchased.layerIndex, 6);
    assert(!(await page.locator('.core-completion').isVisible())); assert(await page.locator('.prestige-button').isDisabled());
    assert((await page.locator('[data-skill-inspector]').textContent()).includes('仍需挖通内核'));
    await activate(page, '[data-skill-close]', 1280); await page.locator('.drill-instruction').press('Enter');
    const cleared = await snapshot(page); assert.equal(cleared.layerIndex, 7); assert.equal(cleared.skills.coreMastery, 1);
    await page.locator('.core-completion').waitFor({ state: 'visible' }); await capture(page, 'early-purchase-then-core-clear');
    return { purchased, cleared };
  });
  assert.deepEqual(pageErrors, []); assert.equal(builds.size, 1, 'Every case must load the same production bundle');
  report.status = 'passed'; writeReport(); console.log(JSON.stringify({ status: report.status, cases: results.length, output }));
})().catch(async (error) => {
  report.status = 'failed'; report.error = error.stack; writeReport();
  if (currentPage && !currentPage.isClosed()) await capture(currentPage, 'failure').catch(() => {});
  console.error(error); process.exitCode = 1;
}).finally(async () => { await browser?.close(); });
