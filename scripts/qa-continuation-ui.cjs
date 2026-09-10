// Synthetic save boundaries for continued UX regression; not pacing evidence.
// Uses isolated browser contexts and blocks writes and external API requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium, webkit, firefox } = require('playwright');

const root = path.resolve(__dirname, '..');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-continuation-ui';
const url = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const origin = new URL(url).origin;
const saveKey = 'earthcore-clicker-save-v2';
const engine = process.env.QA_ENGINE || 'chromium';
const browserType = { chromium, webkit, firefox }[engine];
assert(browserType, `Unsupported QA_ENGINE: ${engine}`);
fs.mkdirSync(output, { recursive: true });
const entry = path.join(output, 'fixture-entry.ts');
const bundle = path.join(output, 'fixture.cjs');
fs.writeFileSync(entry, ['state', 'content', 'math'].map((name) => `export * from ${JSON.stringify(path.join(root, 'src/game', name))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${bundle}`], { stdio: 'pipe' });
const game = require(bundle);
const results = [], errors = [], consoleErrors = [], builds = new Set();
let browserVersion;
const report = () => fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ url, engine, browserVersion, scope: 'Synthetic isolated save fixtures; no real account or API writes, no clock patches.', builds: [...builds], results, errors, consoleErrors }, null, 2));

function fixture(final = false) {
  const state = game.createInitialState(Date.now());
  state.badges = game.BADGES.map((badge) => badge.id);
  state.version = final ? 8 : 7;
  state.layerIndex = final ? 6 : 7;
  state.blockIndex = game.LAYERS.at(-1).blocks - 1;
  state.awaitingDescent = final;
  state.blockHealth = final ? Math.ceil(game.blockHealth(game.LAYERS.at(-1), state.blockIndex) * 1.25) : 0;
  state.runStats.layersCleared = 7;
  state.dirt = final ? 1e10 : 49_123_456.75;
  state.tools.striker = 1;
  state.research.drive = 2;
  state.coreData = 7;
  state.sealedCaches = 3;
  state.inventory.amber = 3;
  state.discoveries = ['amber'];
  state.equipped = ['amber'];
  state.terrain = state.terrain.map(() => ({ stage: 4, health: 0 }));
  if (final) for (const skill of game.SKILLS) state.skills[skill.id] = skill.id === 'coreMastery' ? 0 : skill.maxLevel;
  return state;
}

async function snapshot(page) {
  return page.evaluate((key) => { document.querySelector('[data-save-export]').click(); return JSON.parse(localStorage.getItem(key)); }, saveKey);
}
async function geometry(page, selector) {
  return page.locator(selector).evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const hit = [[.5,.5],[.1,.1],[.9,.9]].map(([x,y]) => { const top = document.elementFromPoint(rect.x + rect.width*x, rect.y + rect.height*y); return { hit: !!top && node.contains(top), top: top?.className || top?.tagName }; });
    const clips = []; let parent = node.parentElement;
    while (parent) { const style = getComputedStyle(parent); if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) clips.push({ node: parent.className, rect: parent.getBoundingClientRect().toJSON(), overflow: style.overflowY, scrollTop: parent.scrollTop, clientHeight: parent.clientHeight, scrollHeight: parent.scrollHeight }); parent = parent.parentElement; }
    return { rect: rect.toJSON(), hit, clips, scrollY, height: innerHeight, focused: node === document.activeElement, text: node.textContent, documentWidth: document.documentElement.scrollWidth, width: innerWidth };
  });
}
async function capture(page, name) { await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false }); }
async function activate(page, selector, touch) { await (touch ? page.locator(selector).tap() : page.locator(selector).click()); }
async function visibleAction(page, selector) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const layout = await geometry(page, selector);
  assert(layout.hit.every((point) => point.hit), `${selector} blocked: ${JSON.stringify(layout)}`);
  assert(layout.rect.height >= 44, `${selector} is shorter than the 44px touch requirement`);
  return layout;
}

