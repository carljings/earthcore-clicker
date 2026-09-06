// Focused discovery/navigation QA. Every case owns an anonymous browser context.
// Fixtures initialize localStorage only; gameplay and timing remain unmodified.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-discovery-qa';
const base = process.env.QA_URL || 'http://127.0.0.1:4175/earthcore/';
fs.mkdirSync(output, { recursive: true });
const fixtures = JSON.parse(fs.readFileSync(path.join(output, 'fixtures.json')));
const results = [], pageErrors = [], consoleErrors = []; let browser;
const nav = '[data-mobile-tab="discoveries"]';
function seed(overrides = {}) {
  const state = structuredClone(fixtures.live);
  for (const group of ['tools', 'workers', 'skills', 'research', 'inventory']) for (const id in state[group]) state[group][id] = 0;
  return Object.assign(state, { dirt: 5000, sealedCaches: 3, activeEvent: '化石富集', eventSeconds: 120, boosts: { damage: 0, yield: 0, find: 0 }, combo: 0, coresReached: 0 }, overrides);
}
async function open(state = seed(), width = 390, height = 667, speed = 1) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 920 });
  await context.addInitScript(({ state, speed }) => {
    if (!localStorage.getItem('earthcore-clicker-save-v2')) {
      state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state));
      for (const key of ['music', 'sound', 'reduced-motion']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
      localStorage.setItem('earthcore-clicker-game-speed-v1', String(speed));
    }
  }, { state, speed });
  const page = await context.newPage(); page.setDefaultTimeout(5000);
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(`${m.text()} @ ${m.location().url}`); });
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor(); await page.evaluate(() => document.fonts.ready);
  return page;
}
// Export runs the existing save action to flush a read snapshot; no state is injected.
const saved = page => page.evaluate(() => { document.querySelector('[data-save-export]').click(); return { at: performance.now(), state: JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')) }; });
const rect = (page, selector) => page.locator(selector).evaluate(n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; });
const focused = (page, selector) => page.locator(selector).evaluate(n => n === document.activeElement);
const isOpen = (page, selector) => page.locator(selector).evaluate(n => n.open);
async function expand(page, selector) { if (!await isOpen(page, selector)) await page.locator(`${selector}>summary`).click(); }
const visibleDock = page => page.locator('.mobile-dock button').evaluateAll(nodes => nodes.filter(n => n.checkVisibility()).map(n => { const r = n.getBoundingClientRect(); return { tab: n.dataset.mobileTab, text: n.textContent.trim(), width: r.width, height: r.height }; }));
async function reachable(page, selector) {
  const evidence = await page.locator(selector).evaluate(n => {
    const r = n.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
    return { x, y, width: r.width, height: r.height, hit: n.contains(top), top: top?.className, inViewport: x >= 0 && x < innerWidth && y >= 0 && y < innerHeight };
  });
  assert(evidence.inViewport && evidence.hit, `${selector} not reachable: ${JSON.stringify(evidence)}`); return evidence;
}
async function snapshot(page, name) { const file = `${name}.png`; await page.screenshot({ path: path.join(output, file) }); return file; }
function unchanged(before, after) {
  for (const key of ['dirt', 'sealedCaches', 'blockHealth', 'terrain', 'tools', 'workers', 'inventory', 'research', 'skills', 'runStats']) assert.deepEqual(after[key], before[key], `Navigation changed ${key}`);
}
async function check(name, action) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  const started = Date.now(), errorsBefore = pageErrors.length;
  try { const evidence = await action(); assert.equal(pageErrors.length, errorsBefore, 'Browser pageerror'); results.push({ name, status: 'PASS', evidence, seconds: (Date.now() - started) / 1000 }); }
  catch (e) {
    const page = browser.contexts().at(-1)?.pages().at(-1), screenshot = `failed-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    const context = page ? await page.evaluate(() => ({ scrollY, focusedTag: document.activeElement?.tagName, focusedMobileTab: document.activeElement?.getAttribute('data-mobile-tab'), skillMode: document.querySelector('.store-panel')?.classList.contains('skill-mode') })).catch(() => null) : null;
    if (page) await page.screenshot({ path: path.join(output, screenshot), fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', error: e.stack || e.message, context, screenshot });
  }
  await Promise.all(browser.contexts().map(c => c.close()));
  fs.writeFileSync(path.join(output, 'discovery-results.json'), JSON.stringify({ base, method: 'Isolated fixture contexts; real UI input and native wall-clock timing; existing export action only flushes read snapshots', results, pageErrors, consoleErrors }, null, 2));
  console.log(JSON.stringify(results.at(-1)));
}
async function assertFieldReturn(page) {
  assert(!await page.locator('.store-panel').evaluate(n => n.classList.contains('skill-mode')));
  assert.equal(await page.evaluate(() => scrollY), 0); await reachable(page, '.drill-canvas');
  assert.equal(await page.locator('[data-mobile-tab="field"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-store-tab="workers"]').getAttribute('aria-selected'), 'true');
  assert(await focused(page, '.drill-canvas'));
  return { scrollY: 0, storeCategory: 'workers', dock: 'field', canvas: await rect(page, '.drill-canvas') };
}
(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', args: ['--no-proxy-server'] });
  for (const [width, height] of [[390, 667], [390, 844], [1280, 720]]) await check(`layout ${width}x${height} discoveries and calibration`, async () => {
    const state = seed(); state.workers.hauler = 1; // Show field commands without automated digging.
    const page = await open(state, width, height), evidence = [];
    assert(await page.locator('.scene-label').isHidden(), 'Scene label overlaps the canvas cache entry');
    evidence.push({ phase: 'collapsed', canvas: await rect(page, '.drill-canvas'), screenshot: await snapshot(page, `discovery-${width}x${height}-collapsed`) });
    if (width > 920) {
      const before = (await saved(page)).state, box = await rect(page, '.drill-canvas');
      await page.mouse.click(box.x + box.width * .68, box.y + box.height * .24);
      assert(await isOpen(page, '.cache-console')); assert(await focused(page, '.cache-summary')); unchanged(before, (await saved(page)).state);
    } else await expand(page, '.cache-console');
    await expand(page, '.event-line');
    evidence.push({ phase: 'expanded', canvas: await rect(page, '.drill-canvas'), screenshot: await snapshot(page, `discovery-${width}x${height}-expanded`) });
    await page.locator('[data-calibrate]').click();
    const calibration = await rect(page, '.drill-canvas'); await reachable(page, '[data-calibration-stop]');
    evidence.push({ phase: 'calibration', canvas: calibration, screenshot: await snapshot(page, `discovery-${width}x${height}-calibration`) });
    if (width > 920) {
      assert(calibration.height >= 260, `Desktop canvas shrunk to ${calibration.height}px`);
      const actions = await rect(page, '.stage-actions'); await page.mouse.move(actions.x + actions.width / 2, actions.y + actions.height / 2); await page.mouse.wheel(0, -500); await page.waitForTimeout(150);
      const afterScroll = await rect(page, '.drill-canvas'); assert(Math.abs(afterScroll.y - calibration.y) <= 1); assert(Math.abs(afterScroll.height - calibration.height) <= 1); evidence.push({ phase: 'inner-scroll', canvas: afterScroll });
    } else for (const entry of evidence) assert(Math.abs(entry.canvas.height - evidence[0].canvas.height) <= 1, 'Mobile disclosure resized field');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'Horizontal overflow'); return evidence;
  });
  await check('320px sixth dock item has full touch targets', async () => {
    const page = await open(seed(), 320, 667), dock = await visibleDock(page);
    assert.equal(dock.length, 6); assert(dock.every(n => n.width >= 44 && n.height >= 44), JSON.stringify(dock));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await reachable(page, nav); assert(await page.locator('.scene-label').isHidden(), 'Scene label overlaps the canvas cache entry');
    const before = (await saved(page)).state, box = await rect(page, '.drill-canvas'), screenshot = await snapshot(page, 'dock-320-six-items');
    await page.mouse.click(box.x + box.width * .68, box.y + box.height * .24);
    assert(await isOpen(page, '.cache-console')); assert(await focused(page, '.cache-summary')); await reachable(page, '.cache-summary'); unchanged(before, (await saved(page)).state);
    return { dock, screenshot, sceneLabelHidden: true, canvasCacheOpenedWithoutSpending: true };
  });
  await check('canvas cache click opens existing summary without digging or spending', async () => {
    const evidence = [];
    for (const [width, height] of [[390, 667], [390, 844], [1280, 720]]) {
      const page = await open(seed({ activeEvent: null, eventSeconds: 0 }), width, height), before = (await saved(page)).state, box = await rect(page, '.drill-canvas');
      await page.mouse.click(box.x + box.width * .68, box.y + box.height * .24); await page.waitForTimeout(300);
      assert(await isOpen(page, '.cache-console')); assert(await focused(page, '.cache-summary')); await reachable(page, '.cache-summary');
      const after = (await saved(page)).state; unchanged(before, after); assert.equal(await page.locator('.cache-console').count(), 1);
      evidence.push({ viewport: `${width}x${height}`, canvasClick: { x: box.x + box.width * .68, y: box.y + box.height * .24 }, caches: after.sealedCaches, dirt: after.dirt, blockHealth: after.blockHealth }); await page.context().close();
    }
    return evidence;
  });
  await check('native summary remains operable with keyboard Space', async () => {
    const page = await open(seed({ activeEvent: null, eventSeconds: 0 })), before = (await saved(page)).state;
    await page.locator('.cache-summary').focus(); await page.keyboard.press('Space'); assert(await isOpen(page, '.cache-console'));
    await page.keyboard.press('Space'); assert(!await isOpen(page, '.cache-console')); unchanged(before, (await saved(page)).state);
    return { nativeDisclosureToggled: true, noDigOrSpend: true };
  });
  for (const method of ['button', 'Escape']) await check(`workers to skills then ${method} returns to field`, async () => {
    const page = await open(seed(), 390, method === 'button' ? 667 : 844);
    await page.locator('[data-mobile-tab="workers"]').click(); await page.locator('[data-mobile-tab="skills"]').click();
    assert(await page.locator('.store-panel').evaluate(n => n.classList.contains('skill-mode')));
    if (method === 'button') await page.locator('[data-skill-close]').click(); else await page.keyboard.press('Escape');
    const mobile = await assertFieldReturn(page);
    if (method === 'button') return mobile;
    // Desktop keeps the header reachable while the skill map is open, so this
    // exercises the native confirmation through its real button, not showModal().
    await page.context().close(); const desktop = await open(seed(), 1280, 720);
    await desktop.locator('[data-store-tab="workers"]').click(); await desktop.locator('[data-store-tab="skills"]').click(); await desktop.locator('.clear-button').click();
    assert(await desktop.locator('.confirm-dialog').evaluate(n => n.open)); await desktop.keyboard.press('Escape');
    await desktop.waitForFunction(() => !document.querySelector('.confirm-dialog').open);
    assert(await desktop.locator('.store-panel').evaluate(n => n.classList.contains('skill-mode')), 'Dialog Escape also closed skills');
    await desktop.keyboard.press('Escape'); const afterDialog = await assertFieldReturn(desktop);
    return { mobile, dialogEscapePreservedSkills: true, afterDialog };
  });
  for (const [width, height] of [[390, 667], [390, 844], [1280, 720]]) await check(`x4 first descent ${width}x${height} opens reachable event`, async () => {
    const page = await open(seed({ sealedCaches: 1, activeEvent: null, eventSeconds: 0, awaitingDescent: true }), width, height, 4);
    const descend = await rect(page, '.descend-button'); await page.mouse.click(descend.x + descend.width / 2, descend.y + descend.height / 2);
    assert(await isOpen(page, '.event-line')); assert(await focused(page, '.event-summary')); assert(await page.locator('.feedback-toast').isHidden());
    const entry = await reachable(page, '.event-summary'); await reachable(page, '[data-event-choice="secure"]'); await reachable(page, '[data-event-speed="1"]');
    assert.equal(await page.locator('button[data-game-speed="4"]').getAttribute('aria-pressed'), 'true', 'Descent silently changed speed');
    const before = await saved(page); assert(before.state.eventSeconds <= 18 && before.state.eventSeconds > 12);
    await page.locator('[data-event-speed="1"]').click(); const after = await saved(page);
    assert(after.state.eventSeconds <= before.state.eventSeconds); assert.equal(await page.locator('button[data-game-speed="1"]').getAttribute('aria-pressed'), 'true');
    const screenshot = await snapshot(page, `descent-${width}x${height}-event`); await page.locator('[data-event-choice="secure"]').click();
    assert.equal((await saved(page)).state.activeEvent, null); return { entry, before: before.state.eventSeconds, after: after.state.eventSeconds, screenshot };
  });
  await check('explicit x1 reading speed preserves remaining time and x4 can resume', async () => {
    const page = await open(seed(), 390, 844, 4); await page.locator(nav).click();
    const rates = [];
    for (const speed of [4, 1, 4]) {
      const beforeSwitch = await saved(page);
      if (speed === 1) await page.locator('[data-event-speed="1"]').click();
      else if (rates.length) { await page.locator('[data-mobile-tab="field"]').click(); await page.locator('button[data-game-speed="4"]').click(); await page.locator(nav).click(); }
      const start = await saved(page); assert(start.state.eventSeconds <= beforeSwitch.state.eventSeconds, 'Speed switch refilled event');
      await page.waitForTimeout(1250); const end = await saved(page), wall = (end.at - start.at) / 1000, rate = (start.state.eventSeconds - end.state.eventSeconds) / wall;
      assert(Math.abs(rate - speed) < .3, `Expected x${speed}, observed ${rate}`); rates.push({ speed, wall, rate, remaining: end.state.eventSeconds });
    }
    return rates;
  });
  await check('discovery navigation works from shop and skills and clears toast', async () => {
    const page = await open(seed()); await expand(page, '.cache-console'); await page.locator('[data-cache="power"]').click(); assert(await page.locator('.feedback-toast').isVisible());
    const evidence = [];
    for (const tab of ['workers', 'skills']) {
      await page.locator(`[data-mobile-tab="${tab}"]`).click(); await reachable(page, nav); assert.match(await page.locator(nav).innerText(), /事件/);
      await page.locator(nav).click(); assert(await isOpen(page, '.event-line')); assert(await focused(page, '.event-summary')); assert(await page.locator('.feedback-toast').isHidden());
      assert(!await page.locator('.store-panel').evaluate(n => n.classList.contains('skill-mode'))); evidence.push({ from: tab, event: await reachable(page, '.event-summary') });
    }
    return evidence;
  });
  await check('consuming event and final cache restores five normal navigation items', async () => {
    const page = await open(seed({ sealedCaches: 1 })); await page.locator(nav).click(); await page.locator('[data-event-choice="secure"]').click();
    assert.match(await page.locator(nav).innerText(), /宝箱/); await page.locator(nav).click(); assert(await focused(page, '.cache-summary'));
    await page.locator('[data-cache="power"]').click(); assert(await page.locator(nav).isHidden()); const dock = await visibleDock(page); assert.equal(dock.length, 5);
    const state = (await saved(page)).state; assert.equal(state.sealedCaches, 0); assert.equal(state.activeEvent, null); assert.equal(state.runStats.cachesOpened, 1);
    await page.locator('[data-mobile-tab="workers"]').click(); assert.equal(await page.locator('[data-store-tab="workers"]').getAttribute('aria-selected'), 'true');
    await page.locator('[data-mobile-tab="field"]').click(); assert.equal(await page.evaluate(() => scrollY), 0); return { dock, caches: state.sealedCaches, opened: state.runStats.cachesOpened };
  });
  await check('expired event ignores stale discovery activation without hidden panel opening', async () => {
    const page = await open(seed({ sealedCaches: 0, eventSeconds: 2 })); await page.locator('[data-mobile-tab="workers"]').click(); await page.locator(nav).focus(); assert(await focused(page, nav));
    await page.waitForFunction(() => document.querySelector('.event-line').hidden, null, { timeout: 4000 });
    assert(await focused(page, '[data-mobile-tab="field"]'), 'Expiry lost discovery focus instead of returning it to the visible field button');
    assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), 'BODY');
    const before = (await saved(page)).state; assert(await page.locator(nav).isHidden());
    // Model a queued activation on the old node after its event has expired.
    await page.locator(nav).evaluate(n => n.click()); assert(!await isOpen(page, '.event-line')); assert(!await isOpen(page, '.cache-console'));
    unchanged(before, (await saved(page)).state); return { naturalExpiryFocus: 'field button', noBodyFocus: true, hiddenEventClosed: true, hiddenCacheClosed: true, dockCount: (await visibleDock(page)).length };
  });
  await check('classic save money possessions and terrain survive discovery navigation and reload', async () => {
    const state = seed({ version: 6, runRules: 1, dirt: 123456, activeEvent: null, eventSeconds: 0, badges: ['toolRack'] }); state.tools.striker = 40; state.research.drive = 3;
    state.terrain = state.terrain.map((tile, i) => ({ stage: 1, health: 50 + i % 5 }));
    for (const item of fixtures.catalog.treasures.slice(0, 2)) { state.inventory[item.id] = 7; state.discoveries.push(item.id); }
    const page = await open(state), before = (await saved(page)).state; assert.equal(before.runRules, 1); assert.equal(before.dirt, 123456); assert.equal(before.tools.striker, 40);
    await page.locator(nav).click(); await page.locator('[data-mobile-tab="workers"]').click(); await page.locator('[data-mobile-tab="skills"]').click(); await page.locator('[data-skill-close]').click();
    unchanged(before, (await saved(page)).state); await page.reload({ waitUntil: 'networkidle' }); const after = (await saved(page)).state;
    unchanged(before, after); assert.equal(after.runRules, 1); assert.deepEqual(after.discoveries, before.discoveries); return { runRules: after.runRules, dirt: after.dirt, striker: after.tools.striker, inventory: Object.fromEntries(Object.entries(after.inventory).filter(([, v]) => v)), terrainUnchanged: true };
  });
  await browser.close(); if (results.some(r => r.status === 'FAIL') || pageErrors.length) process.exitCode = 1;
})().catch(async e => { console.error(e); await browser?.close(); process.exitCode = 1; });
