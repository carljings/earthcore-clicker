// Fresh isolated browser storage; normal game speed and trusted UI actions only.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync } = require('node:child_process'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-finale-browser';
const url = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/', speed = Number(process.env.QA_SPEED || 4);
const executablePath = process.env.QA_BROWSER || path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
assert([1, 2, 4].includes(speed)); assert(executablePath.includes('Google Chrome for Testing.app')); assert(fs.existsSync(executablePath));
fs.mkdirSync(output, { recursive: true });
const entry = path.join(output, 'browser-policy.ts'), bundle = path.join(output, 'browser-policy.cjs');
fs.writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'scripts/qa-finale-policy'))};\nexport * from ${JSON.stringify(path.join(root, 'scripts/qa-engine'))};\nexport { BADGES } from ${JSON.stringify(path.join(root, 'src/game/content'))};\nexport { hasWon } from ${JSON.stringify(path.join(root, 'src/game/finale'))};`);
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${bundle}`], { stdio: 'pipe' });
const game = require(bundle), events = [], errors = [], blockedRequests = [], thresholds = new Set();
const eventsFile = path.join(output, 'events.jsonl'), resultFile = path.join(output, 'result.json'); fs.writeFileSync(eventsFile, '');
let browser, page, start = 0, clicks = 0, lastState, initialState, loadedScript, browserVersion, peakBalance = 0;
const elapsed = () => start ? (Date.now() - start) / 1000 : 0;
function record(event) {
  const entry = { seconds: elapsed(), ...event }; events.push(entry); fs.appendFileSync(eventsFile, JSON.stringify(entry) + '\n');
  if (event.type !== 'purchase' || event.cost >= 1e6) console.log(JSON.stringify(entry));
}
async function read() {
  lastState = await page.evaluate(() => JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')));
  if (lastState) {
    peakBalance = Math.max(peakBalance, lastState.dirt);
    for (const amount of [1e6, 1e7, 5e7, 1e8, 5e8, 1e9, 5e9, 1e10]) if (lastState.dirt >= amount && !thresholds.has(amount)) {
      thresholds.add(amount); record({ type: 'wallet-threshold', amount, wallet: lastState.dirt, layer: lastState.layerIndex });
    }
  }
  return lastState;
}
async function saveResult(extra = {}) {
  const inputs = await page?.evaluate(() => window.__finaleInputs).catch(() => null);
  const result = { type: `Actual Chrome for Testing playthrough at normal game x${speed}; fresh storage, trusted UI mining and purchases, no resource/skill/random/clock injection. Not a human or x1 timing measurement.`, url, loadedScript, executablePath, browserVersion, gameSpeed: speed, seconds: elapsed(), completed: Boolean(lastState && game.hasWon(lastState)), clicks, peakBalance, initialState, state: lastState, inputs, events, errors, blockedRequests, ...extra };
  fs.writeFileSync(resultFile, JSON.stringify(result, null, 2)); return result;
}
async function tab(name) { await page.locator(`[data-store-tab="${name}"]`).click(); }
async function expand(selector) { const panel = page.locator(selector); if (!await panel.evaluate(node => node.open)) await panel.locator('summary').click(); }
async function clickMovingButton(selector) {
  const button = page.locator(selector), box = await button.boundingBox(); assert(box);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  assert(await button.evaluate((node, point) => node.contains(document.elementFromPoint(point.x, point.y)), point), `Covered control: ${selector}`);
  await page.mouse.click(point.x, point.y);
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath, args: ['--no-proxy-server'] }); browserVersion = browser.version();
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.route('**/*', route => {
    const request = route.request();
    if (/\/app-api(?:\/|$)/.test(request.url()) || !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      blockedRequests.push({ method: request.method(), url: request.url() }); return route.abort();
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    if (location.origin === "null") return;
    for (const name of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${name}-v1`, 'false');
    window.__finaleInputs = { trustedDrills: 0, untrustedDrills: 0, transactions: [] };
    let pending;
    document.addEventListener('click', event => {
      if (event.target.closest?.('.tool-access-list button')) window.__finaleInputs[event.isTrusted ? 'trustedDrills' : 'untrustedDrills']++;
      const id = event.target.closest?.('[data-purchase]')?.dataset.purchase || (event.target.closest?.('[data-skill-upgrade]') ? document.querySelector('[data-skill-inspector]').dataset.skillId : null);
      if (!id) return;
      // Flush through the app's read-only export action before this same native purchase event.
      document.querySelector('[data-save-export]').click();
      pending = { id, trusted: event.isTrusted, before: JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')) };
    }, true);
    document.addEventListener('click', event => {
      const id = event.target.closest?.('[data-purchase]')?.dataset.purchase || (event.target.closest?.('[data-skill-upgrade]') ? document.querySelector('[data-skill-inspector]').dataset.skillId : null);
      if (!id || pending?.id !== id) return;
      const after = JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));
      window.__finaleInputs.transactions.push({ id, trusted: pending.trusted, balanceBefore: pending.before.dirt, balanceAfter: after.dirt, newBadges: after.badges.filter(badge => !pending.before.badges.includes(badge)), beforeLevel: pending.before.skills[id] ?? pending.before.tools[id] ?? pending.before.workers[id], afterLevel: after.skills[id] ?? after.tools[id] ?? after.workers[id] });
      if (id === 'coreMastery') window.__finaleInputs.finalPurchase = { ...pending, after };
      pending = null;
    });
  });
  page = await context.newPage(); page.setDefaultTimeout(6000); page.on('pageerror', error => { errors.push(error.message); record({ type: 'pageerror', message: error.message }); });
  await page.goto(url, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  initialState = await read(); assert.equal(initialState.dirt, 0); assert.equal(initialState.runStats.purchases, 0); assert.equal(initialState.layerIndex, 0); assert.equal(initialState.skills.coreMastery, 0); assert(initialState.version >= 8, 'Preview still serves the old game build');
  loadedScript = await page.locator('script[type="module"][src]').getAttribute('src');
  if (process.env.QA_EXPECT_JS) assert(loadedScript.endsWith(process.env.QA_EXPECT_JS), `Wrong preview artifact: ${loadedScript}`);
  await page.locator(`[data-game-speed="${speed}"]`).click(); start = Date.now();
  record({ type: 'start', browserVersion, loadedScript, gameSpeed: speed, balance: initialState.dirt }); await page.screenshot({ path: path.join(output, 'start.png') });
  let nextHit = 0, nextManage = 0, nextSell = 30000 / speed, nextCache = 20000 / speed, nextLog = 60000, descentSince = 0, lastLayer = 0, extractionSeen = false;
  while (elapsed() < Number(process.env.RUN_MINUTES || 40) * 60) {
    if (errors.length) throw new Error('Page error during playthrough');
    let now = Date.now() - start, state = await read(); if (game.hasWon(state)) break;
    if (state.layerIndex !== lastLayer) { lastLayer = state.layerIndex; record({ type: 'layer', layer: lastLayer, wallet: state.dirt, clicks, purchases: state.runStats.purchases }); await page.screenshot({ path: path.join(output, `layer-${lastLayer}.png`) }); }
    if (state.awaitingDescent && state.layerIndex < 6) {
      if (!descentSince) descentSince = now;
      if (now - descentSince >= 5000 / speed) { await clickMovingButton('.descend-button'); descentSince = 0; state = await read(); }
    }
    if (state.awaitingDescent && state.layerIndex === 6 && !extractionSeen) { extractionSeen = true; record({ type: 'finale-extraction', wallet: state.dirt, mastery: state.skills.coreMastery, purchases: state.runStats.purchases }); await page.screenshot({ path: path.join(output, 'finale-extraction.png') }); }
    if (now >= nextSell) { await tab('backpack'); const sell = page.locator('.backpack-sell-all'); if (await sell.isEnabled()) { await sell.click(); record({ type: 'sale', wallet: (await read()).dirt }); } nextSell = now + 30000 / speed; }
    if (now >= nextCache) {
      state = await read();
      if (state.sealedCaches) {
        await expand('.cache-console'); const choices = ['wealth', 'power', 'survey'], choice = choices[Math.floor(now * speed / 20000) % 3], button = page.locator(`[data-cache="${choice}"]`);
        if (await button.isEnabled()) { await button.click(); record({ type: 'cache', choice, wallet: (await read()).dirt }); }
      }
      nextCache = now + 20000 / speed;
    }
    if (now >= nextManage) {
      for (let count = 0; count < 8; count++) {
        state = await read(); const item = state.skills.earthSong > 0 ? game.chooseFinaleGoal(state) : game.choosePurchase(state, game.profiles[1]);
        if (!item || !game.canPurchase(state, item.id)) break;
        const category = item.id in state.tools ? 'tools' : item.id in state.workers ? 'workers' : 'skills'; await tab(category);
        const card = page.locator(`[data-purchase="${item.id}"]`), before = game.getPurchaseLevel(state, item.id), cost = game.costAtLevel(item.baseCost, item.scale, before);
        if (category === 'skills') { await card.focus(); assert.equal(await page.locator('[data-skill-inspector]').getAttribute('data-skill-id'), item.id); await page.locator('[data-skill-upgrade]').click(); }
        else await card.click();
        const after = await read(), transaction = await page.evaluate(() => window.__finaleInputs.transactions.at(-1));
        peakBalance = Math.max(peakBalance, transaction.balanceBefore, transaction.balanceAfter);
        assert.equal(game.getPurchaseLevel(after, item.id), before + 1); assert.equal(transaction.id, item.id); assert.equal(transaction.trusted, true);
        const expectedBalance = transaction.newBadges.reduce((balance, id) => balance + (game.BADGES.find(badge => badge.id === id)?.rewardDirt ?? 0), transaction.balanceBefore - cost);
        assert.equal(transaction.balanceAfter, expectedBalance);
        record({ type: 'purchase', layer: state.layerIndex, id: item.id, before, after: before + 1, cost, ...transaction });
        if (game.hasWon(after)) break;
      }
      await tab('tools'); if (game.hasWon(await read())) break;
      await expand('.contract-zone'); for (let count = 0; count < 5 && await page.locator('.contract-card.ready').count(); count++) await page.locator('.contract-card.ready').first().click();
      nextManage = Date.now() - start + 10000 / speed;
    }
    if (now >= nextHit) {
      const button = page.locator('.tool-access-list button').last(); await button.focus(); await button.click(); clicks++; nextHit = Date.now() - start + 500 / speed;
    }
    if (now >= nextLog) { state = await read(); record({ type: 'progress', minute: elapsed() / 60, layer: state.layerIndex, block: state.blockIndex, blockHealth: state.blockHealth, wallet: state.dirt, awaitingDescent: state.awaitingDescent, purchases: state.runStats.purchases, clicks }); await saveResult(); nextLog = now + 60000; }
    await page.waitForTimeout(25);
  }
  await read(); const result = await saveResult(), final = result.inputs?.finalPurchase;
  assert(result.completed, 'Run reached its real-time limit before purchasing the final skill'); assert.equal(lastState.skills.coreMastery, 1); assert.equal(lastState.layerIndex, 7);
  assert(final?.trusted); assert(final.before.dirt >= 1e10); assert.equal(final.after.dirt, final.before.dirt - 1e10); assert(result.peakBalance >= 1e10); assert.equal(result.inputs.untrustedDrills, 0);
  assert(result.inputs.transactions.every(transaction => transaction.trusted));
  assert.equal(result.inputs.transactions.length, lastState.runStats.purchases); assert.equal(result.inputs.trustedDrills, clicks);
  for (const [id, level] of Object.entries(game.requiredFinaleSkills())) assert(lastState.skills[id] >= level, `Missing final prerequisite: ${id}`);
  await page.screenshot({ path: path.join(output, 'completed.png'), fullPage: true }); record({ type: 'completed', minutes: elapsed() / 60, clicks, wallet: lastState.dirt, finalPurchaseBefore: final.before.dirt, finalPurchaseAfter: final.after.dirt }); await saveResult();
  await browser.close();
})().catch(async error => {
  record({ type: 'failure', message: error.stack || String(error) }); await read().catch(() => {}); await saveResult({ failure: error.stack || String(error) }).catch(() => {});
  await page?.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {}); await browser?.close(); process.exitCode = 1;
});
