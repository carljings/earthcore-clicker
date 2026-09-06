// Isolated browser QA: fixtures initialise independent contexts; gameplay is exercised through real UI.
// Probes wrap native scheduling for observation only. No game state or game clock is patched.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-encounter-qa';
const base = process.env.QA_URL || 'http://127.0.0.1:4175/earthcore/';
fs.mkdirSync(output, { recursive: true });
const fixtureFile = path.join(output, 'fixtures.json');
const fixtures = JSON.parse(fs.readFileSync(fixtureFile));
const results = [], pageErrors = [], consoleErrors = []; let browser;
function seed(overrides = {}) {
  const state = structuredClone(fixtures.live);
  for (const group of ['tools', 'workers', 'skills', 'research', 'inventory']) for (const id in state[group]) state[group][id] = 0;
  Object.assign(state, { dirt: 5000, sealedCaches: 3, boosts: { damage: 0, yield: 0, find: 0 }, activeEvent: '化石富集', eventSeconds: 120, combo: 0, coresReached: 0 });
  return Object.assign(state, overrides);
}
async function open(state = seed(), width = 1280, reducedMotion = false) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 920 });
  await context.addInitScript(({ state, reducedMotion }) => {
    for (const name of ['music', 'sound']) localStorage.setItem(`earthcore-clicker-${name}-v1`, 'false');
    localStorage.setItem('earthcore-clicker-reduced-motion-v1', String(reducedMotion));
    localStorage.setItem('earthcore-clicker-game-speed-v1', '1');
    if (!localStorage.getItem('earthcore-clicker-save-v2')) { state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state)); }
    const probe = window.__encounterProbe = { timers: [], raf: [] };
    const nativeTimeout = window.setTimeout, nativeClearTimeout = window.clearTimeout, nativeRaf = window.requestAnimationFrame, nativeCancelRaf = window.cancelAnimationFrame;
    window.setTimeout = function (callback, delay, ...args) {
      const row = { id: 0, delay: Number(delay) || 0, at: performance.now(), fired: false, canceled: false };
      row.id = nativeTimeout.call(window, (...values) => { row.fired = true; row.firedAt = performance.now(); if (typeof callback === 'function') callback(...values); }, delay, ...args);
      probe.timers.push(row); return row.id;
    };
    window.clearTimeout = function (id) { const row = probe.timers.find(row => row.id === id); if (row) row.canceled = true; return nativeClearTimeout.call(window, id); };
    window.requestAnimationFrame = function (callback) {
      const source = String(callback), calibration = source.includes('1600') && source.includes('style.left');
      const row = { id: 0, calibration, fired: false, canceled: false };
      row.id = nativeRaf.call(window, time => { row.fired = true; callback(time); });
      if (calibration) probe.raf.push(row); return row.id;
    };
    window.cancelAnimationFrame = function (id) { const row = probe.raf.find(row => row.id === id); if (row) row.canceled = true; return nativeCancelRaf.call(window, id); };
  }, { state, reducedMotion });
  const page = await context.newPage(); page.setDefaultTimeout(7000);
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(`${message.text()} @ ${message.location().url}`); });
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  return page;
}
const saved = page => page.evaluate(() => { document.querySelector('[data-save-export]').click(); return JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')); });
async function expand(page, selector) { if (!await page.locator(selector).evaluate(node => node.open)) await page.locator(`${selector} > summary`).click(); }
const disabled = (page, selector) => page.locator(selector).evaluateAll(nodes => nodes.every(node => node.disabled));
const focused = (page, selector) => page.locator(selector).evaluate(node => node === document.activeElement);
const probe = page => page.evaluate(() => structuredClone(window.__encounterProbe));
async function assertCalibrationStopped(page, before) {
  // Native details toggle is queued; require cleanup within a bounded UI response window.
  await page.waitForFunction(() => document.querySelector('.calibration-panel').hidden && document.querySelector('[data-calibration-stop]').disabled, null, { timeout: 350 });
  assert(await page.locator('.calibration-panel').isHidden(), 'Calibration panel must be hidden');
  assert(await disabled(page, '[data-calibration-stop]'), 'Hidden stop must be disabled');
  await page.waitForTimeout(180); const after = await probe(page);
  assert(after.raf.some(row => row.canceled), 'No observed calibration RAF cancellation');
  assert.equal(after.raf.filter(row => !row.fired && !row.canceled).length, 0, 'Calibration RAF left pending');
  if (before !== undefined) assert.equal((await saved(page)).sealedCaches, before, 'Cancellation consumed a cache');
  return { canceledFrames: after.raf.filter(row => row.canceled).length, pendingFrames: 0 };
}
async function startDecode(page) {
  await expand(page, '.event-line'); await page.locator('[data-event-decode]').click();
  const sequence = (await page.locator('.spectrum-panel > b').innerText()).split(' → ').map(value => Number(value) - 1);
  assert(sequence.length === 3 && sequence.every(value => value >= 0 && value <= 2));
  return sequence;
}
async function finishDecode(page, sequence) { await page.locator('[data-tone="0"]').waitFor({ state: 'visible' }); await page.waitForFunction(() => !document.querySelector('[data-tone="0"]').disabled); for (const tone of sequence) await page.locator(`[data-tone="${tone}"]`).click(); }
async function assertDecodeStopped(page, timerId, expectedEvent) {
  assert(await page.locator('.spectrum-panel').isHidden(), 'Spectrum panel must be hidden');
  assert(await disabled(page, '[data-tone]'), 'Hidden tone inputs remain enabled');
  await page.waitForTimeout(1400);
  assert(await page.locator('.spectrum-panel').isHidden()); assert(await disabled(page, '[data-tone]'));
  const timer = (await probe(page)).timers.find(row => row.id === timerId);
  assert(timer?.canceled && !timer.fired, `Decode memory timer must be canceled, got ${JSON.stringify(timer)}`);
  assert.equal((await saved(page)).activeEvent, expectedEvent);
  return timer;
}
function migrationCode(state) {
  const envelope = { envelopeVersion: 1, playerId: 'encounter-qa-isolated', revision: 1, updatedAt: Date.now(), state: { ...state, lastSavedAt: Date.now() } };
  const payload = Buffer.from(JSON.stringify(envelope)).toString('base64url'); let hash = 2166136261;
  for (let index = 0; index < payload.length; index++) { hash ^= payload.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return `EC1.${payload}.${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
async function importThroughUi(page, state) {
  await page.locator('.save-button').click(); await expand(page, '.migration-tools');
  await page.locator('.save-code').fill(migrationCode(state)); await page.locator('[data-save-import]').click();
  await page.locator('[data-confirm-accept]').click(); await page.waitForFunction(() => document.querySelector('.save-status').textContent.includes('已导入'));
  await page.locator('.save-button').click();
}
async function check(name, action) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  const started = Date.now();
  try { results.push({ name, status: 'PASS', evidence: await action(), seconds: (Date.now() - started) / 1000 }); }
  catch (error) {
    const screenshot = `failed-${results.length + 1}-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    const page = browser.contexts().at(-1)?.pages().at(-1);
    if (page) await page.screenshot({ path: `${output}/${screenshot}`, fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', error: error.stack || error.message, screenshot });
  }
  await Promise.all(browser.contexts().map(context => context.close()));
  fs.writeFileSync(`${output}/encounter-results.json`, JSON.stringify({ base, method: 'Independent fixture contexts, real UI inputs; native RAF/timer observation only', results, pageErrors, consoleErrors }, null, 2));
  console.log(JSON.stringify(results.at(-1)));
}
(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', args: ['--no-proxy-server'] });
  for (const width of [320, 390, 768, 1280]) await check(`layout ${width}px collapsed and expanded`, async () => {
    const state = seed({ awaitingDescent: true, boosts: { damage: 120, yield: 110, find: 100 } });
    const page = await open(state, width), metrics = [];
    for (const expanded of [false, true]) {
      if (expanded) { await expand(page, '.cache-console'); await expand(page, '.event-line'); }
      await page.evaluate(() => document.fonts.ready);
      const measurement = await page.evaluate(() => {
        const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
        const canvas = rect('.drill-canvas'), actions = rect('.stage-actions'), descend = rect('.descend-button');
        const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
        const targets = [...document.querySelectorAll('.stage-actions summary, .stage-actions button')].filter(node => node.checkVisibility()).map(node => ({ text: node.textContent.trim(), width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height }));
        const fonts = [...document.querySelectorAll('.stage-actions b,.stage-actions i,.stage-actions small,.event-effect,.cache-guidance,.cache-announcement')].filter(node => node.checkVisibility()).map(node => ({ text: node.textContent, px: parseFloat(getComputedStyle(node).fontSize) }));
        return { canvas, actions, descend, actionOverflow: document.querySelector('.stage-actions').scrollHeight - document.querySelector('.stage-actions').clientHeight, overlapCanvas: overlap(canvas, actions), overlapDescend: overlap(descend, actions), overflow: document.documentElement.scrollWidth - innerWidth, targets, fonts, cacheOpen: document.querySelector('.cache-console').open, eventOpen: document.querySelector('.event-line').open, boosts: [...document.querySelectorAll('.boost-chip')].filter(node => node.checkVisibility()).length };
      });
      assert.equal(measurement.overflow, 0, 'Page horizontally overflows'); assert.equal(measurement.overlapCanvas, 0, 'Discoveries cover mining canvas'); assert.equal(measurement.overlapDescend, 0, 'Discoveries cover descend button');
      if (expanded) assert(measurement.actionOverflow <= 1, `Default event/cache options need inner scrolling: ${measurement.actionOverflow}px clipped`);
      assert.equal(measurement.cacheOpen, expanded); assert.equal(measurement.eventOpen, expanded); assert.equal(measurement.boosts, 3);
      assert(measurement.actions.x >= 0 && measurement.actions.right <= width + 1, 'Discovery area outside viewport');
      assert(measurement.targets.every(target => target.width >= 44 && target.height >= 44), `Targets below 44px: ${JSON.stringify(measurement.targets.filter(target => target.width < 44 || target.height < 44))}`);
      assert(measurement.fonts.every(font => font.px >= 12), `Text below 12px: ${JSON.stringify(measurement.fonts.filter(font => font.px < 12))}`);
      await page.locator('.stage-actions').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${output}/encounters-${width}-${expanded ? 'expanded' : 'collapsed'}.png`, fullPage: true }); metrics.push({ expanded, ...measurement });
    }
    // The descend button intentionally pulses; native scrolling avoids waiting for animation stability.
    await page.locator('.descend-button').evaluate(node => node.scrollIntoView({ block: 'center' }));
    assert(await page.locator('.descend-button').evaluate(node => { const r = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'Descend action is covered');
    return metrics;
  });
  await check('keyboard Space toggles discovery summaries without digging and mines on canvas', async () => {
    const page = await open(), evidence = [];
    for (const selector of ['.cache-console', '.event-line']) {
      const before = await saved(page); await page.locator(`${selector} > summary`).focus();
      await page.keyboard.press('Space'); assert(await page.locator(selector).evaluate(node => node.open), `${selector}: Space did not expand`);
      await page.keyboard.press('Space'); assert(!await page.locator(selector).evaluate(node => node.open), `${selector}: Space did not collapse`);
      const after = await saved(page); assert.equal(after.dirt, before.dirt, `${selector}: Space also dug soil`); assert.equal(after.blockHealth, before.blockHealth); assert.equal(after.combo, before.combo);
      evidence.push({ selector, keyboardToggle: true, dirtUnchanged: after.dirt });
    }
    const before = await saved(page); await page.locator('.drill-canvas').focus(); await page.keyboard.press('Space'); await page.waitForTimeout(150); const after = await saved(page);
    assert(after.dirt > before.dirt, 'Canvas Space no longer mines'); evidence.push({ selector: '.drill-canvas', spaceMined: true, dirtGain: after.dirt - before.dirt }); return evidence;
  });
  await check('load existing inventory without discovery; folding preserves inventory', async () => {
    const page = await open(); await page.waitForTimeout(300);
    assert.equal((await page.locator('.cache-announcement').innerText()).trim(), ''); assert(!await page.locator('.cache-console').evaluate(node => node.classList.contains('cache-arrival')));
    const before = await saved(page); await expand(page, '.cache-console'); await page.locator('.cache-summary').click();
    assert.equal((await saved(page)).sealedCaches, before.sealedCaches); await page.reload({ waitUntil: 'networkidle' });
    assert.equal((await saved(page)).sealedCaches, before.sealedCaches); assert.equal((await page.locator('.cache-announcement').innerText()).trim(), '');
    return { existingCaches: before.sealedCaches, collapsedInventoryPreserved: true, reloadAnnouncement: '' };
  });
  await check('three cache rewards preserve longer boosts and exact wealth settlement', async () => {
    const state = seed({ activeEvent: null, eventSeconds: 0, boosts: { damage: 120, yield: 120, find: 120 } }); state.skills.cacheYield = 3; state.skills.commandAmplifier = 3; state.badges = ['cacheExpert']; // Isolate cache payouts from the three-open milestone reward.
    const page = await open(state, 390); await expand(page, '.cache-console'); const evidence = [];
    for (const [choice, kind] of [['wealth', 'yield'], ['power', 'damage'], ['survey', 'find']]) {
      const button = page.locator(`[data-cache="${choice}"]`), label = await button.innerText(), title = await button.getAttribute('title'), before = await saved(page);
      assert(label.includes('保留'), `Long boost preservation absent from ${label}`); await button.click();
      const message = await page.locator('.toast').innerText(), after = await saved(page);
      assert.equal(after.sealedCaches, before.sealedCaches - 1); assert.equal(after.runStats.cachesOpened, before.runStats.cachesOpened + 1);
      assert(after.boosts[kind] > 90 && after.boosts[kind] <= before.boosts[kind] && after.boosts[kind] > before.boosts[kind] - 3, `${kind} boost reset or extended`);
      const reported = [...message.matchAll(/(?:强化)?剩余 (\d+) 游戏秒/g)].map(match => Number(match[1])); assert(reported.some(value => Math.abs(value - after.boosts[kind]) <= 2), `Incorrect remaining-time toast: ${message}`);
      if (choice === 'wealth') { const advertised = Number(title.match(/立即获得 ([\d,]+) 泥土/)[1].replaceAll(',', '')); assert.equal(after.dirt - before.dirt, advertised); assert(message.includes(advertised.toLocaleString('zh-CN'))); }
      evidence.push({ choice, label, message, before: before.boosts[kind], after: after.boosts[kind], dirtDelta: after.dirt - before.dirt });
    }
    assert(await page.locator('.cache-console').isHidden()); return evidence;
  });
  await check('calibration locks four choices beyond HUD refresh and cancels cleanly', async () => {
    const page = await open(); await expand(page, '.cache-console'); await page.locator('[data-calibrate]').click(); await page.waitForTimeout(550);
    assert(await disabled(page, '[data-cache],[data-calibrate]'), 'A render re-enabled cache choices while calibrating'); assert(await focused(page, '[data-calibration-stop]'));
    await page.locator('[data-calibration-cancel]').click(); assert(await focused(page, '[data-calibrate]')); const cleanup = await assertCalibrationStopped(page, 3);
    assert(await page.locator('[data-cache],[data-calibrate]').evaluateAll(nodes => nodes.every(node => !node.disabled))); return { fourChoicesDisabledAfter550ms: true, ...cleanup };
  });
  await check('calibration completion consumes once and empty inventory cleans focus', async () => {
    const page = await open(seed({ sealedCaches: 1 })); await expand(page, '.cache-console'); await page.locator('[data-calibrate]').click(); await page.waitForTimeout(550);
    await page.locator('[data-calibration-stop]').click(); assert(await focused(page, '.cargo-toggle')); const after = await saved(page); assert.equal(after.sealedCaches, 0); assert.equal(after.runStats.cachesOpened, 1);
    const cleanup = await assertCalibrationStopped(page); assert(await page.locator('.cache-console').isHidden());
    // Dispatch a stale click to the hidden stop control to validate its event guard as well as disabled UI.
    await page.locator('[data-calibration-stop]').dispatchEvent('click'); assert.equal((await saved(page)).runStats.cachesOpened, 1);
    return { cachesOpened: 1, staleStopNoEffect: true, focus: 'cargo-toggle', ...cleanup };
  });
  await check('folding calibration stops animation and restores summary focus', async () => {
    const page = await open(); await expand(page, '.cache-console'); await page.locator('[data-calibrate]').click(); await page.waitForTimeout(200);
    await page.locator('.cache-summary').click(); await page.locator('[data-calibration-stop]').dispatchEvent('click'); assert(await focused(page, '.cache-summary')); const cleanup = await assertCalibrationStopped(page, 3);
    await expand(page, '.cache-console'); assert(await page.locator('[data-calibrate]').isEnabled()); return cleanup;
  });
  await check('importing empty inventory cancels active calibration', async () => {
    const page = await open(); await expand(page, '.cache-console'); await page.locator('[data-calibrate]').click(); await page.waitForTimeout(200);
    await importThroughUi(page, seed({ sealedCaches: 0 })); const cleanup = await assertCalibrationStopped(page, 0);
    assert(await page.locator('.cache-console').isHidden()); assert(!await page.locator('.calibration-panel').evaluate(node => node.contains(document.activeElement)));
    return { method: 'Public migration-code import into isolated context', ...cleanup };
  });
  await check('decode locks alternatives and real successful sequence discovers two caches', async () => {
    const page = await open(seed({ sealedCaches: 0 })), sequence = await startDecode(page), before = await saved(page);
    await page.waitForTimeout(550); assert(await disabled(page, '[data-event-choice],[data-event-decode]')); assert(await disabled(page, '[data-tone]'));
    const timersBefore = (await probe(page)).timers.filter(row => row.delay === 1200).length;
    await page.locator('[data-event-decode]').dispatchEvent('click'); for (const choice of ['secure', 'push']) await page.locator(`[data-event-choice="${choice}"]`).dispatchEvent('click');
    assert.equal((await saved(page)).activeEvent, before.activeEvent); assert.equal((await probe(page)).timers.filter(row => row.delay === 1200).length, timersBefore);
    await finishDecode(page, sequence); await page.waitForFunction(() => document.querySelector('.cache-announcement').textContent.includes('+2'));
    assert(await focused(page, '.cargo-toggle')); const after = await saved(page); assert.equal(after.sealedCaches - before.sealedCaches, 2); assert.equal(after.activeEvent, null); assert(await page.locator('.event-line').isHidden()); assert(await disabled(page, '[data-tone]'));
    await page.screenshot({ path: `${output}/real-decode-discovery-plus2.png`, fullPage: true });
    return { method: 'Read displayed sequence and click matching tone buttons; no state manipulation', sequence, added: 2, announcement: await page.locator('.cache-announcement').innerText(), alternativesLocked: true };
  });
  await check('decode cancellation clears pending timer and retry does not refill event', async () => {
    const page = await open(seed({ eventSeconds: 2 })); await startDecode(page); const timerId = (await probe(page)).timers.filter(row => row.delay === 1200).at(-1).id;
    await page.locator('[data-decode-cancel]').click(); assert(await focused(page, '[data-event-decode]')); const timer = await assertDecodeStopped(page, timerId, '化石富集');
    const before = await saved(page); await startDecode(page); const after = await saved(page); assert(after.eventSeconds < before.eventSeconds + .2, 'Retry refilled event to 30 seconds');
    await page.locator('[data-decode-cancel]').click(); return { canceledTimer: timer, secondsBeforeRetry: before.eventSeconds, secondsAfterRetry: after.eventSeconds };
  });
  await check('folding decode clears hidden input and memory timer', async () => {
    const page = await open(); await startDecode(page); const timerId = (await probe(page)).timers.filter(row => row.delay === 1200).at(-1).id;
    await page.locator('.event-summary').click(); assert(await focused(page, '.event-summary')); const timer = await assertDecodeStopped(page, timerId, '化石富集');
    await expand(page, '.event-line'); assert(await page.locator('[data-event-decode]').isEnabled()); return timer;
  });
  await check('event expiry during decode removes controls and stale input cannot reward', async () => {
    const page = await open(seed({ eventSeconds: 10 })); await page.locator('button[data-game-speed="4"]').click(); await startDecode(page);
    await page.waitForFunction(() => document.querySelector('.event-line').hidden, null, { timeout: 12000 });
    assert(await page.locator('.spectrum-panel').isHidden()); assert(await disabled(page, '[data-tone]')); assert(await focused(page, '.cargo-toggle'));
    const before = await saved(page); for (let tone = 0; tone < 3; tone++) await page.locator(`[data-tone="${tone}"]`).dispatchEvent('click'); const after = await saved(page);
    assert.equal(after.activeEvent, null); assert.equal(after.sealedCaches, before.sealedCaches); assert.equal(after.blockHealth, before.blockHealth);
    return { method: 'Natural 30 game-second decode grace expires at x4', staleInputNoEffect: true, activeEvent: after.activeEvent };
  });
  await check('import replacement during decode clears memory timer and hidden inputs', async () => {
    const page = await open();
    // Prepare the public import UI before starting to keep replacement within the 1200 ms memory phase.
    await page.locator('.save-button').click(); await expand(page, '.migration-tools'); await page.locator('.save-code').fill(migrationCode(seed({ activeEvent: null, eventSeconds: 0 })));
    await startDecode(page); const timerId = (await probe(page)).timers.filter(row => row.delay === 1200).at(-1).id;
    await page.locator('[data-save-import]').click(); await page.locator('[data-confirm-accept]').click(); await page.waitForFunction(() => document.querySelector('.save-status').textContent.includes('已导入'));
    const timer = await assertDecodeStopped(page, timerId, null); assert(await page.locator('.event-line').isHidden());
    assert(!await page.locator('.spectrum-panel').evaluate(node => node.contains(document.activeElement))); return { method: 'Public migration-code import into isolated context', timer };
  });
  await check('x1 and x4 countdowns use game seconds with real-time estimate', async () => {
    const page = await open(seed({ boosts: { damage: 120, yield: 120, find: 120 } })), evidence = [];
    for (const speed of [1, 4]) {
      await page.locator(`button[data-game-speed="${speed}"]`).click(); const before = await saved(page), t0 = Date.now(); await page.waitForTimeout(1100); const after = await saved(page), wall = (Date.now() - t0) / 1000;
      const eventRate = (before.eventSeconds - after.eventSeconds) / wall, boostRate = (before.boosts.damage - after.boosts.damage) / wall;
      assert(Math.abs(eventRate - speed) < .6 && Math.abs(boostRate - speed) < .6, `Speed ${speed}: rates ${eventRate}, ${boostRate}`);
      const countdown = await page.locator('.event-countdown').innerText(), boost = await page.locator('[data-boost="damage"] small').innerText();
      assert(countdown.includes('游戏秒') && boost.includes('游戏秒')); assert.equal(countdown.includes('约'), speed > 1); assert.equal(boost.includes('约'), speed > 1);
      evidence.push({ speed, wall, eventRate, boostRate, countdown, boost });
    }
    return evidence;
  });
  await check('reduced motion keeps real discovery readable without movement', async () => {
    const page = await open(seed({ sealedCaches: 0 }), 390, true), sequence = await startDecode(page); await finishDecode(page, sequence);
    await page.waitForFunction(() => document.querySelector('.cache-announcement').textContent.includes('+2'));
    const motion = await page.locator('.cache-console').evaluate(node => ({ animations: node.getAnimations({ subtree: true }).map(animation => ({ state: animation.playState, frames: animation.effect?.getKeyframes() })), transform: getComputedStyle(node).transform, announcement: node.querySelector('.cache-announcement').textContent }));
    assert.equal(motion.transform, 'none'); assert.equal(motion.animations.filter(animation => animation.state === 'running').length, 0, `Discovery still animates: ${JSON.stringify(motion)}`);
    assert.equal((await saved(page)).sealedCaches, 2); await page.screenshot({ path: `${output}/reduced-motion-plus2.png`, fullPage: true }); return motion;
  });
  await check('new toast survives old timeout and explicit close works', async () => {
    const page = await open(seed({ sealedCaches: 3, activeEvent: null, eventSeconds: 0, badges: ['cacheExpert'] })); await expand(page, '.cache-console');
    await page.locator('[data-cache="power"]').click(); const firstText = await page.locator('.toast').innerText(), firstTimer = (await probe(page)).timers.filter(row => row.delay >= 4000 && row.delay <= 9000).at(-1);
    assert(firstTimer); await page.waitForTimeout(1000); await page.locator('[data-cache="wealth"]').click(); const secondText = await page.locator('.toast').innerText();
    assert.notEqual(firstText, secondText); const timeLeft = await page.evaluate(row => Math.max(0, row.at + row.delay + 160 - performance.now()), firstTimer); await page.waitForTimeout(timeLeft);
    assert(await page.locator('.feedback-toast').isVisible(), 'Old timer hid latest toast'); assert.equal(await page.locator('.toast').innerText(), secondText);
    const oldTimer = (await probe(page)).timers.find(row => row.id === firstTimer.id); assert(oldTimer.canceled && !oldTimer.fired, 'Previous toast timer was not canceled');
    await page.locator('[data-dismiss-toast]').focus(); await page.keyboard.press('Enter'); assert(await page.locator('.feedback-toast').isHidden());
    assert(await focused(page, '[data-cache="wealth"]'), 'Keyboard close failed to restore visible originating action');
    await page.locator('[data-cache="power"]').click(); assert(await page.locator('.cache-console').isHidden());
    await page.locator('[data-dismiss-toast]').focus(); await page.waitForFunction(() => document.querySelector('.feedback-toast').hidden);
    assert(await focused(page, '.drill-canvas'), 'Auto-hide left focus in hidden toast instead of falling back to canvas');
    return { firstText, secondText, oldTimer, keyboardDismissed: true, keyboardReturnFocus: 'wealth', autoHideReturnFocus: 'canvas' };
  });
  await browser.close(); const failed = results.filter(row => row.status === 'FAIL');
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, pageErrors, consoleErrors, output }));
  if (failed.length || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
