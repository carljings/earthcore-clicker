const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium } = require('playwright');

const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-20260908';
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`));
const base = process.env.QA_URL || 'http://127.0.0.1:4188/earthcore/';
const results = [], pageErrors = [];

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  try {
    for (const [width, height] of [[844, 390], [320, 568], [390, 700], [1280, 844]]) {
      const touch = width <= 920, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      try {
        const seed = structuredClone(fixtures.rich);
        seed.workers = Object.fromEntries(Object.keys(seed.workers).map(id => [id, 0]));
        seed.inventory = Object.fromEntries(Object.keys(seed.inventory).map((id, index) => [id, index < 10 ? 3 : 0]));
        seed.discoveries = fixtures.inventory.discoveries;
        await context.addInitScript(seed => {
          seed.lastSavedAt = Date.now();
          localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
          localStorage.setItem('earthcore-clicker-music-v1', 'false');
          localStorage.setItem('earthcore-clicker-sound-v1', 'false');
        }, seed);
        const page = await context.newPage(); page.setDefaultTimeout(6000);
        page.on('pageerror', error => pageErrors.push(error.message));
        await page.goto(base, { waitUntil: 'networkidle' });
        await page.locator('.drill-canvas').waitFor();
        const activate = locator => touch ? locator.tap() : locator.click();
        await activate(page.locator(touch ? '[data-mobile-tab="backpack"]' : '[data-store-tab="backpack"]'));
        await page.screenshot({ path: `${output}/backpack-height-${width}-open.png` });
        for (const index of [1, 9]) {
          const slot = page.locator('.treasure-slot[data-treasure-id]').nth(index), id = await slot.getAttribute('data-treasure-id');
          const name = (await slot.getAttribute('aria-label')).split('，')[0];
          await activate(slot);
          assert.equal(await page.locator('[data-treasure-name]').textContent(), name, 'Choosing a different treasure updates its details');
          const owned = () => page.locator(`[data-treasure-id="${id}"] b`).textContent();
          assert.equal(await owned(), touch ? '×3' : '×2', 'Touch selects; mouse click keeps its existing one-item sale');
          const lore = page.locator('.treasure-lore');
          if (!await lore.evaluate(element => element.open)) await activate(lore.locator('summary'));
          const separated = await page.evaluate(() => {
            const grid = document.querySelector('.backpack-grid').getBoundingClientRect(), details = document.querySelector('.treasure-details').getBoundingClientRect();
            return grid.bottom <= details.top + 1 || details.bottom <= grid.top + 1 || grid.right <= details.left + 1 || details.right <= grid.left + 1;
          });
          assert(separated, 'Expanded treasure details must not overlap the treasure grid');
          await activate(page.locator('[data-sell-one]'));
          assert.equal(await owned(), touch ? '×2' : '×1', 'The visible sale action sells the selected treasure');
          const dismiss = page.locator('[data-dismiss-toast]'); if (await dismiss.isVisible()) await activate(dismiss);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'The layout does not create horizontal page overflow');
        await page.locator('.treasure-details').scrollIntoViewIfNeeded();
        await page.waitForFunction(() => document.querySelector('.sale-flight-layer').childElementCount === 0);
        await page.screenshot({ path: `${output}/backpack-height-${width}-details.png` });
        results.push({ width, height, status: 'PASS' });
      } catch (error) { results.push({ width, height, status: 'FAIL', error: error.message }); }
      finally { await context.close(); }
      console.log(JSON.stringify(results.at(-1)));
    }
  } finally { await browser.close(); }
  fs.writeFileSync(`${output}/backpack-height-results.json`, JSON.stringify({ results, pageErrors }, null, 2));
  if (pageErrors.length || results.some(result => result.status === 'FAIL')) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
