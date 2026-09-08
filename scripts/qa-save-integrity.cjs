const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild'), { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-95/save';
const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const token = 'qa-save-integrity-isolated-token', results = [], pageErrors = [], requests = [];
fs.mkdirSync(output, { recursive: true });
buildSync({ stdin: { contents: `export { createInitialState } from './src/game/state'; export { BADGES } from './src/game/content'; export { createEnvelope, encodeSave, decodeSave } from './src/game/save-envelope'; export { SAVE_KEY, ENVELOPE_KEY } from './src/game/save';`, resolveDir: path.resolve(__dirname, '..'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: `${output}/fixtures.cjs` });
const fixtures = require(`${output}/fixtures.cjs`);
let browser, activeCase, currentBuild;
function seed(dirt = 100) { const state = fixtures.createInitialState(0); state.dirt = dirt; state.badges = fixtures.BADGES.map(item => item.id); return state; }
function remote(state, revision = 999) { return { ...fixtures.createEnvelope(state), revision }; }
function payload(envelope) { return { code: 0, data: envelope ? { exists: true, gameKey: 'earthcore-clicker', revision: 1, envelope: { version: 1, data: envelope } } : { exists: false, gameKey: 'earthcore-clicker', revision: 0 } }; }
const reply = (route, envelope) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload(envelope)) });
function pendingRoute() {
  let capture, release;
  const seen = new Promise(resolve => { capture = resolve; }), resume = new Promise(resolve => { release = resolve; });
  return { seen, release, hold: async route => { capture(route.request()); const envelope = await resume; await reply(route, envelope).catch(() => {}); } };
}
const stored = page => page.evaluate(({ SAVE_KEY, ENVELOPE_KEY }) => ({ raw: localStorage.getItem(SAVE_KEY), envelope: localStorage.getItem(ENVELOPE_KEY) }), { SAVE_KEY: fixtures.SAVE_KEY, ENVELOPE_KEY: fixtures.ENVELOPE_KEY });
const durableState = async page => JSON.parse((await stored(page)).envelope).state;
const status = page => page.locator('.save-status').textContent();

async function open(api = async route => { throw new Error(`Unexpected API request: ${route.request().method()} ${route.request().url()}`); }, initial = seed()) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 844 } });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === new URL(base).origin && !url.pathname.startsWith('/app-api/')) return route.continue();
    if (url.pathname.includes('/app-api/')) {
      const entry = { test: activeCase, method: request.method(), url: `${url.origin}${url.pathname}`, fakeSession: request.headers().authorization === `Bearer ${token}` }; requests.push(entry);
      assert(entry.fakeSession, 'Every API request must use only the isolated fake session');
      if (url.pathname.endsWith('/game-save')) return api(route);
    }
    requests.push({ test: activeCase, blocked: true, url: request.url() });
    return route.abort();
  });
  await context.addInitScript(({ state, token, SAVE_KEY, ENVELOPE_KEY, origin }) => {
    if (location.origin !== origin) return;
    localStorage.setItem('earthcore-clicker-music-v1', 'false'); localStorage.setItem('earthcore-clicker-sound-v1', 'false');
    if (!localStorage.getItem(SAVE_KEY) && !localStorage.getItem(ENVELOPE_KEY)) { state.lastSavedAt = Date.now(); localStorage.setItem(SAVE_KEY, JSON.stringify(state)); }
    if (!sessionStorage.getItem('qa-save-session-seeded')) {
      sessionStorage.setItem('earthcore-clicker-member-session-v1', JSON.stringify({ userId: 987654321, accessToken: token, nickname: '隔离存档测试' }));
      sessionStorage.setItem('qa-save-session-seeded', 'true');
    }
    const setItem = Storage.prototype.setItem;
    window.qaRejectEnvelopeWrites = false;
    window.qaRejectAllWrites = false;
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && (window.qaRejectAllWrites || window.qaRejectEnvelopeWrites && key === ENVELOPE_KEY)) throw new DOMException('QA simulated storage quota', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  }, { state: initial, token, SAVE_KEY: fixtures.SAVE_KEY, ENVELOPE_KEY: fixtures.ENVELOPE_KEY, origin: new URL(base).origin });
  const page = await context.newPage(); page.setDefaultTimeout(12000);
  page.on('pageerror', error => pageErrors.push({ test: activeCase, message: error.message }));
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  currentBuild = await page.locator('script[type="module"]').getAttribute('src');
  return page;
}

