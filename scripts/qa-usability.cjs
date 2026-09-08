const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-experience-qa';
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`));
const base = process.env.QA_URL || 'http://127.0.0.1:4173/earthcore/';
const results = [], pageErrors = [];
let browser;

async function open({ width = 1280, height = 844, member = false, event = false, overrides = {} } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width <= 920 });
  const seed = structuredClone(fixtures.live); seed.workers.crawler = 0;
  if (event) { seed.activeEvent = '地下空洞'; seed.eventSeconds = 5; }
  Object.assign(seed, overrides);
  await context.addInitScript(({ seed, member }) => {
    seed.lastSavedAt = Date.now();
    localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
    localStorage.setItem('earthcore-clicker-music-v1', 'false');
    localStorage.setItem('earthcore-clicker-sound-v1', 'false');
    if (member) sessionStorage.setItem('earthcore-clicker-member-session-v1', JSON.stringify({ userId: 1, accessToken: 'qa-session-only', nickname: 'QA' }));
  }, { seed, member });
  const page = await context.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.drill-canvas').waitFor();
  return page;
}
const save = page => page.evaluate(() => {
  document.querySelector('[data-save-export]').click();
  return JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));
});
const focused = locator => locator.evaluate(element => element === document.activeElement);
async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  try { await run(); results.push({ name, status: 'PASS' }); }
  catch (error) { results.push({ name, status: 'FAIL', error: error.message }); }
  finally { await Promise.all(browser.contexts().map(context => context.close())); }
  console.log(JSON.stringify(results.at(-1)));
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  for (const speed of [1, 4]) await check(`instruction Space holds and releases at x${speed}`, async () => {
    const page = await open(); await page.locator(`button[data-game-speed="${speed}"]`).click();
    const button = page.locator('.drill-instruction'), before = await save(page);
    await page.evaluate(() => window.addEventListener('keyup', event => {
      if (event.code !== 'Space') return;
      document.querySelector('[data-save-export]').click();
      window.__qaKeyupTerrain = JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')).terrain;
    }, { capture: true, once: true }));
    await button.focus(); await page.keyboard.down('Space'); await page.waitForTimeout(1000);
    const held = await save(page); assert(held.combo - before.combo >= speed, `Holding Space must dig before keyup: combo ${before.combo} -> ${held.combo}`);
    await page.keyboard.up('Space'); const released = await save(page); await page.waitForTimeout(350);
    assert.deepEqual((await save(page)).terrain, released.terrain, 'Releasing Space must stop drilling');
    assert.deepEqual(released.terrain, await page.evaluate(() => window.__qaKeyupTerrain), 'Native keyup click must not add a duplicate hit');
    await button.press('Enter'); assert((await save(page)).dirt > released.dirt);
  });
  await check('native controls keep Space behavior without digging', async () => {
    const page = await open(), before = await save(page);
    const sound = page.locator('#sound-enabled'); await sound.focus(); await sound.press('Space'); assert(await sound.isChecked());
    await page.locator('.save-button').press('Space'); assert(await page.locator('.save-drawer').isVisible());
    const summary = page.locator('.migration-tools summary'); await summary.focus(); await summary.press('Space');
    assert(await page.locator('.migration-tools').evaluate(element => element.open));
    assert.deepEqual((await save(page)).terrain, before.terrain);
  });
  for (const member of [false, true]) await check(`save drawer visible focus and Escape member=${member}`, async () => {
    const page = await open({ member }), toggle = page.locator('.save-button'); await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert(await focused(page.locator(member ? '[data-cloud-sync]' : '#member-mobile')));
    await page.keyboard.press('Escape'); assert(await page.locator('.save-drawer').isHidden());
    assert(await focused(toggle)); assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.click(); await page.locator('.save-close').click();
    assert(await page.locator('.save-drawer').isHidden()); assert(await focused(toggle));
  });
  await check('failed remote logout still clears local member state', async () => {
    const page = await open({ member: true });
    await page.route('**/member/auth/logout', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 503, msg: 'QA service unavailable' }) }));
    await page.locator('.save-button').click(); await page.locator('[data-member-logout]').click();
    await page.waitForFunction(() => document.querySelector('.save-status').textContent.includes('本地已退出'));
    assert((await page.locator('.save-status').textContent()).includes('远程退出未确认'));
    assert(await page.locator('.cloud-actions').isHidden()); assert(await page.locator('.member-login-form').isVisible());
    assert.equal(await page.evaluate(() => sessionStorage.getItem('earthcore-clicker-member-session-v1')), null);
    assert(!await page.locator('.save-button').evaluate(element => element.classList.contains('cloud-authenticated')));
  });
  await check('confirmation then save then skills receive Escape in order', async () => {
    const page = await open(); await page.locator('[data-store-tab="skills"]').click();
    await page.locator('.save-button').click(); await page.locator('.migration-tools summary').click();
    await page.locator('.save-code').fill('invalid-qa-code'); await page.locator('[data-save-import]').click();
    await page.locator('.confirm-dialog').waitFor(); await page.keyboard.press('Escape');
    assert(await page.locator('.confirm-dialog').isHidden()); assert(await page.locator('.save-drawer').isVisible());
    assert(await page.locator('.store-panel').evaluate(element => element.classList.contains('skill-mode')));
    await page.keyboard.press('Escape'); assert(await page.locator('.save-drawer').isHidden());
    assert(await page.locator('.store-panel').evaluate(element => element.classList.contains('skill-mode')));
    await page.keyboard.press('Escape'); assert(!await page.locator('.store-panel').evaluate(element => element.classList.contains('skill-mode')));
  });
  for (const [width, height] of [[320, 568], [390, 700], [768, 844]]) await check(`save actions clear mobile dock ${width}x${height}`, async () => {
    const page = await open({ width, height }); await page.locator('.save-button').click();
    await page.locator('.migration-tools summary').click(); await page.locator('[data-save-export]').scrollIntoViewIfNeeded();
    const drawer = await page.locator('.save-drawer').boundingBox(), dock = await page.locator('.mobile-dock').boundingBox();
    assert(drawer.y + drawer.height <= dock.y, 'Drawer must end above the navigation');
    for (const selector of ['[data-save-export]', '[data-save-import]']) {
      const button = page.locator(selector), box = await button.boundingBox();
      assert(box.y >= drawer.y && box.y + box.height <= dock.y);
      assert(await button.evaluate(element => { const box = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); }));
    }
    await page.locator('[data-save-export]').click(); assert((await page.locator('.save-code').inputValue()).length > 100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.screenshot({ path: `${output}/save-usability-${width}.png` });
    await page.keyboard.press('Escape'); assert(await page.locator('.save-drawer').isHidden());
  });
  for (const target of ['summary', '[data-event-choice="secure"]', 'outside']) await check(`event expiry preserves keyboard position from ${target}`, async () => {
    const page = await open({ event: true }), event = page.locator('.event-line');
    await event.locator('summary').click();
    const control = target === 'outside' ? page.locator('[data-store-tab="tools"]') : event.locator(target);
    await control.focus(); await event.waitFor({ state: 'hidden', timeout: 9000 });
    assert(await focused(target === 'outside' ? control : page.locator('.cargo-toggle')));
  });
  for (const runRules of [1, 2]) await check(`exhausted legacy save resumes and reaches core under rules ${runRules}`, async () => {
    const page = await open({ overrides: { runRules, layerIndex: 6, blockIndex: 35, blockHealth: 100, tools: { ...fixtures.live.tools, striker: 5 }, terrain: Array.from({ length: 140 }, () => ({ stage: 4, health: 0 })) } });
    const loaded = await save(page); assert(loaded.terrain.some(tile => tile.stage < 4));
    assert.equal(loaded.blockHealth, 100); assert.equal(loaded.runRules, runRules);
    const tool = page.locator('.tool-access-list button').first();
    for (let hit = 0; hit < 25 && (await save(page)).layerIndex < 7; hit++) {
      await tool.focus(); await tool.press('Enter'); await page.waitForTimeout(160);
    }
    const finished = await save(page); assert.equal(finished.layerIndex, 7);
    assert(finished.terrain.every(tile => tile.stage === 4)); assert(finished.dirt > loaded.dirt);
    assert(await page.locator('.core-completion').isVisible());
  });
  for (const input of ['touch', 'keyboard']) await check(`hover cannot change the explicitly selected sale item after ${input}`, async () => {
    const page = await open({ width: 768, overrides: fixtures.inventory });
    await page.locator('[data-store-tab="backpack"]').click();
    const amber = page.locator('[data-treasure-id="amber"]');
    if (input === 'touch') await amber.tap(); else await amber.focus();
    await page.locator('[data-treasure-id="pyriteRose"]').hover();
    assert((await page.locator('[data-treasure-name]').textContent()).includes('琥珀'));
    await page.locator('[data-sell-one]').click(); const sold = await save(page);
    assert.equal(sold.inventory.amber, 2); assert.equal(sold.inventory.pyriteRose, 3);
  });
  await check('switching categories clears an old receipt before it can cover new actions', async () => {
    const page = await open({ overrides: { ...fixtures.inventory, dirt: 1000 } });
    await page.locator('[data-purchase="striker"]').click(); assert(await page.locator('.feedback-toast').isVisible());
    await page.locator('[data-store-tab="backpack"]').click(); assert(await page.locator('.feedback-toast').isHidden());
    await page.locator('.backpack-sell-all').click();
    assert(Object.values((await save(page)).inventory).every(count => count === 0));
  });
  fs.writeFileSync(`${output}/usability-results.json`, JSON.stringify({ results, pageErrors }, null, 2));
  await browser.close();
  if (pageErrors.length || results.some(result => result.status === 'FAIL')) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
