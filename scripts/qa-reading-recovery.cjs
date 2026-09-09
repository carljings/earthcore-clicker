// Real-input regression checks for save-panel access and uninterrupted feedback reading.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { buildSync, stop } = require('esbuild'), { chromium } = require('playwright');
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-reading-recovery';
const results = [], pageErrors = [], requests = [], builds = new Set();
let browser, currentPage, activeCase;
fs.mkdirSync(output, { recursive: true });
buildSync({ stdin: { contents: `export { createInitialState } from './src/game/state'; export { BADGES, LAYERS } from './src/game/content'; export { createEnvelope, encodeSave, decodeSave } from './src/game/save-envelope';`, resolveDir: path.resolve(__dirname, '..'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(output, 'reading-fixtures.cjs') });
const game = require(path.join(output, 'reading-fixtures.cjs'));
function seed() { const state = game.createInitialState(0); state.dirt = 12345; state.badges = game.BADGES.map(item => item.id); return state; }
const focused = (page, selector) => page.locator(selector).evaluate(element => element === document.activeElement);
const toastText = page => page.locator('.toast').textContent();
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-envelope-v2')).state);

async function open(width = 1280, height = 844, state = seed()) {
  const touch = width <= 920, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    if (url.pathname.includes('/app-api/') || !['GET', 'HEAD'].includes(method)) {
      const entry = { test: activeCase, method, path: url.pathname, intercepted: true }; requests.push(entry);
      if (url.pathname.endsWith('/member/auth/login') && method === 'POST') {
        const payload = request.postDataJSON(); entry.syntheticCredentials = payload.mobile === '13800000000' && payload.password === 'qa-only-pass';
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 400, msg: '隔离测试：登录请求已拦截' }) });
      }
      return route.abort();
    }
    if (url.origin !== new URL(base).origin) return route.abort();
    return route.continue();
  });
  await context.addInitScript(state => {
    state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state));
    for (const name of ['music', 'sound']) localStorage.setItem(`earthcore-clicker-${name}-v1`, 'false');
    window.qaInput = [];
    for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, event => window.qaInput.push({ type, trusted: event.isTrusted, pointerType: event.pointerType }), true);
  }, state);
  const page = await context.newPage(); currentPage = page; page.setDefaultTimeout(7000);
  page.on('pageerror', error => pageErrors.push({ test: activeCase, message: error.message }));
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  await page.evaluate(() => document.fonts.ready); builds.add(await page.locator('script[type="module"]').last().getAttribute('src'));
  return { page, activate: locator => touch ? locator.tap() : locator.click() };
}

async function reachable(page, selector, full = false) {
  const evidence = await page.locator(selector).evaluate(element => {
    const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom, right: box.right, hit: Boolean(hit && element.contains(hit)), viewport: { width: innerWidth, height: innerHeight } };
  });
  assert(evidence.hit, `${selector} cannot receive input: ${JSON.stringify(evidence)}`);
  if (full) assert(evidence.x >= 0 && evidence.y >= 0 && evidence.right <= evidence.viewport.width && evidence.bottom <= evidence.viewport.height, `${selector} is clipped: ${JSON.stringify(evidence)}`);
  return evidence;
}

async function keyboardTo(page, selector, reverse = false) {
  for (let index = 0; index < 70; index++) {
    if (await focused(page, selector)) return;
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
  }
  assert.fail(`Keyboard cannot reach ${selector}`);
}

async function migration(page) {
  if (!await page.locator('.migration-tools').evaluate(element => element.open)) {
    await keyboardTo(page, '.migration-tools summary'); await page.keyboard.press('Enter');
  }
  await keyboardTo(page, '[data-save-export]'); await page.keyboard.press('Enter');
  const code = await page.locator('.save-code').inputValue(); assert(game.decodeSave(code), 'Export must produce a valid portable save');
  return code;
}

async function swipeDrawer(page, direction = 'up') {
  const box = await page.locator('.save-drawer').boundingBox(), client = await page.context().newCDPSession(page);
  const x = box.x + box.width * .83, top = Math.max(box.y + 94, box.y + box.height * .35), bottom = box.y + box.height - 24;
  assert(bottom - top > 50, `Drawer has no usable touch-scroll area: ${JSON.stringify(box)}`);
  const start = direction === 'up' ? bottom : top, end = direction === 'up' ? top : bottom;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start, id: 1 }] });
  for (let step = 1; step <= 6; step++) { await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: start + (end - start) * step / 6, id: 1 }] }); await page.waitForTimeout(24); }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await client.detach(); await page.waitForTimeout(220);
}