async function drawer(page, migration = false) {
  if (await page.locator('.save-drawer').isHidden()) await page.locator('.save-button').click();
  if (migration && !await page.locator('.migration-tools').evaluate(element => element.open)) await page.locator('.migration-tools summary').click();
}
async function dig(page, count = 3) {
  const tool = page.locator('.tool-access-list button').first();
  for (let index = 0; index < count; index++) { await tool.focus(); await tool.press('Enter'); }
}
async function exported(page) {
  await drawer(page, true); await page.locator('[data-save-export]').click();
  const code = await page.locator('.save-code').inputValue(), envelope = fixtures.decodeSave(code);
  assert(envelope, 'The UI exports a decodable portable save'); return envelope.state;
}
async function begin(page, operation) {
  await drawer(page); await page.locator(`[data-cloud-${operation}]`).click();
  if (operation !== 'sync') await page.locator('[data-confirm-accept]').click();
}
async function completed(page, expected) {
  await page.waitForFunction(text => document.querySelector('.save-status').textContent.includes(text), expected);
  assert(!await page.locator('[data-cloud-sync]').isDisabled()); return status(page);
}
async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  activeCase = name; const started = Date.now(), errorCount = pageErrors.length;
  try {
    const evidence = await run(); assert.equal(pageErrors.length, errorCount, 'No browser runtime exceptions');
    results.push({ name, status: 'PASS', seconds: (Date.now() - started) / 1000, build: currentBuild, evidence });
  } catch (error) {
    const page = browser.contexts().at(-1)?.pages().at(-1), screenshot = `${name.replace(/[^a-zA-Z0-9_-]/g, '_')}-failure.png`;
    if (page) await page.screenshot({ path: `${output}/${screenshot}`, fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', seconds: (Date.now() - started) / 1000, build: currentBuild, error: error.stack, screenshot });
  } finally {
    await Promise.all(browser.contexts().map(context => context.close()));
    fs.writeFileSync(`${output}/results.json`, JSON.stringify({ base, browser: browser.version(), results, pageErrors, requests }, null, 2));
  }
  console.log(JSON.stringify(results.at(-1)));
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--no-proxy-server'] });
  await check('quota failure exports live progress and recovers visibly', async () => {
    const page = await open(), before = await stored(page), oldState = JSON.parse(before.envelope).state;
    await page.evaluate(() => { window.qaRejectEnvelopeWrites = true; }); await dig(page);
    await page.locator('.save-button.save-failed').waitFor(); assert.equal(await page.locator('.save-button').textContent(), '保存失败');
    assert((await page.locator('.station-footer > span:last-child').textContent()).includes('请导出备份'));
    const live = await exported(page); assert(live.dirt > oldState.dirt); assert.notDeepEqual(live.terrain, oldState.terrain);
    assert.deepEqual(await stored(page), before, 'Failed canonical writes must leave both durable copies unchanged');
    await page.screenshot({ path: `${output}/quota-failure-live-export.png`, fullPage: true });
    await page.evaluate(() => { window.qaRejectEnvelopeWrites = false; }); await exported(page);
    assert(!await page.locator('.save-button').evaluate(element => element.classList.contains('save-failed')));
    assert.equal(await page.locator('.station-footer > span:last-child').textContent(), '本地已保存');
    assert.equal((await durableState(page)).dirt, live.dirt);
    return { oldDirt: oldState.dirt, exportedLiveDirt: live.dirt, recoveredDirt: (await durableState(page)).dirt };
  });
  await check('failed confirmed reset preserves current and legacy saves', async () => {
    const page = await open(undefined, seed(999));
    await page.evaluate(envelope => {
      localStorage.setItem('earthcore-clicker-save-v1', JSON.stringify(envelope.state));
      localStorage.setItem('earthcore-clicker-envelope-v1', JSON.stringify(envelope));
    }, remote(seed(123)));
    const before = await stored(page), legacy = await page.evaluate(() => [localStorage.getItem('earthcore-clicker-save-v1'), localStorage.getItem('earthcore-clicker-envelope-v1')]);
    let navigations = 0; page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations += 1; });
    await page.evaluate(() => { window.qaRejectAllWrites = true; });
    await page.locator('.clear-button').click(); await page.locator('[data-confirm-accept]').click();
    await page.waitForFunction(() => document.querySelector('.feedback-toast').textContent.includes('重开失败'));
    assert.equal(await page.locator('.save-button').textContent(), '保存失败');
    assert.deepEqual(await stored(page), before); assert.equal(navigations, 0, 'A failed reset must keep the existing page running');
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('earthcore-clicker-save-v1'), localStorage.getItem('earthcore-clicker-envelope-v1')]), legacy);
    await dig(page); const live = await exported(page); assert(live.dirt > 999); assert.equal((await durableState(page)).dirt, 999);
    await page.screenshot({ path: `${output}/reset-failure-preserved-progress.png`, fullPage: true });
    return { currentDirt: 999, legacyDirt: 123, runningDirtAfterFailure: live.dirt, navigations };
  });
  for (const mode of ['local', 'equal', 'upload']) await check(`delayed ${mode} response preserves keyboard gains`, async () => {
    const pending = pendingRoute(); let sent;
    const page = await open(async route => {
      if (route.request().method() === 'GET') return mode === 'equal' ? pending.hold(route) : reply(route, null);
      sent = route.request().postDataJSON().envelope.data; return pending.hold(route);
    });
    await begin(page, mode === 'upload' ? 'upload' : 'sync'); await pending.seen;
    const snapshot = mode === 'equal' ? JSON.parse((await stored(page)).envelope) : sent;
    await dig(page); const gained = await durableState(page); assert(gained.dirt > snapshot.state.dirt);
    pending.release(snapshot); const message = await completed(page, mode === 'equal' ? '已经一致' : mode === 'upload' ? '已上传到云端' : '已同步到云端');
    assert.equal((await durableState(page)).dirt, gained.dirt); assert.equal((await exported(page)).dirt, gained.dirt);
    return { uploadedDirt: snapshot.state.dirt, preservedDirt: gained.dirt, message };
  });
  await check('new remote smart sync conflicts with fresh local gains', async () => {
    const pending = pendingRoute(); const page = await open(route => pending.hold(route));
    await begin(page, 'sync'); await pending.seen; await dig(page); const gained = await durableState(page);
    pending.release(remote(seed(900))); const message = await completed(page, '本地已有新进度');
    assert.equal((await durableState(page)).dirt, gained.dirt); assert.equal((await exported(page)).dirt, gained.dirt);
    assert(!requests.some(request => request.test === activeCase && request.method === 'PUT'));
    return { remoteDirt: 900, retainedLocalDirt: gained.dirt, message };
  });
  await check('confirmed import invalidates an older pending cloud response', async () => {
    const pending = pendingRoute(); const page = await open(route => pending.hold(route));
    await begin(page, 'download'); await pending.seen;
    await drawer(page, true); await page.locator('.save-code').fill(fixtures.encodeSave(remote(seed(777))));
    await page.locator('[data-save-import]').click(); await page.locator('[data-confirm-accept]').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).state.dirt === 777, fixtures.ENVELOPE_KEY);
    pending.release(remote(seed(900))); await page.waitForFunction(() => !document.querySelector('[data-cloud-sync]').disabled);
    const messageAfterImport = await status(page);
    assert.equal((await durableState(page)).dirt, 777); assert.equal((await exported(page)).dirt, 777);
    assert(messageAfterImport.includes('存档已导入'), 'A canceled old request must not replace the import success message');
    return { importedDirt: 777, rejectedRemoteDirt: 900, messageAfterImport };
  });
  await check('confirmed reset invalidates an older pending cloud response', async () => {
    const pending = pendingRoute(); const page = await open(route => pending.hold(route));
    await begin(page, 'download'); await pending.seen;
    await page.locator('.clear-button').click();
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.locator('[data-confirm-accept]').click()]);
    await page.locator('.drill-canvas').waitFor();
    pending.release(remote(seed(900))); assert.equal((await durableState(page)).dirt, 0);
    assert.equal((await exported(page)).dirt, 0);
    return { resetDirt: 0, rejectedRemoteDirt: 900 };
  });
  await check('leaving a page prevents a pending response from replacing its final save', async () => {
    const pending = pendingRoute(); const page = await open(route => pending.hold(route));
    await begin(page, 'download'); await pending.seen; await dig(page); const gained = await durableState(page);
    await page.goto('about:blank'); pending.release(remote(seed(900)));
    await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
    assert.equal((await durableState(page)).dirt, gained.dirt); assert.equal((await exported(page)).dirt, gained.dirt);
    return { savedBeforeExit: gained.dirt, restoredAfterReturn: (await durableState(page)).dirt };
  });
  const failed = results.filter(result => result.status === 'FAIL');
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, pageErrors: pageErrors.length, output }));
  await browser.close(); browser = null;
  if (failed.length || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