(async () => {
  const browser = await browserType.launch({ headless: true, ...(engine === 'chromium' ? { executablePath: chromium.executablePath(), args: ['--no-proxy-server'] } : {}) });
  browserVersion = browser.version();
  try {
    for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
      for (const kind of ['legacy-goal', 'paid-finale', 'fractional-first-skill', 'fractional-final-skill']) {
        if (kind.startsWith('fractional') && viewport.width !== 320) continue;
        const final = kind === 'paid-finale' || kind === 'fractional-final-skill';
        const name = `${kind}-${viewport.width}x${viewport.height}`;
        const context = await browser.newContext({ viewport, hasTouch: viewport.width <= 920 });
        const seed = kind === 'fractional-first-skill' ? game.createInitialState(Date.now()) : fixture(final);
        if (kind.startsWith('fractional')) { seed.dirt = final ? 1e10 - .5 : 79.5; seed.badges = game.BADGES.map((badge) => badge.id); }
        const item = { name, viewport, status: 'running', stages: {} };
        results.push(item);
        await context.route('**/*', (route) => {
          const request = route.request();
          return new URL(request.url()).origin !== origin || !['GET', 'HEAD'].includes(request.method()) || request.url().includes('/app-api/') ? route.abort() : route.continue();
        });
        await context.addInitScript(({ seed, saveKey, origin }) => {
          if (location.origin !== origin || localStorage.getItem(saveKey)) return;
          seed.lastSavedAt = Date.now(); localStorage.setItem(saveKey, JSON.stringify(seed));
          for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
          localStorage.setItem('earthcore-clicker-game-speed-v1', '1');
        }, { seed, saveKey, origin });
        const page = await context.newPage(); page.setDefaultTimeout(7000);
        page.on('pageerror', (error) => errors.push({ name, message: error.message }));
        page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push({ name, message: message.text() }); });
        try {
          await page.goto(url, { waitUntil: 'networkidle' });
          const script = await page.locator('script[type="module"][src]').getAttribute('src'); builds.add(script);
          if (process.env.QA_EXPECT_JS) assert(script.endsWith(process.env.QA_EXPECT_JS), `Unexpected runtime: ${script}`);
          if (kind.startsWith('fractional')) {
            const id = final ? 'coreMastery' : 'force';
            const finaleShortfall = final ? await page.locator('[data-finale-shortfall]').textContent() : null;
            await activate(page, final ? '[data-finale-skill]' : '[data-store-tab="skills"]', true);
            await page.locator(`.skill-node[data-purchase="${id}"]`).focus();
            item.shortfallEvidence = await page.locator(`.skill-node[data-purchase="${id}"]`).evaluate((node) => ({ shortfall: node.dataset.shortfall, aria: node.getAttribute('aria-label'), title: node.title }));
            item.shortfallEvidence.finale = finaleShortfall;
            item.shortfallEvidence.inspector = await page.locator('[data-skill-inspector-cost]').textContent();
            assert(await page.locator('[data-skill-upgrade]').isDisabled());
            await capture(page, `${name}-shortfall`);
            assert.equal(item.shortfallEvidence.shortfall, '<1', 'A half-dirt shortage must use the existing positive fractional label');
            for (const field of ['aria', 'title', 'inspector', ...(final ? ['finale'] : [])]) assert.match(item.shortfallEvidence[field], /还差\s*<1/, `Positive shortage missing from ${field}`);
            await page.locator(`.skill-node[data-purchase="${id}"]`).press('Enter');
            const unchanged = await snapshot(page); assert.equal(unchanged.dirt, seed.dirt); assert.equal(unchanged.skills[id], seed.skills[id]);
            item.status = 'passed';
            continue;
          }
          assert(await page.locator('.finale-panel').isVisible());
          assert(!(await page.locator('.core-completion').isVisible()));
          assert(!(await page.locator('.descend-button').isVisible()));
          assert(await page.locator('.prestige-button').isDisabled());
          const restored = await snapshot(page);
          for (const key of ['dirt', 'tools', 'workers', 'skills', 'inventory', 'discoveries', 'equipped', 'research', 'coreData', 'badges', 'sealedCaches']) assert.deepEqual(restored[key], seed[key], `Restore changed ${key}`);
          item.stages.initialGoal = await geometry(page, '[data-finale-skill]');
          await capture(page, `${name}-field`);
          item.stages.goalReachable = await visibleAction(page, '[data-finale-skill]');
          await activate(page, '[data-finale-skill]', viewport.width <= 920);
          const inspected = await page.locator('[data-skill-inspector]').getAttribute('data-skill-id');
          item.inspected = inspected;
          const unchanged = await snapshot(page);
          assert.deepEqual(unchanged.skills, seed.skills); assert.equal(unchanged.dirt, seed.dirt);
          assert(await page.locator(`.skill-node[data-purchase="${inspected}"]`).evaluate((node) => node === document.activeElement));
          item.stages.skillInitial = await geometry(page, '[data-skill-upgrade]');
          await capture(page, `${name}-skill`);
          item.stages.skillReachable = await visibleAction(page, '[data-skill-upgrade]');
          if (!final) {
            await activate(page, '[data-skill-upgrade]', viewport.width <= 920);
            const bought = await snapshot(page);
            assert.equal(bought.skills[inspected], seed.skills[inspected] + 1);
            assert(bought.dirt < seed.dirt);
            await activate(page, '[data-skill-close]', viewport.width <= 920);
            await activate(page, '[data-finale-skill]', viewport.width <= 920);
            item.nextInspected = await page.locator('[data-skill-inspector]').getAttribute('data-skill-id');
            await visibleAction(page, '[data-skill-upgrade]');
            await activate(page, '[data-skill-close]', viewport.width <= 920);
            await page.locator('.drill-instruction').press('Enter');
            assert((await snapshot(page)).dirt > bought.dirt);
          } else {
            assert.equal(inspected, 'coreMastery');
            await activate(page, '[data-skill-upgrade]', viewport.width <= 920);
            const paid = await snapshot(page); assert.equal(paid.dirt, 0); assert.equal(paid.skills.coreMastery, 1); assert.equal(paid.layerIndex, 7);
            await page.locator('.core-completion').waitFor({ state: 'visible' });
            await page.waitForFunction(() => document.activeElement === document.querySelector('[data-completion-archive]'));
            item.stages.afterPayment = await geometry(page, '[data-completion-archive]');
            item.focusAfterPayment = await page.evaluate(() => ({ text: document.activeElement?.textContent, hidden: document.activeElement?.closest('[hidden]')?.tagName || null }));
            await capture(page, `${name}-completion`);
            assert(item.stages.afterPayment.hit.every((point) => point.hit), 'Completion must be reachable immediately without test scrolling or closing skills');
            assert(item.stages.afterPayment.focused, 'Completion action must receive focus after paying the final skill');
            assert(!(await page.locator('.store-panel').evaluate((node) => node.classList.contains('skill-mode'))));
            await activate(page, '[data-completion-dismiss]', viewport.width <= 920);
            assert(await page.locator('.core-completion').isHidden());
            assert(await page.locator('.completion-toggle').evaluate((node) => node === document.activeElement));
            await snapshot(page);
            await page.waitForTimeout(650);
            assert(await page.locator('.core-completion').isHidden(), 'Ordinary renders must not reopen a dismissed completion');
            assert(await page.locator('.completion-toggle').evaluate((node) => node === document.activeElement), 'Ordinary renders must preserve focus after dismissal');
            item.stages.dismissedCompletion = await geometry(page, '.completion-toggle');
            await activate(page, '.completion-toggle', viewport.width <= 920);
            assert(await page.locator('.core-completion').isVisible());
            await activate(page, '[data-completion-archive]', viewport.width <= 920);
            item.stages.research = await geometry(page, '.research-zone');
            await capture(page, `${name}-research`);
            await activate(page, '.research-card:first-child', viewport.width <= 920);
            const researched = await snapshot(page);
            assert.equal(researched.research.drive, seed.research.drive + 1);
            assert.equal(researched.coreData, seed.coreData - 4);
            item.stages.prestigeReachable = await visibleAction(page, '.prestige-button');
            await activate(page, '.prestige-button', viewport.width <= 920);
            await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).layerIndex === 0, saveKey);
            const next = await snapshot(page);
            assert.equal(next.layerIndex, 0); assert.equal(next.skills.coreMastery, 0); assert.equal(next.runRules, 2);
            assert.deepEqual(next.research, researched.research); assert.deepEqual(next.discoveries, seed.discoveries);
            assert(await page.locator('.feedback-toast').isVisible(), 'Starting the expedition must preserve the earned core-data receipt');
            item.nextRunReceipt = await page.locator('.toast').textContent();
            const earned = next.coreData - researched.coreData;
            assert(earned > 0); assert.equal(item.nextRunReceipt, `新一轮已开始 · +${earned} 地核数据`);
            item.stages.nextRunField = await geometry(page, '.drill-canvas');
            item.nextRunLocation = await page.evaluate(() => ({ scrollY, focus: document.activeElement?.className, selectedMobileTab: document.querySelector('[data-mobile-tab][aria-pressed="true"]')?.getAttribute('data-mobile-tab') }));
            await capture(page, `${name}-next-run`);
            assert(item.stages.nextRunField.rect.bottom > 0 && item.stages.nextRunField.rect.top < viewport.height, 'A new expedition should return to the visible digging field');
            assert(item.stages.nextRunField.focused, 'The new expedition should focus the digging canvas');
            if (viewport.width <= 920) assert.equal(item.nextRunLocation.selectedMobileTab, 'field', 'A new expedition should select the field dock item');
          }
          item.status = 'passed';
        } catch (error) {
          item.status = 'failed'; item.error = error.stack;
          await capture(page, `${name}-failure`).catch(() => {});
        } finally { await context.close(); report(); console.log(JSON.stringify({ name, status: item.status, error: item.error })); }
      }
    }
  } finally { await browser.close(); }
  if (results.some((item) => item.status !== 'passed') || errors.length || consoleErrors.length) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; report(); });
