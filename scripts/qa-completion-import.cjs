// Synthetic isolated save transfer; this checks focus, not progression pacing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const browsers = require('playwright');

const root = path.resolve(__dirname, '..');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-completion-import';
const url = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const engine = process.env.QA_ENGINE || 'chromium';
assert(['chromium', 'webkit', 'firefox'].includes(engine), `Unsupported QA_ENGINE: ${engine}`);
const origin = new URL(url).origin, saveKey = 'earthcore-clicker-save-v2';
fs.mkdirSync(output, { recursive: true });
const entry = path.join(output, 'fixture.ts'), bundle = path.join(output, 'fixture.cjs');
fs.writeFileSync(entry, ['state', 'content', 'save-envelope'].map((name) => `export * from ${JSON.stringify(path.join(root, 'src/game', name))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', `--outfile=${bundle}`], { stdio: 'pipe' });
const game = require(bundle), results = [], errors = [];

(async () => {
  const browser = await browsers[engine].launch(engine === 'chromium' ? { headless: true, executablePath: browsers.chromium.executablePath(), args: ['--no-proxy-server'] } : { headless: true });
  try {
    for (const viewport of [{ width: 320, height: 568 }, { width: 1280, height: 720 }]) {
      const context = await browser.newContext({ viewport });
      const state = game.createInitialState(Date.now()); state.badges = game.BADGES.map((badge) => badge.id);
      const completed = structuredClone(state); completed.layerIndex = 7; completed.blockHealth = 0; completed.skills.coreMastery = 1;
      completed.runStats.layersCleared = 7; completed.terrain = completed.terrain.map(() => ({ stage: 4, health: 0 }));
      const code = game.encodeSave(game.createEnvelope(completed));
      const result = { viewport, status: 'running' }; results.push(result);
      await context.route('**/*', (route) => {
        const request = route.request();
        return new URL(request.url()).origin !== origin || !['GET', 'HEAD'].includes(request.method()) || request.url().includes('/app-api/') ? route.abort() : route.continue();
      });
      await context.addInitScript(({ state, origin, saveKey }) => {
        if (location.origin !== origin || localStorage.getItem(saveKey)) return;
        state.lastSavedAt = Date.now(); localStorage.setItem(saveKey, JSON.stringify(state));
        for (const kind of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${kind}-v1`, 'false');
      }, { state, origin, saveKey });
      const page = await context.newPage(); page.setDefaultTimeout(7_000);
      page.on('pageerror', (error) => errors.push(error.message));
      try {
        await page.goto(url, { waitUntil: 'networkidle' });
        result.runtime = await page.locator('script[type="module"][src]').getAttribute('src');
        if (process.env.QA_EXPECT_JS) assert(result.runtime.endsWith(process.env.QA_EXPECT_JS), `Unexpected runtime: ${result.runtime}`);
        await page.locator('.save-button').click(); await page.locator('.migration-tools summary').click();
        await page.locator('.save-code').fill(code);
        // Safari mouse clicks do not focus buttons. Use keyboard activation so
        // the dialog has a focused caller to restore on every engine.
        await page.locator('[data-save-import]').press('Enter');
        result.scrollBefore = await page.evaluate(() => scrollY);
        await page.locator('[data-confirm-accept]').click();
        await page.waitForFunction(() => document.querySelector('.save-status')?.textContent.includes('存档已导入'));
        result.after = await page.evaluate((saveKey) => {
          const drawer = document.querySelector('.save-drawer'), active = document.activeElement, bounds = active.getBoundingClientRect();
          const top = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
          const state = JSON.parse(localStorage.getItem(saveKey));
          return { drawerOpen: !drawer.hidden, focusWithinDrawer: drawer.contains(active), focused: { tag: active.tagName, class: active.className, text: active.textContent.slice(0, 80) }, focusUncovered: !!top && active.contains(top), scrollY, saved: { layerIndex: state.layerIndex, mastery: state.skills.coreMastery }, status: document.querySelector('.save-status').textContent };
        }, saveKey);
        await page.screenshot({ path: path.join(output, `import-${viewport.width}.png`) });
        assert.deepEqual(result.after.saved, { layerIndex: 7, mastery: 1 });
        assert(result.after.drawerOpen, 'Import must leave the save result available');
        assert(result.after.focusWithinDrawer, 'Importing a completed save must not focus the completion card behind the save drawer');
        assert(result.after.focusUncovered, 'The import result must retain an uncovered focused control');
        assert(Math.abs(result.after.scrollY - result.scrollBefore) <= 1, 'Import must not scroll to the mining field');
        result.status = 'passed';
      } catch (error) { result.status = 'failed'; result.error = error.message; }
      finally { await context.close(); }
    }
    assert.equal(errors.length, 0, errors.join('\n'));
    assert(results.every((result) => result.status === 'passed'), JSON.stringify(results, null, 2));
  } finally {
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ url, engine, scope: 'Synthetic isolated completed-save import; external requests and writes blocked.', results, errors }, null, 2));
    await browser.close();
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
