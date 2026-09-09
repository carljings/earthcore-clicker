// Fixed reward randomness; layout, timers, mouse and keyboard events remain native.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto'), { buildSync } = require('esbuild'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-10/input-layout';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const expectedJs = process.env.QA_EXPECTED_JS, expectedSha = process.env.QA_EXPECTED_SHA256;
assert(expectedJs && expectedSha, 'Provide the frozen JavaScript filename and SHA-256');
fs.mkdirSync(output, { recursive: true });
const bundle = path.join(output, 'fixture-engine.cjs');
buildSync({ stdin: { contents: 'export { createInitialState } from "./src/game/state"; export { BADGES } from "./src/game/content"; export { getStats } from "./src/game/math";', resolveDir: root, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const game = require(bundle), results = [], pageErrors = [], consoleErrors = [], blockedRequests = [], modules = [];
const fixture = game.createInitialState(0); fixture.badges = game.BADGES.map(badge => badge.id); fixture.skills.cacheHunting = 4; fixture.blockHealth = 5;
assert.equal(game.getStats(fixture).cacheChance, .098); assert.equal(game.getStats(fixture).findChance, .08);
fs.writeFileSync(path.join(output, 'fixture.json'), JSON.stringify({ state: fixture, cacheEntropy: .09, controlEntropy: .99 }, null, 2));
let browser, activeCase, traces;
const saved = page => page.evaluate(() => {
  document.querySelector('[data-save-export]').click(); const state = JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));
  return { dirt: state.dirt, terrain: state.terrain, sealedCaches: state.sealedCaches, blocksBroken: state.runStats.blocksBroken };
});
const snapshot = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ base, browserVersion: browser.version(), expectedJs, expectedSha, boundary: 'Isolated source fixture; Math.random is .09 to guarantee a cache without treasure or .99 to prevent it. Native timers and trusted mouse/keyboard input. Only blur/hidden cleanup uses explicitly labelled lifecycle event injection. No accounts or API writes.', results, pageErrors, consoleErrors, blockedRequests, modules }, null, 2));