async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  activeCase = name; currentPage = undefined; const errorsBefore = pageErrors.length, started = Date.now();
  try {
    const evidence = await run(), input = await currentPage.evaluate(() => window.qaInput);
    assert(input.length && input.every(event => event.trusted), 'All tested pointer and keyboard input must be trusted');
    assert.equal(pageErrors.length, errorsBefore, 'No browser runtime exceptions');
    results.push({ name, status: 'PASS', seconds: (Date.now() - started) / 1000, evidence, input: { trusted: input.length, pointerTypes: [...new Set(input.map(event => event.pointerType).filter(Boolean))] } });
  } catch (error) {
    const screenshot = `${name.replace(/[^a-z0-9]+/gi, '-')}-failure.png`;
    await currentPage?.screenshot({ path: path.join(output, screenshot), fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', seconds: (Date.now() - started) / 1000, error: error.stack, screenshot });
  } finally {
    await Promise.all(browser.contexts().map(context => context.close()));
    fs.writeFileSync(path.join(output, 'reading-results.json'), JSON.stringify({ base, browser: browser.version(), builds: [...builds], boundary: 'Isolated browser contexts with local fixtures, synthetic credentials and intercepted API/write requests. Native Playwright mouse/keyboard/tap input; CDP touch gestures assert trusted pointer input. Real wall-clock timers. No game callbacks, DOM clicks or timer mocks. Mobile emulation does not certify physical phone keyboards.', results, pageErrors, requests }, null, 2));
  }
  console.log(JSON.stringify({ name, status: results.at(-1).status, error: results.at(-1).error }));
}

async function initialFeedback(state = seed()) {
  state.sealedCaches = 4;
  const opened = await open(1280, 844, state), { page } = opened;
  await page.locator('.cache-summary').click(); await page.locator('[data-cache="wealth"]').click();
  assert((await toastText(page)).includes('物资')); assert(await page.locator('.feedback-toast').isVisible());
  return opened;
}

async function renewedExpiry(page) {
  await page.waitForTimeout(3500); assert(await page.locator('.feedback-toast').isVisible(), 'Reading exit must grant a fresh four seconds');
  await page.waitForTimeout(750); assert(await page.locator('.feedback-toast').isHidden(), 'Feedback must close after the renewed four seconds');
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--no-proxy-server'] });
  for (const [width, height] of [[568, 320], [667, 375], [390, 700], [1280, 844]]) await check(`save form and migration ${width}x${height}`, async () => {
    const { page, activate } = await open(width, height); await activate(page.locator('.save-button'));
    assert(await focused(page, '.login-mobile')); const phone = await reachable(page, '.login-mobile');
    await page.keyboard.type('13800000000'); await page.keyboard.press('Tab'); assert(await focused(page, '.login-password')); const password = await reachable(page, '.login-password');
    await page.keyboard.type('qa-only-pass'); await page.keyboard.press('Tab'); assert(await focused(page, '[data-member-login]')); await reachable(page, '[data-member-login]'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.save-status').textContent.includes('登录请求已拦截'));
    assert(requests.some(entry => entry.test === activeCase && entry.syntheticCredentials));
    assert.equal(await page.evaluate(() => sessionStorage.getItem('earthcore-clicker-member-session-v1')), null);
    const code = await migration(page), exported = game.decodeSave(code); assert.equal(exported.state.dirt, 12345);
    const imported = seed(); imported.dirt = 67890;
    await keyboardTo(page, '.save-code'); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.insertText(game.encodeSave(game.createEnvelope(imported)));
    await keyboardTo(page, '[data-save-import]'); const importButton = await reachable(page, '[data-save-import]'); await page.keyboard.press('Enter');
    await page.locator('.confirm-dialog[open]').waitFor(); await reachable(page, '[data-confirm-accept]', true); await activate(page.locator('[data-confirm-accept]'));
    await page.waitForFunction(() => document.querySelector('.save-status').textContent.includes('存档已导入')); assert.equal((await stored(page)).dirt, 67890);
    await page.keyboard.press('Escape'); assert(await page.locator('.save-drawer').isHidden()); assert(await focused(page, '.save-button')); await reachable(page, '.save-button');
    return { phone, password, importButton, exportedDirt: exported.state.dirt, importedDirt: 67890, syntheticLoginIntercepted: true, focusReturned: true };
  });

  for (const [width, height] of [[568, 320], [667, 375]]) await check(`short landscape sticky heading and touch scroll ${width}x${height}`, async () => {
    const { page, activate } = await open(width, height); await activate(page.locator('.save-button'));
    const initial = await reachable(page, '.save-heading', true); await reachable(page, '.save-close', true);
    await keyboardTo(page, '.migration-tools summary'); await activate(page.locator('.migration-tools summary'));
    assert(await page.locator('.save-drawer').evaluate(element => element.scrollHeight > element.clientHeight + 50), 'Expanded migration must provide overflowing content for the touch-scroll check');
    const before = await page.locator('.save-drawer').evaluate(element => element.scrollTop); await swipeDrawer(page);
    const after = await page.locator('.save-drawer').evaluate(element => element.scrollTop); assert(after > before + 20, `Real touch swipe did not scroll drawer: ${before} -> ${after}`);
    const scrolled = await reachable(page, '.save-heading', true); await reachable(page, '.save-close', true);
    assert(Math.abs(scrolled.y - initial.y) <= 1, 'Save heading must remain pinned while contents scroll');
    await swipeDrawer(page); await reachable(page, '[data-save-export]'); await activate(page.locator('[data-save-export]'));
    assert(game.decodeSave(await page.locator('.save-code').inputValue())); await reachable(page, '.save-close', true);
    await page.screenshot({ path: path.join(output, `save-scrolled-${width}x${height}.png`) }); await activate(page.locator('.save-close'));
    assert(await page.locator('.save-drawer').isHidden()); assert(await focused(page, '.save-button')); await reachable(page, '.save-button');
    return { initial, scrolled, scrollTop: { before, after }, exportTapped: true, closeTapped: true };
  });

  for (const [width, height] of [[568, 320], [667, 375]]) await check(`Escape cancels import before drawer ${width}x${height}`, async () => {
    const { page, activate } = await open(width, height); await activate(page.locator('.save-button')); await migration(page);
    const before = await stored(page); await keyboardTo(page, '[data-save-import]'); await page.keyboard.press('Enter'); await page.locator('.confirm-dialog[open]').waitFor();
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.confirm-dialog').open);
    assert(await page.locator('.save-drawer').isVisible(), 'Dialog Escape must leave its parent save drawer open'); assert(await focused(page, '[data-save-import]')); await reachable(page, '[data-save-import]');
    assert.deepEqual(await stored(page), before, 'Cancelled import cannot modify saved progress');
    await page.keyboard.press('Escape'); assert(await page.locator('.save-drawer').isHidden()); assert(await focused(page, '.save-button'));
    return { firstEscape: 'dialog only', secondEscape: 'drawer', savedProgressUnchanged: true };
  });

  await check('hover preserves replacement then grants four seconds', async () => {
    const { page } = await initialFeedback(), first = await toastText(page);
    await page.locator('.toast').hover(); await page.keyboard.press('Shift+Tab'); assert(await focused(page, '[data-cache="power"]')); await page.keyboard.press('Enter');
    const replacement = await toastText(page); assert.notEqual(replacement, first); assert(await page.locator('.feedback-toast').evaluate(element => element.matches(':hover')));
    await page.waitForTimeout(Math.max(4000, replacement.length * 85) + 350); assert(await page.locator('.feedback-toast').isVisible(), 'Replacement cannot auto-close while hovered');
    await page.mouse.move(0, 0); await renewedExpiry(page); return { first, replacement, hoverPreserved: true, renewedSeconds: 4 };
  });

  await check('focus preserves new treasure feedback then grants four seconds', async () => {
    const state = seed(); state.blockIndex = game.LAYERS[0].blocks - 1; state.blockHealth = 1;
    const { page } = await initialFeedback(state), first = await toastText(page);
    await page.locator('.toast').click(); assert(await focused(page, '.toast'));
    await page.locator('.drill-instruction').click(); const replacement = await toastText(page);
    assert(replacement.includes('发现宝物') && replacement !== first, replacement); assert(await focused(page, '.toast'), 'Native drill input must preserve toast focus');
    await page.waitForTimeout(Math.max(4000, replacement.length * 85) + 350); assert(await page.locator('.feedback-toast').isVisible(), 'Replacement cannot auto-close while focused');
    await page.locator('#sound-enabled').click(); await renewedExpiry(page); return { first, replacement, focusPreserved: true, renewedSeconds: 4 };
  });

  await check('old feedback timer cannot hide a newer message', async () => {
    const { page } = await initialFeedback(), first = await toastText(page), firstDelay = Math.min(9000, Math.max(4000, first.length * 85));
    await page.mouse.move(0, 0); await page.waitForTimeout(firstDelay - 1100);
    await page.keyboard.press('Shift+Tab'); assert(await focused(page, '[data-cache="power"]')); await page.keyboard.press('Enter');
    const replacement = await toastText(page), replacementDelay = Math.min(9000, Math.max(4000, replacement.length * 85)); assert.notEqual(replacement, first);
    await page.waitForTimeout(1450); assert(await page.locator('.feedback-toast').isVisible(), 'Old notification deadline closed its replacement');
    await page.waitForTimeout(replacementDelay - 1800); assert(await page.locator('.feedback-toast').isVisible(), 'New notification did not receive its full timeout');
    await page.waitForTimeout(650); assert(await page.locator('.feedback-toast').isHidden()); return { firstDelay, replacementDelay, survivedOldDeadline: true };
  });

  await check('focus out of hover and internal Tab preserve reading and dismissal returns focus', async () => {
    const { page } = await initialFeedback(); await page.locator('.toast').click(); await page.keyboard.press('Tab'); assert(await focused(page, '[data-dismiss-toast]'));
    await page.mouse.move(0, 0); await page.waitForTimeout(4400); assert(await page.locator('.feedback-toast').isVisible(), 'Leaving hover must not start a timer while a child retains focus');
    await page.keyboard.press('Enter'); assert(await page.locator('.feedback-toast').isHidden()); assert(await focused(page, '[data-cache="wealth"]')); await reachable(page, '[data-cache="wealth"]');
    return { childFocusPreserved: true, keyboardDismissed: true, focusReturnedTo: 'wealth cache choice' };
  });
  const failed = results.filter(result => result.status === 'FAIL');
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, pageErrors: pageErrors.length, output }));
  await browser.close(); await stop(); if (failed.length || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); await stop(); process.exitCode = 1; });
