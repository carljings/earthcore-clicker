// Isolated fixtures and fixed reward randomness; all clocks and UI actions are native.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-10/round3/effective-feedback';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
fs.mkdirSync(output, { recursive: true });
const entry = path.join(output, 'fixture-entry.ts'), bundle = path.join(output, 'fixture-engine.cjs');
fs.writeFileSync(entry, ['state', 'content', 'math', 'actions'].map(name => `export * from ${JSON.stringify(path.join(root, 'src/game', name))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${bundle}`], { stdio: 'pipe' });
const game = require(bundle), results = [], pageErrors = [], consoleErrors = [], blockedRequests = [], builds = new Set(), styles = new Set();
function seed() { const state = game.createInitialState(); state.badges = game.BADGES.map(item => item.id); state.dirt = 1e9; return state; }
function commandSeed(kind) {
  const state = seed(); state.layerIndex = 5; state.blockHealth = game.blockHealth(game.LAYERS[5], 0);
  state.tools.scanner = 12; state.workers.surveyor = 16; state.workers.engineer = kind === 'permanent' ? 16 : 11; state.research.geology = kind === 'permanent' ? 2 : 0;
  state.skills.timeDilation = 2; state.skills.echoCast = 2;
  if (kind !== 'permanent') { state.activeEvent = '重力潮汐'; state.eventSeconds = kind === 'long' ? 120 : 20; }
  return state;
}
function coreSeed() { const state = seed(); state.layerIndex = game.LAYERS.length; state.blockHealth = 0; state.activeEvent = '磁暴前兆'; state.eventSeconds = 90; state.workers.crawler = 2; state.workers.engineer = 2; state.boosts = { damage: 12, yield: 10, find: 8 }; return state; }
function fullCacheSeed() { const state = seed(); state.layerIndex = 6; state.blockHealth = game.blockHealth(game.LAYERS[6], 0); state.sealedCaches = 3; for (const item of game.TREASURES.slice(0, 10)) { state.inventory[item.id] = 1; state.discoveries.push(item.id); } return state; }
const comboSeed = seed(); comboSeed.combo = 15; comboSeed.tools.resonator = 8; comboSeed.workers.engineer = 4; comboSeed.skills.combo = 6; comboSeed.skills.shovelArc = 4;
const duration = 45 * (1 + 2 * .2 + 2 * .15), permanent = commandSeed('permanent'), temporary = commandSeed('long');
assert.equal(game.getStats(permanent).findChance, .92); assert.equal(game.getStats(temporary).findChance, .92);
assert(Math.abs(game.getStats({ ...temporary, activeEvent: null }).findChance - .80032) < 1e-10);
fs.writeFileSync(path.join(output, 'fixtures.json'), JSON.stringify({ permanent, long: temporary, short: commandSeed('short'), combo: comboSeed, core: coreSeed(), duration, randomSource: 'Math.random .56 for success, .99 for push failure; no clock or callback patches' }, null, 2));
let browser;
const cleanup = { phases: [] };
function recordCleanup(phase, exitCode) {
  cleanup.phases.push({ phase, at: new Date().toISOString(), exitCode, browserConnected: browser?.isConnected(), activeResources: process.getActiveResourcesInfo() });
  fs.writeFileSync(path.join(output, 'process-cleanup.json'), JSON.stringify(cleanup, null, 2));
}
process.once('beforeExit', code => recordCleanup('natural-before-exit', code));
process.once('exit', code => recordCleanup('exit', code));
async function closeBrowser() {
  recordCleanup('browser-close-start');
  const diagnostic = setTimeout(() => recordCleanup('browser-close-still-pending'), 10000); diagnostic.unref();
  try { await browser?.close(); recordCleanup('browser-close-finished'); }
  finally { clearTimeout(diagnostic); }
}
const activate = (page, selector, width) => width <= 920 ? page.locator(selector).tap() : page.locator(selector).click();
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')));
const commandAssets = state => ({ dirt: state.dirt, used: state.runStats.commandsUsed, findBoost: state.boosts.find, inventory: state.inventory, caches: state.sealedCaches });
async function expand(page, selector, width) { if (!await page.locator(selector).evaluate(node => node.open)) await activate(page, `${selector} > summary`, width); }
async function open(state, width, speed, random) {
  const context = await browser.newContext({ viewport: { width, height: width <= 920 ? 844 : 1000 }, hasTouch: width <= 920 });
  await context.route('**/*', route => { const request = route.request(); if (/\/app-api(?:\/|$)/.test(request.url()) || !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) { blockedRequests.push({ method: request.method(), url: request.url() }); return route.abort(); } return route.continue(); });
  await context.addInitScript(({ state, speed, random }) => {
    state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state)); localStorage.setItem('earthcore-clicker-game-speed-v1', String(speed)); for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false'); Math.random = () => random;
    window.__effectiveCalibrationInput = [];
    document.addEventListener('click', event => { if (event.target.closest?.('[data-calibration-stop]')) window.__effectiveCalibrationInput.push({ position: parseFloat(document.querySelector('.calibration-track i').style.left), trusted: event.isTrusted, pointerType: event.pointerType || 'keyboard' }); }, true);
  }, { state, speed, random });
  const page = await context.newPage(); page.setDefaultTimeout(9000); page.on('pageerror', error => pageErrors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.goto(base, { waitUntil: 'domcontentloaded' }); await page.locator('.drill-canvas').waitFor();
  const build = await page.locator('script[type="module"][src]').getAttribute('src'); builds.add(build);
  if (process.env.QA_EXPECT_JS) assert(build.endsWith(process.env.QA_EXPECT_JS), `Expected ${process.env.QA_EXPECT_JS}, got ${build}`);
  const css = await page.locator('link[rel="stylesheet"]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))); for (const asset of css) styles.add(asset);
  if (process.env.QA_EXPECT_CSS) assert(css.some(asset => asset.endsWith(process.env.QA_EXPECT_CSS)), `Expected ${process.env.QA_EXPECT_CSS}, got ${css.join(', ')}`);
  return page;
}
async function flush(page, width) {
  await activate(page, '.save-button', width); await expand(page, '.migration-tools', width); await activate(page, '[data-save-export]', width);
  const state = await saved(page); await activate(page, '.save-close', width); return state;
}
async function nativePointActivation(page, selector, width) {
  const target = page.locator(selector); await target.scrollIntoViewIfNeeded(); const box = await target.boundingBox(); assert(box);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  assert(await page.evaluate(({ point, selector }) => Boolean(document.elementFromPoint(point.x, point.y)?.closest(selector)), { point, selector }), 'Intended command is covered');
  if (width <= 920) await page.touchscreen.tap(point.x, point.y); else await page.mouse.click(point.x, point.y);
}
async function commandEntries(page, width) {
  await activate(page, '[data-store-tab="workers"]', width);
  const selectors = { store: '.command-surveyPulse', field: '[data-field-command="surveyPulse"]' }, entries = {};
  for (const [name, selector] of Object.entries(selectors)) {
    await page.locator(selector).scrollIntoViewIfNeeded(); entries[name] = await page.locator(selector).evaluate(node => ({ text: node.innerText, title: node.title, disabled: node.disabled }));
  }
  return { selectors, entries };
}
async function calibrate(page, width, grade) {
  if (await page.locator('.feedback-toast').isVisible()) await activate(page, '[data-dismiss-toast]', width);
  await expand(page, '.cache-console', width); await activate(page, '[data-calibrate]', width);
  const stop = page.locator('[data-calibration-stop]'); await stop.scrollIntoViewIfNeeded(); const box = await stop.boundingBox(); assert(box);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  assert(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[data-calibration-stop]')), point));
  const range = grade === 'perfect' ? [43, 47] : grade === 'good' ? [29, 33] : [8, 12];
  await page.waitForFunction(([low, high]) => { const position = parseFloat(document.querySelector('.calibration-track i').style.left), previous = window.__effectivePreviousNeedle; window.__effectivePreviousNeedle = position; return position >= low && position <= high && position > previous; }, range);
  if (width <= 920) await page.touchscreen.tap(point.x, point.y); else await page.keyboard.press('Enter');
  const input = await page.evaluate(() => window.__effectiveCalibrationInput.at(-1)); assert(input?.trusted);
  const score = Math.max(0, 1 - Math.abs(input.position / 100 - .5) * 2);
  assert(grade === 'perfect' ? score >= .85 : grade === 'good' ? score >= .55 && score < .85 : score < .55, `Native calibration missed ${grade}: ${JSON.stringify(input)}`);
  return { grade, input, score, receipt: await page.locator('.toast').innerText() };
}
async function check(name, state, width, run, speed = 1, random = .56) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  let page; const evidence = {};
  try { page = await open(state, width, speed, random); await run(page, evidence); evidence.finalFocus = await page.evaluate(() => { const node = document.activeElement; return { tag: node?.tagName, id: node?.id, classes: node?.className, disabled: Boolean(node?.disabled) }; }); const screenshot = `${name}.png`; await page.screenshot({ path: path.join(output, screenshot), fullPage: true }); results.push({ name, status: 'PASS', evidence, screenshot }); }
  catch (error) { const screenshot = `failed-${name}.png`; await page?.screenshot({ path: path.join(output, screenshot), fullPage: true }).catch(() => {}); results.push({ name, status: 'FAIL', evidence, error: error.stack || String(error), screenshot }); }
  finally { await page?.context().close(); }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ base, browserVersion: browser.version(), builds: [...builds], styles: [...styles], results, pageErrors, consoleErrors, blockedRequests }, null, 2)); console.log(`${results.at(-1).status} ${name}`);
}
(async () => {
  browser = await chromium.launch({ executablePath: process.env.QA_BROWSER || process.env.QA_EDGE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  for (const width of [1280, 390]) {
    for (const kind of ['permanent', 'long']) await check(`survey-${kind}-rejects-with-reason-${width}`, commandSeed(kind), width, async (page, evidence) => {
      const before = await saved(page), { entries, selectors } = await commandEntries(page, width); Object.assign(evidence, { entries, before: commandAssets(before), kind, duration });
      // Disabled controls receive a real coordinate tap/click, never force-click or dispatchEvent.
      await nativePointActivation(page, selectors.field, width); const after = await flush(page, width); evidence.after = commandAssets(after);
      assert(entries.field.disabled && entries.store.disabled, 'Both command entry points must reject a boost that cannot add value');
      assert.deepEqual(commandAssets(after), commandAssets(before));
      for (const entry of Object.values(entries)) {
        const text = `${entry.text} ${entry.title}`; assert(!/还差\s*0(?:\.0)?\s*(?:土|泥土)/.test(text));
        assert(/封顶|不再提高|不会提高|无需|无增益|覆盖|无额外收益/.test(text), `Missing a useful disabled reason: ${text}`);
      }
    });
    await check(`survey-short-tide-benefits-after-expiry-${width}`, commandSeed('short'), width, async (page, evidence) => {
      const { entries, selectors } = await commandEntries(page, width); assert(!entries.field.disabled && !entries.store.disabled);
      for (const entry of Object.values(entries)) assert.match(entry.text, /潮汐结束后/);
      const before = await saved(page); assert(before.eventSeconds > 0); const cost = game.fieldCommandCost(before, 'surveyPulse');
      await activate(page, width <= 920 ? selectors.field : selectors.store, width); const started = await saved(page);
      Object.assign(evidence, { entries, before: commandAssets(before), cost, duration, started: commandAssets(started), initialEventSeconds: started.eventSeconds });
      assert(started.eventSeconds > 0, 'Command must start while the tide is still active'); assert.equal(before.dirt - started.dirt, cost); assert.equal(started.runStats.commandsUsed, before.runStats.commandsUsed + 1); assert(started.boosts.find > duration - 1 && started.boosts.find <= duration);
      await page.waitForFunction(() => document.querySelector('.event-line').hidden, null, { timeout: 10000 });
      const after = await flush(page, width), actual = game.getStats(after).findChance, withoutBoost = game.getStats({ ...after, boosts: { ...after.boosts, find: 0 } }).findChance;
      Object.assign(evidence, { after: commandAssets(after), activeEvent: after.activeEvent, actualFind: actual, withoutBoost });
      assert.equal(after.activeEvent, null); assert(after.boosts.find > 0); assert(actual > withoutBoost); assert.equal(actual, .92);
      await expand(page, '.hud-details', width); assert.equal(await page.locator('#find').innerText(), '92%');
    }, 4);
    await check(`combo-engineer-and-shovel-arc-${width}`, structuredClone(comboSeed), width, async (page, evidence) => {
      await expand(page, '.hud-details', width); const state = await flush(page, width);
      const visible = parseFloat((await page.locator('#combo').innerText()).replace('×', ''));
      const rate = .018 + state.tools.resonator * .005 * (1 + state.workers.engineer * .08) + state.skills.combo * .004 + state.skills.shovelArc * .003;
      const expected = 1 + Math.min(25, state.combo) * rate, actualDamageRatio = game.getStats(state).clickDamage / game.getStats({ ...state, combo: 0 }).clickDamage;
      Object.assign(evidence, { visible, combo: state.combo, rate, expected, actualDamageRatio, roundingAndUiFrameTolerance: .03 });
      assert(Math.abs(actualDamageRatio - expected) < 1e-10); assert(Math.abs(visible - expected) < .03, `Combo UI ${visible} does not match actual ${expected}`);
    });
    await check(`core-stops-hud-and-hides-old-boosts-${width}`, coreSeed(), width, async (page, evidence) => {
      await activate(page, '[data-completion-dismiss]', width);
      await expand(page, '.hud-details', width);
      const readout = await page.locator('.hud-detail-card').innerText(), boostsHidden = await page.locator('.boost-status').isHidden(), retained = await flush(page, width);
      Object.assign(evidence, { readout, boostsHidden, retainedBoosts: retained.boosts, configuredPower: game.getStats(retained).autoDamage });
      assert(retained.boosts.damage > 0 && retained.boosts.yield > 0 && retained.boosts.find > 0); assert(game.getStats(retained).autoDamage > 0, 'Stopping the HUD must not erase saved bonuses or global build statistics');
      assert.equal(await page.locator('#dps').innerText(), '0.0'); assert.equal(await page.locator('#click').innerText(), '0.0'); assert.equal(await page.locator('#find').innerText(), '已停止'); assert.equal(await page.locator('#combo').innerText(), '已停止'); assert(boostsHidden);
      assert(await page.locator('[data-work-status]').isVisible()); assert.match(await page.locator('[data-work-status]').innerText(), /本轮已完成.*作业已停止/);
      evidence.workStatusReadable = await page.locator('[data-work-status]').evaluate(node => { const box = node.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return box.top >= 0 && box.bottom <= innerHeight && Boolean(hit && node.contains(hit)); });
      assert(evidence.workStatusReadable, 'Completion or another surface covers the stopped-work message');
      evidence.metricReadability = {};
      for (const selector of ['#click', '#dps', '#find', '#combo']) {
        const visibility = await page.locator(selector).evaluate(node => { const box = node.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return { text: node.textContent, textLines: [...node.getClientRects()].filter(rect => rect.width > 0).length, insideViewport: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight, hit: hit?.id || hit?.className, uncovered: Boolean(hit && node.contains(hit)) }; });
        evidence.metricReadability[selector] = visibility; assert(visibility.insideViewport && visibility.uncovered && visibility.textLines === 1, `HUD ${selector} is covered or split: ${JSON.stringify(visibility)}`);
      }
      assert.equal(await page.locator('[data-quick-auto]').innerText(), '已停止');
      const expectedNote = '本轮挖掘已停止，挖掘能力仅供参考；工具、工人和技能会在下一轮重置。', note = page.locator('.next-goal-summary');
      assert((await note.innerText()).includes(expectedNote)); assert.equal(await page.locator('.next-goal').getAttribute('title'), expectedNote);
      await note.scrollIntoViewIfNeeded();
      evidence.coreNextGoal = await note.evaluate(node => { const box = node.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return { text: node.textContent, fullText: node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1, insideViewport: box.top >= 0 && box.bottom <= innerHeight, uncovered: Boolean(hit && node.contains(hit)) }; });
      assert(evidence.coreNextGoal.fullText && evidence.coreNextGoal.insideViewport && evidence.coreNextGoal.uncovered, 'Core reference-only guidance is clipped or covered');
      evidence.coreNextGoal.screenshot = `core-next-goal-note-${width}.png`; await page.screenshot({ path: path.join(output, evidence.coreNextGoal.screenshot) });
    });
  }
  for (const [mode, success, width] of [['push', true, 1280], ['push', false, 390], ['decode', true, 390], ['decode', false, 1280]]) await check(`core-${mode}-${success ? 'success' : 'failure'}-${width}`, coreSeed(), width, async (page, evidence) => {
    await expand(page, '.event-line', width); const before = await saved(page); evidence.before = { caches: before.sealedCaches, inventory: before.inventory, boosts: before.boosts, health: before.blockHealth };
    if (mode === 'push') await activate(page, '[data-event-choice="push"]', width);
    else {
      await activate(page, '[data-event-decode]', width);
      const sequence = (await page.locator('.spectrum-panel > b').innerText()).split(' → ').map(value => Number(value) - 1); assert.equal(sequence.length, 3);
      await page.waitForFunction(() => !document.querySelector('[data-tone="0"]').disabled);
      const response = success ? sequence : [(sequence[0] + 1) % 3, ...sequence.slice(1)]; evidence.sequence = sequence; evidence.response = response;
      for (const tone of response) await activate(page, `[data-tone="${tone}"]`, width);
    }
    const after = await saved(page), receipt = await page.locator('.toast').innerText(); Object.assign(evidence, { after: { caches: after.sealedCaches, inventory: after.inventory, boosts: after.boosts, health: after.blockHealth }, receipt });
    assert(await page.locator('.cargo-toggle').evaluate(node => node === document.activeElement), 'Completed event must return focus to an available control');
    assert.equal(after.activeEvent, null); assert.equal(after.blockHealth, 0);
    for (const kind of ['damage', 'yield', 'find']) assert(after.boosts[kind] <= before.boosts[kind], `Completed event added a new ${kind} boost`);
    if (success) { assert.equal(after.sealedCaches - before.sealedCaches, mode === 'push' ? 1 : 2); assert.equal(game.getStats(after).inventoryCount - game.getStats(before).inventoryCount, 1); assert(!/秒|强化|超载/.test(receipt), 'Receipt promises inactive work bonuses'); }
    else { assert.equal(after.sealedCaches, before.sealedCaches); assert.deepEqual(after.inventory, before.inventory); assert(!/提高|耐久|扰动/.test(receipt), 'Failure claims nonexistent rock reinforcement'); }
  }, 1, mode === 'push' && !success ? .99 : .56);
  await check('full-bag-perfect-then-good-preserves-second-box-1280', fullCacheSeed(), 1280, async (page, evidence) => {
    const initial = await saved(page); evidence.first = await calibrate(page, 1280, 'perfect'); const first = await saved(page);
    assert.equal(first.sealedCaches, initial.sealedCaches - 1); assert.equal(first.runStats.cachesOpened, initial.runStats.cachesOpened + 1); assert(first.boosts.damage > 89 && first.boosts.find > 89); assert.deepEqual(first.inventory, initial.inventory);
    await page.waitForTimeout(2100); const before = await flush(page, 1280); assert(before.boosts.find > 60 && before.boosts.find < 90);
    evidence.second = await calibrate(page, 1280, 'good'); const after = await saved(page); Object.assign(evidence, { before, after });
    assert(await page.locator('[data-calibrate]').evaluate(node => node === document.activeElement));
    assert.equal(after.sealedCaches, before.sealedCaches); assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened); assert.equal(after.dirt, before.dirt); assert.deepEqual(after.inventory, before.inventory);
    assert(after.boosts.find <= before.boosts.find && after.boosts.find > 60); assert.match(evidence.second.receipt, /保留/);
  });
  const longPower = seed(); longPower.sealedCaches = 2; longPower.boosts.damage = 65;
  await check('power-rejects-long-window-then-can-really-extend-390', longPower, 390, async (page, evidence) => {
    await expand(page, '.cache-console', 390); const button = page.locator('[data-cache="power"]'), before = await saved(page);
    evidence.initialText = await button.innerText(); assert(await button.isDisabled());
    await nativePointActivation(page, '[data-cache="power"]', 390); const rejected = await flush(page, 390);
    assert.equal(rejected.sealedCaches, before.sealedCaches); assert.equal(rejected.runStats.cachesOpened, before.runStats.cachesOpened);
    await page.waitForFunction(() => !document.querySelector('[data-cache="power"]').disabled, null, { timeout: 8000 });
    const eligible = await flush(page, 390); assert(eligible.boosts.damage < 60 && eligible.boosts.damage > 0);
    await activate(page, '[data-cache="power"]', 390); const extended = await saved(page); Object.assign(evidence, { rejected, eligible, extended });
    assert.equal(extended.sealedCaches, eligible.sealedCaches - 1); assert.equal(extended.runStats.cachesOpened, eligible.runStats.cachesOpened + 1); assert(extended.boosts.damage > 59.8 && extended.boosts.damage > eligible.boosts.damage);
  });
  const coveredCache = commandSeed('long'); coveredCache.layerIndex = 6; coveredCache.blockHealth = game.blockHealth(game.LAYERS[6], 0); coveredCache.sealedCaches = 1; coveredCache.boosts.damage = 120;
  for (const item of game.TREASURES.slice(0, 10)) { coveredCache.inventory[item.id] = 1; coveredCache.discoveries.push(item.id); }
  assert.equal(game.getStats(coveredCache).findChance, .92); assert(game.getStats({ ...coveredCache, activeEvent: null }).findChance < .92);
  await check('perfect-covered-by-tide-and-damage-preserves-box-390', coveredCache, 390, async (page, evidence) => {
    const before = await saved(page); evidence.input = await calibrate(page, 390, 'perfect'); const after = await saved(page); Object.assign(evidence, { before, after });
    assert(await page.locator('[data-calibrate]').evaluate(node => node === document.activeElement));
    assert(after.eventSeconds > 90 && after.boosts.damage > 90); assert.equal(after.boosts.find, 0);
    assert.equal(after.sealedCaches, before.sealedCaches); assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened); assert.deepEqual(after.inventory, before.inventory); assert.equal(after.dirt, before.dirt); assert.match(evidence.input.receipt, /保留/);
  });
  const longOffset = fullCacheSeed(); longOffset.boosts = { damage: 120, yield: 120, find: 120 };
  await check('offset-still-pays-dirt-despite-existing-long-bonuses-1280', longOffset, 1280, async (page, evidence) => {
    const before = await saved(page); evidence.input = await calibrate(page, 1280, 'miss'); const after = await saved(page); Object.assign(evidence, { before, after });
    assert.equal(after.dirt - before.dirt, Math.round(game.getLayerDirt(before) * 8)); assert.equal(after.sealedCaches, before.sealedCaches - 1); assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened + 1); assert.deepEqual(after.inventory, before.inventory);
  });
  if (pageErrors.length || consoleErrors.length || results.some(row => row.status === 'FAIL')) process.exitCode = 1;
  await closeBrowser();
})().catch(async error => { console.error(error); process.exitCode = 1; await closeBrowser(); });
