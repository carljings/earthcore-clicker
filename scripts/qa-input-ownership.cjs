const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium } = require('playwright');
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const output = process.env.QA_OUTPUT || '/tmp/earthcore-input-ownership';
const results = [], pageErrors = [];
fs.mkdirSync(output, { recursive: true });
let browser, activeCase;

const saved = page => page.evaluate(() => {
  document.querySelector('[data-save-export]').click();
  const state = JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));
  return { dirt: state.dirt, terrain: state.terrain };
});
const center = async locator => { const box = await locator.boundingBox(); assert(box); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
const snapshot = () => fs.writeFileSync(`${output}/results.json`, JSON.stringify({ base, browserVersion: browser.version(), boundary: 'Isolated Chrome contexts with no cloud session. Mouse and keyboard use Playwright native input; touch uses CDP and asserts the actual trusted pointer sequence. Blur and hidden interruption cases explicitly inject lifecycle events. This does not certify real phone hardware.', results, pageErrors }, null, 2));

async function check(name, run, touch = false) {
  activeCase = name;
  const context = await browser.newContext({ viewport: { width: touch ? 390 : 1280, height: 844 }, hasTouch: touch, isMobile: touch });
  await context.addInitScript(() => {
    localStorage.setItem('earthcore-clicker-music-v1', 'false');
    localStorage.setItem('earthcore-clicker-sound-v1', 'false');
  });
  const page = await context.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', error => pageErrors.push({ name: activeCase, message: error.message }));
  try {
    await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
    const build = await page.locator('script[type="module"]').last().getAttribute('src');
    results.push({ name, status: 'PASS', build, evidence: await run(page) });
  } catch (error) {
    results.push({ name, status: 'FAIL', error: error.message });
    await page.screenshot({ path: `${output}/${results.length}-failure.png`, fullPage: true }).catch(() => {});
  } finally { await context.close(); snapshot(); }
  console.log(JSON.stringify(results.at(-1)));
}

async function unchangedAfterWait(page, before, message) {
  await page.waitForTimeout(650); const after = await saved(page);
  assert.deepEqual(after, before, message); return after.dirt;
}

async function touchSession(page) {
  const client = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    window.inputTrace = [];
    for (const name of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(name, event => window.inputTrace.push({ name, id: event.pointerId, primary: event.isPrimary, trusted: event.isTrusted, target: event.target.className }), true);
  });
  return client;
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--no-proxy-server'] });
  for (const button of ['right', 'middle']) for (const target of ['canvas', 'instruction']) await check(`${button} ${target} does not dig`, async page => {
    const before = await saved(page), box = await page.locator('.drill-canvas').boundingBox();
    const point = target === 'canvas' ? { x: box.x + box.width * .38, y: box.y + box.height * .58 } : await center(page.locator('.drill-instruction'));
    await page.mouse.click(point.x, point.y, { button }); await unchangedAfterWait(page, before, 'A secondary mouse button cannot change terrain or income');
    return { beforeDirt: before.dirt, afterDirt: (await saved(page)).dirt };
  });
  for (const mode of ['left click', 'Enter', 'Space']) await check(`${mode} remains one discrete hit`, async page => {
    const instruction = page.locator('.drill-instruction'), before = await saved(page);
    if (mode === 'left click') await instruction.click(); else { await instruction.focus(); await page.keyboard.press(mode); }
    const after = await saved(page); assert(after.dirt > before.dirt); assert.notDeepEqual(after.terrain, before.terrain);
    await unchangedAfterWait(page, after, 'A discrete activation must not leave a hold running');
    return { beforeDirt: before.dirt, afterDirt: after.dirt };
  });
  await check('pointerleave stops and the next hold works', async page => {
    const point = await center(page.locator('.drill-instruction'));
    await page.mouse.move(point.x, point.y); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.move(0, 0);
    const stopped = await saved(page); assert(stopped.dirt > 0); await unchangedAfterWait(page, stopped, 'Leaving the held target must stop digging'); await page.mouse.up();
    await page.mouse.move(point.x, point.y); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); const restarted = await saved(page); assert(restarted.dirt > stopped.dirt);
    return { stopped: stopped.dirt, restarted: restarted.dirt };
  });
  await check('Space release cannot stop an existing pointer hold', async page => {
    await page.locator('.drill-instruction').focus(); const point = await center(page.locator('.drill-instruction'));
    await page.mouse.move(point.x, point.y); await page.mouse.down(); await page.waitForTimeout(500); await page.keyboard.press('Space');
    const holding = await saved(page); await page.waitForTimeout(650); const continued = await saved(page); assert(continued.dirt > holding.dirt);
    await page.mouse.up(); const released = await saved(page); await unchangedAfterWait(page, released, 'The owning pointer still stops on release');
    return { holding: holding.dirt, continued: continued.dirt, released: released.dirt };
  });
  await check('pointer release cannot stop an existing Space hold', async page => {
    await page.locator('.drill-canvas').focus(); await page.keyboard.down('Space'); await page.waitForTimeout(500);
    await page.locator('.drill-instruction').click(); const holding = await saved(page); await page.waitForTimeout(650); const continued = await saved(page); assert(continued.dirt > holding.dirt);
    await page.keyboard.up('Space'); const released = await saved(page); await unchangedAfterWait(page, released, 'The owning Space key still stops on release');
    return { holding: holding.dirt, continued: continued.dirt, released: released.dirt };
  });
  for (const interruption of ['blur', 'hidden']) await check(`${interruption} interruption clears ownership for the next press`, async page => {
    const point = await center(page.locator('.drill-instruction')); await page.mouse.move(point.x, point.y); await page.mouse.down(); await page.waitForTimeout(500);
    await page.evaluate(interruption => {
      if (interruption === 'blur') window.dispatchEvent(new Event('blur'));
      else { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); }
    }, interruption);
    const stopped = await saved(page); await unchangedAfterWait(page, stopped, 'Interrupted digging must stop');
    if (interruption === 'hidden') await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await page.mouse.up(); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); const restarted = await saved(page); assert(restarted.dirt > stopped.dirt);
    return { lifecycleEventInjection: true, stopped: stopped.dirt, restarted: restarted.dirt };
  });
  await check('secondary touch down and up preserve the primary hold', async page => {
    const client = await touchSession(page), point = await center(page.locator('.drill-instruction'));
    const first = { ...point, id: 1 }, second = { x: 25, y: 120, id: 2 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] }); await page.waitForTimeout(600); const holding = await saved(page);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, second] }); await page.waitForTimeout(650); const afterSecondDown = await saved(page); assert(afterSecondDown.dirt > holding.dirt, 'Second touch cannot clear the active tool');
    // Current Chrome releases the listed contact; assert the actual event sequence below.
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [second] }); const beforeWait = await saved(page); await page.waitForTimeout(650); const afterSecondUp = await saved(page); assert(afterSecondUp.dirt > beforeWait.dirt, 'Second touch release cannot end the primary hold');
    const traceBeforePrimaryUp = await page.evaluate(() => window.inputTrace);
    assert.deepEqual(traceBeforePrimaryUp.map(event => [event.name, event.primary, event.trusted]), [['pointerdown', true, true], ['pointerdown', false, true], ['pointerup', false, true]]);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); const released = await saved(page); await unchangedAfterWait(page, released, 'Primary release must still stop');
    await client.detach(); return { holding: holding.dirt, afterSecondDown: afterSecondDown.dirt, afterSecondUp: afterSecondUp.dirt, traceBeforePrimaryUp };
  }, true);
  await check('touch cancellation stops and permits a new primary hold', async page => {
    const client = await touchSession(page), point = { ...await center(page.locator('.drill-instruction')), id: 1 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }); await page.waitForTimeout(600);
    await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); const stopped = await saved(page); await unchangedAfterWait(page, stopped, 'Cancelled touch must stop');
    const trace = await page.evaluate(() => window.inputTrace); assert(trace.some(event => event.name === 'pointercancel' && event.primary && event.trusted));
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }); await page.waitForTimeout(600); await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const restarted = await saved(page); assert(restarted.dirt > stopped.dirt); await client.detach(); return { stopped: stopped.dirt, restarted: restarted.dirt, trace };
  }, true);
  snapshot(); const failed = results.filter(result => result.status === 'FAIL');
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, pageErrors: pageErrors.length, output }));
  await browser.close(); if (failed.length || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