async function open(cache = true) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 844 }, serviceWorkers: 'block' });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== new URL(base).origin || /\/app-api(?:\/|$)/.test(url.pathname) || !['GET', 'HEAD'].includes(request.method())) { blockedRequests.push({ method: request.method(), url: request.url() }); return route.abort(); }
    if (/\/assets\/index-[^/]+\.js$/.test(url.pathname)) {
      try {
        const response = await route.fetch({ maxRedirects: 0 }), sha256 = createHash('sha256').update(await response.body()).digest('hex');
        const asset = { name: path.basename(url.pathname), sha256, status: response.status() }; modules.push(asset);
        assert.equal(asset.name, expectedJs); assert.equal(sha256, expectedSha); return route.fulfill({ response });
      } catch (error) { pageErrors.push({ test: activeCase, message: `Asset validation: ${error.message}` }); return route.abort(); }
    }
    return route.continue();
  });
  await context.addInitScript(({ state, entropy }) => {
    state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state));
    for (const key of ['music', 'sound']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
    Math.random = () => entropy;
  }, { state: structuredClone(fixture), entropy: cache ? .09 : .99 });
  const page = await context.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', error => pageErrors.push({ test: activeCase, message: error.message }));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push({ test: activeCase, message: message.text() }); });
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor(); await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const brief = node => node === window ? 'window' : node === document ? 'document' : node?.getAttribute?.('class') || node?.tagName || null;
    window.layoutTrace = []; const started = performance.now();
    window.recordLayout = (name, event) => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
      const entry = { name, time: performance.now() - started, instruction: rect('.drill-instruction'), field: rect('.field-surface'), stage: rect('.stage-actions'), cacheCount: Number(document.querySelector('#cacheCount').textContent), focus: brief(document.activeElement), hidden: document.hidden, scrollX, scrollY };
      if (event) Object.assign(entry, { type: event.type, target: brief(event.target), related: brief(event.relatedTarget), id: event.pointerId, buttons: event.buttons, x: event.clientX, y: event.clientY, code: event.code, trusted: event.isTrusted, prevented: event.defaultPrevented });
      window.layoutTrace.push(entry); return entry;
    };
    for (const type of ['pointerdown', 'pointerup', 'pointerleave', 'pointermove', 'pointercancel', 'keydown', 'keyup', 'blur', 'visibilitychange']) window.addEventListener(type, event => window.recordLayout('event', event), true);
    for (const type of ['keydown', 'keyup']) window.addEventListener(type, event => window.recordLayout('after-key-handler', event));
    new ResizeObserver(() => window.recordLayout('field-resize')).observe(document.querySelector('.field-surface'));
  });
  traces.push(page);
  return page;
}
async function checkpoint(page, name) { return { name, state: await saved(page), layout: await page.evaluate(name => window.recordLayout(name), name) }; }
async function press(page) {
  await page.locator('.drill-instruction').focus(); const before = await checkpoint(page, 'before-down'), rect = before.layout.instruction;
  const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  await page.mouse.move(point.x, point.y); await page.mouse.down(); return { before, point };
}
async function changedWhileHeld(page, before) {
  await page.waitForFunction(() => Number(document.querySelector('#cacheCount').textContent) > 0);
  await page.waitForFunction(() => window.layoutTrace.some(entry => entry.type === 'pointerleave' && entry.target === 'drill-instruction' && entry.trusted && entry.buttons === 1));
  const after = await checkpoint(page, 'cache-visible');
  assert.equal(before.state.sealedCaches, 0); assert(after.state.sealedCaches > 0);
  assert(after.layout.stage.height > before.layout.stage.height); assert(after.layout.instruction.top < before.layout.instruction.top - 20, 'The regression must retain the real layout movement');
  assert(before.layout.instruction.y + before.layout.instruction.height / 2 > after.layout.instruction.bottom, 'The stationary original pointer must now be outside the moved button');
  return after;
}
async function continued(page, before) {
  await page.waitForTimeout(650); const after = await checkpoint(page, 'still-held');
  assert(after.state.dirt > before.state.dirt, 'The owning pointer must keep digging after the layout-only leave'); assert.notDeepEqual(after.state.terrain, before.state.terrain);
  return after;
}
async function stopped(page) {
  const before = await checkpoint(page, 'stopped'); await page.waitForTimeout(650); const after = await checkpoint(page, 'still-stopped');
  assert.deepEqual(after.state, before.state, 'Stopped input must not keep changing income, terrain or rewards'); return after;
}
async function restart(page, previous) {
  const { before, point } = await press(page); assert(before.layout.instruction.bottom < previous.before.layout.instruction.top, 'The new target must be outside the original held bounds');
  await page.mouse.move(point.x + 1, point.y); // Real movement within the new bounds must not reuse stale old bounds.
  const growing = await continued(page, before);
  await page.mouse.move(previous.point.x, previous.point.y); await stopped(page); // The old bounds must not keep the new hold alive.
  await page.mouse.up(); return growing;
}
async function check(name, run) {
  activeCase = name; traces = []; const errorStart = pageErrors.length, started = Date.now();
  try { const evidence = await run(); assert.equal(pageErrors.length, errorStart); results.push({ name, status: 'PASS', seconds: (Date.now() - started) / 1000, evidence }); }
  catch (error) { results.push({ name, status: 'FAIL', error: error.stack }); }
  finally {
    for (const [index, page] of traces.entries()) {
      if (page.isClosed()) continue;
      fs.writeFileSync(path.join(output, `${name}-${index}-trace.json`), JSON.stringify(await page.evaluate(() => window.layoutTrace), null, 2));
      await page.screenshot({ path: path.join(output, `${name}-${index}.png`) });
    }
    await Promise.all(browser.contexts().map(context => context.close())); snapshot();
  }
  console.log(JSON.stringify(results.at(-1)));
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_BROWSER || process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  for (const space of [false, true]) await check(space ? 'cache-with-space-keeps-pointer-hold' : 'cache-keeps-pointer-hold', async () => {
    const page = await open(), pressState = await press(page), changed = await changedWhileHeld(page, pressState.before);
    if (space) await page.keyboard.press('Space');
    const holding = await checkpoint(page, 'after-optional-space'), after = await continued(page, holding); await page.mouse.up(); await stopped(page);
    return { point: pressState.point, before: pressState.before, changed, after, space };
  });
  await check('no-cache-control-keeps-pointer-hold', async () => {
    const page = await open(false), pressState = await press(page); await page.waitForTimeout(500);
    const holding = await checkpoint(page, 'holding'), after = await continued(page, holding); await page.mouse.up(); await stopped(page);
    assert.equal(after.state.sealedCaches, 0); assert.equal(after.layout.stage.height, 0); assert.equal(after.layout.instruction.top, pressState.before.layout.instruction.top);
    assert(!await page.evaluate(() => window.layoutTrace.some(entry => entry.type === 'pointerleave' && entry.target === 'drill-instruction' && entry.buttons === 1)));
    return { before: pressState.before, after };
  });
  await check('drag-outside-original-bounds-stops', async () => {
    const page = await open(), pressState = await press(page); const changed = await changedWhileHeld(page, pressState.before); await continued(page, changed);
    const outside = { x: pressState.before.layout.instruction.left - 20, y: pressState.point.y };
    assert(outside.x < changed.layout.instruction.left); await page.mouse.move(outside.x, outside.y);
    assert(await page.evaluate(point => window.layoutTrace.some(entry => entry.type === 'pointermove' && entry.trusted && entry.buttons === 1 && Math.abs(entry.x - point.x) < 1 && Math.abs(entry.y - point.y) < 1), outside));
    const stoppedState = await stopped(page); await page.mouse.up();
    return { originalBounds: pressState.before.layout.instruction, changed, stopped: stoppedState };
  });
  await check('release-stops-and-new-position-restarts', async () => {
    const page = await open(), pressState = await press(page); await changedWhileHeld(page, pressState.before);
    await page.mouse.up(); const released = await stopped(page), restarted = await restart(page, pressState);
    assert(restarted.state.dirt > released.state.dirt); return { released, restarted };
  });
  await check('injected-blur-and-hidden-clear-held-bounds', async () => {
    const evidence = [];
    for (const interruption of ['blur', 'hidden']) {
      const page = await open(), pressState = await press(page); await changedWhileHeld(page, pressState.before);
      await page.evaluate(interruption => {
        if (interruption === 'blur') window.dispatchEvent(new Event('blur'));
        else { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); }
      }, interruption);
      const interrupted = await stopped(page);
      if (interruption === 'hidden') await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
      await page.mouse.up(); const restarted = await restart(page, pressState);
      evidence.push({ interruption, lifecycleEventInjection: true, interrupted, restarted });
    }
    return evidence;
  });
  snapshot(); await browser.close();
  if (results.length !== 6 || results.some(result => result.status === 'FAIL') || pageErrors.length || consoleErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
