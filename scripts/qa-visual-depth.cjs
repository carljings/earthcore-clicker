const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { build } = require('esbuild');

const base = process.env.QA_URL || 'http://127.0.0.1:4187/earthcore/';
const output = process.env.QA_OUTPUT || '/tmp/earthcore-qa-visual-depth';
const results = [], pageErrors = [], builds = new Set();
let browser, game, currentPage;
const fresh = () => game.createInitialState(0);
const saved = page => page.evaluate(() => {
  document.querySelector('[data-save-export]').click();
  return JSON.parse(localStorage.getItem('earthcore-clicker-envelope-v2')).state;
});
const activate = (page, locator) => page.viewportSize().width <= 920 ? locator.tap() : locator.click();
const rect = locator => locator.evaluate(element => element.getBoundingClientRect().toJSON());
const inside = (inner, outer) => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1 && inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
const snapshot = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({
  base, browserVersion: browser.version(), builds: [...builds], results, pageErrors,
  boundary: 'Isolated test saves; cloud, external origins, and non-GET/HEAD requests blocked. Native Playwright pointer, touch and keyboard input; save export only flushes state for observation. Mobile viewports are emulated, not physical devices.'
}, null, 2));

async function open(seed, width, height) {
  const touch = width <= 920, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    return url.origin !== new URL(base).origin || url.pathname.includes('/app-api/') || !['GET', 'HEAD'].includes(request.method()) ? route.abort() : route.continue();
  });
  await context.addInitScript(seed => {
    seed.lastSavedAt = Date.now();
    localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
    for (const key of ['sound', 'music']) localStorage.setItem(`earthcore-clicker-${key}-v1`, 'false');
  }, seed);
  const page = await context.newPage(); currentPage = page; page.setDefaultTimeout(7000);
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' }); await page.evaluate(() => document.fonts.ready);
  await page.locator('.drill-canvas').waitFor();
  const currentBuild = await page.locator('script[type="module"]').getAttribute('src'); builds.add(currentBuild);
  if (process.env.QA_EXPECTED_BUILD) assert.equal(currentBuild, process.env.QA_EXPECTED_BUILD, 'The requested frozen build is served');
  return page;
}

async function check(name, run) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  const errorCount = pageErrors.length, screenshot = `${name.replace(/[^a-z0-9]+/gi, '-')}.png`;
  currentPage = undefined;
  try {
    const evidence = await run();
    assert.equal(pageErrors.length, errorCount, 'No page exception');
    assert(await currentPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No page horizontal overflow');
    results.push({ name, status: 'PASS', evidence, screenshot });
  } catch (error) { results.push({ name, status: 'FAIL', error: error.stack, screenshot }); }
  finally {
    if (currentPage && !currentPage.isClosed()) await currentPage.screenshot({ path: path.join(output, screenshot) }).catch(() => {});
    await Promise.all(browser.contexts().map(context => context.close())); snapshot();
  }
  console.log(JSON.stringify(results.at(-1)));
}

async function reachable(locator, minHeight = 0) {
  const position = await locator.evaluate(element => {
    const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { rect: box.toJSON(), visible: box.top >= 0 && box.bottom <= innerHeight && Boolean(hit && element.contains(hit)) };
  });
  assert(position.visible && position.rect.height >= minHeight, `Visible reachable control (${minHeight}px): ${JSON.stringify(position)}`);
  return position.rect;
}

async function inspectSkill(page) {
  const selector = page.viewportSize().width <= 920 ? '[data-mobile-tab="skills"]' : '[data-store-tab="skills"]';
  await activate(page, page.locator(selector));
  await page.waitForFunction(() => Boolean(document.querySelector('.skill-map-canvas').style.transform));
  await page.locator('[data-purchase="force"]').focus(); await activate(page, page.locator('[data-skill-locate]'));
  await page.waitForTimeout(180);
}

function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
    value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const modulePath = path.join(output, 'fixtures.cjs');
  await build({ stdin: { contents: `export { createInitialState } from './src/game/state'; export { LAYERS, TREASURES } from './src/game/content'; export { emptyTerrain } from './src/game/terrain';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: modulePath });
  game = require(modulePath);
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--no-proxy-server'] });
  try {
    for (const [width, height] of [[1280, 844], [390, 700], [320, 568]]) await check(`onboarding ${width} one line and effective hit`, async () => {
      const page = await open(fresh(), width, height), label = page.locator('.scene-label');
      assert(await label.isVisible(), 'A new player sees field guidance');
      const text = await label.evaluate(element => {
        const ranges = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim()).flatMap(node => {
          const range = document.createRange(); range.selectNodeContents(node); return [...range.getClientRects()].map(box => ({ top: box.top, bottom: box.bottom, right: box.right }));
        });
        return { lines: new Set(ranges.map(box => Math.round(box.top))).size, ranges, box: element.getBoundingClientRect().toJSON() };
      });
      assert.equal(text.lines, 1, 'Instruction text occupies one line'); assert(text.ranges.every(box => box.right <= text.box.right + 1));
      await page.screenshot({ path: path.join(output, `onboarding-${width}-before.png`) });
      const blank = await page.locator('.drill-canvas').evaluate(element => {
        const box = element.getBoundingClientRect();
        for (const [x, y] of [[.85, .4], [.8, .7], [.15, .75]]) {
          const point = { x: box.x + box.width * x, y: box.y + box.height * y };
          if (document.elementFromPoint(point.x, point.y) === element) return point;
        }
        return null;
      });
      assert(blank, 'A genuinely empty canvas point is available, outside the tool and overlay buttons');
      const before = await saved(page); await page.mouse.click(blank.x, blank.y);
      assert(await label.isVisible(), 'An empty field click does not dismiss guidance'); assert.equal((await saved(page)).dirt, before.dirt);
      const tool = page.locator('.tool-access-list button').first(); await tool.focus(); await tool.press('Enter');
      await page.waitForFunction(() => document.querySelector('.scene-label').hidden);
      const after = await saved(page); assert(after.dirt > before.dirt, 'A real tool activation earns dirt');
      assert(await page.locator('.drill-instruction').isVisible(), 'The accessible continuous-dig control remains available');
      return { text, beforeDirt: before.dirt, afterDirt: after.dirt };
    });

    for (const [width, height] of [[1280, 844], [390, 700], [320, 568], [568, 320]]) await check(`skill reading and deliberate purchase ${width}x${height}`, async () => {
      const seed = fresh(); seed.dirt = 10000;
      const page = await open(seed, width, height); await inspectSkill(page);
      const map = page.locator('.skill-map-viewport'), inspector = page.locator('.skill-inspector'), price = page.locator('[data-purchase="force"] em');
      if (height <= 320) await price.scrollIntoViewIfNeeded();
      const mapRect = await rect(map), priceRect = await rect(price); assert(inside(priceRect, mapRect), `The selected node price is not clipped: ${JSON.stringify({ mapRect, priceRect })}`);
      const priceVisible = await price.evaluate(element => {
        const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return box.top >= 0 && box.bottom <= innerHeight && Boolean(hit?.closest('.skill-map-viewport'));
      });
      assert(priceVisible, 'The selected price is visible in the screen, including outer short-landscape scrolling');
      const line = page.locator('[data-skill-change-lines] p').first();
      if (height <= 320) await line.scrollIntoViewIfNeeded();
      const lineRect = await rect(line), inspectorRect = await rect(inspector);
      assert(inside(lineRect, inspectorRect), `At least one complete upgrade result is readable: ${JSON.stringify({ lineRect, inspectorRect })}`);
      await page.screenshot({ path: path.join(output, `skill-${width}x${height}-reading.png`) });
      const before = await saved(page);
      if (width <= 920) {
        await activate(page, page.locator('[data-skill-locate]')); await page.locator('[data-purchase="force"]').tap();
        assert.equal((await saved(page)).skills.force, before.skills.force, 'Touch inspection never spends dirt');
      }
      const conditions = page.locator('.skill-conditions'); await conditions.locator('summary').scrollIntoViewIfNeeded(); await activate(page, conditions.locator('summary'));
      assert(await conditions.evaluate(element => element.open), 'Expanded upgrade conditions can be read');
      const note = conditions.locator('[data-skill-effect-note]'); await note.scrollIntoViewIfNeeded();
      const noteRect = await rect(note), readingRect = await rect(inspector);
      if (noteRect.height <= readingRect.height) assert(inside(noteRect, readingRect), 'Upgrade conditions fit inside their reading pane');
      else {
        // A long paragraph need not fit all at once; read its start and finish by native wheel input.
        await inspector.scrollIntoViewIfNeeded(); const pane = await rect(inspector);
        await page.mouse.move(pane.x + pane.width / 2, Math.max(1, Math.min(height - 1, pane.y + pane.height / 2)));
        await page.mouse.wheel(0, -1000); await page.waitForTimeout(150);
        const first = await note.evaluate(element => {
          const node = element.firstChild, range = document.createRange(); range.setStart(node, 0); range.setEnd(node, 1);
          return range.getBoundingClientRect().toJSON();
        });
        if (!inside(first, await rect(inspector))) {
          await page.mouse.wheel(0, Math.max(1, first.top - (await rect(inspector)).top)); await page.waitForTimeout(150);
        }
        const firstVisible = await note.evaluate(element => {
          const range = document.createRange(); range.setStart(element.firstChild, 0); range.setEnd(element.firstChild, 1);
          const box = range.getBoundingClientRect(), pane = element.closest('.skill-inspector').getBoundingClientRect();
          return box.top >= pane.top && box.bottom <= pane.bottom;
        });
        assert(firstVisible, 'The beginning of long conditions can be read');
        await page.mouse.wheel(0, 1000); await page.waitForTimeout(150);
        const lastVisible = await note.evaluate(element => {
          const node = element.lastChild, range = document.createRange(); range.setStart(node, node.textContent.length - 1); range.setEnd(node, node.textContent.length);
          const box = range.getBoundingClientRect(), pane = element.closest('.skill-inspector').getBoundingClientRect();
          return box.top >= pane.top && box.bottom <= pane.bottom;
        });
        assert(lastVisible, 'The end of long conditions can be reached by scrolling');
      }
      assert.equal((await saved(page)).skills.force, before.skills.force, 'Reading and scrolling never purchase a skill');
      const upgrade = page.locator('[data-skill-upgrade]'); await upgrade.scrollIntoViewIfNeeded(); const upgradeRect = await reachable(upgrade, width <= 920 ? 44 : 0);
      await activate(page, upgrade); const after = await saved(page);
      assert.equal(after.skills.force, before.skills.force + 1); assert.equal(before.dirt - after.dirt, 80, 'One deliberate action spends exactly one upgrade price');
      let returnRect;
      if (height <= 320) {
        await page.keyboard.press('Escape'); assert.equal(await page.locator('.store-panel').evaluate(element => element.classList.contains('skill-mode')), false);
        await page.locator('[data-mobile-tab="skills"]').tap();
        const back = page.locator('[data-skill-close]'); await back.scrollIntoViewIfNeeded(); returnRect = await reachable(back, 44);
        await back.tap(); assert.equal(await page.locator('.store-panel').evaluate(element => element.classList.contains('skill-mode')), false);
        const returned = await saved(page); assert.equal(returned.skills.force, after.skills.force); assert.equal(returned.dirt, after.dirt, 'Exiting and reopening a scrolled map never spends dirt');
      }
      return { mapRect, priceRect, lineRect, inspectorRect, upgradeRect, returnRect, beforeLevel: before.skills.force, afterLevel: after.skills.force };
    });

    for (const [width, height] of [[1280, 844], [390, 700], [320, 568]]) await check(`collection progress and zero to three slots ${width}`, async () => {
      const seed = fresh(); seed.tools.striker = 1; seed.runStats.purchases = 1; seed.discoveries = game.TREASURES.slice(0, 4).map(item => item.id);
      const page = await open(seed, width, height); assert(await page.locator('.scene-label').isHidden(), 'Established save has no newcomer field label');
      await activate(page, page.locator('[data-store-tab="archive"]'));
      const slots = page.locator('.collection-slots'), empty = slots.locator('.collection-slot.empty'), progress = page.locator('details.collection-progress');
      assert.equal(await empty.count(), 3); const emptyBoxes = await empty.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()));
      assert(emptyBoxes.every(box => Math.abs(box.top - emptyBoxes[0].top) <= 1), 'Empty slots share one compact row');
      assert((await rect(slots)).height <= 52, 'Three empty slots no longer occupy a repeated vertical list');
      assert.equal(await progress.evaluate(element => element.open), false, 'Layer progress starts collapsed');
      await page.screenshot({ path: path.join(output, `collection-${width}-empty.png`) });
      await progress.locator('summary').scrollIntoViewIfNeeded(); const summaryRect = await reachable(progress.locator('summary'), 44);
      await activate(page, progress.locator('summary')); assert(await progress.evaluate(element => element.open));
      const rows = progress.locator('li'); assert.equal(await rows.count(), 7, 'Each of the seven layers has one progress row');
      const progressText = await progress.innerText(); assert(progressText.includes('4/6') || progressText.includes('4 / 6'), progressText);
      await page.screenshot({ path: path.join(output, `collection-${width}-progress.png`) });
      await activate(page, progress.locator('summary')); assert.equal(await progress.evaluate(element => element.open), false);
      const observations = [];
      for (const [index, id] of seed.discoveries.slice(0, 3).entries()) {
        const candidate = page.locator(`[data-collection-treasure="${id}"]`); await candidate.scrollIntoViewIfNeeded(); await reachable(candidate, 44); await activate(page, candidate);
        const state = await saved(page); assert.deepEqual(state.equipped, seed.discoveries.slice(0, index + 1));
        assert.equal(await empty.count(), 2 - index); assert.equal(await slots.locator('.collection-slot:not(.empty)').count(), index + 1);
        const readable = await slots.locator('.collection-slot:not(.empty) b').evaluateAll(elements => elements.every(element => element.scrollWidth <= element.clientWidth + 1 && parseFloat(getComputedStyle(element).fontSize) >= 12));
        assert(readable, 'Equipped names stay legible without horizontal text clipping');
        observations.push({ equipped: [...state.equipped], empty: 2 - index });
      }
      return { emptyBoxes, summaryRect, progressText, observations };
    });

    await check('completed restart contrast and deliberate new run 320', async () => {
      const seed = fresh(); seed.layerIndex = 7; seed.runStats.layersCleared = 7; seed.research.drive = 2; seed.discoveries = ['amber']; game.emptyTerrain(seed);
      const page = await open(seed, 320, 568); await activate(page, page.locator('[data-store-tab="archive"]'));
      const restart = page.locator('.prestige-button'); await restart.scrollIntoViewIfNeeded(); const buttonRect = await reachable(restart, 44);
      const colors = await restart.evaluate(element => ({ foreground: getComputedStyle(element.querySelector('small')).color, background: getComputedStyle(element).backgroundColor }));
      const ratio = contrast(colors.foreground, colors.background); assert(ratio >= 4.5, `Restart consequence text contrast ${ratio.toFixed(2)} must be at least 4.5`);
      const before = await saved(page); await restart.tap(); const after = await saved(page);
      assert.equal(after.layerIndex, 0, 'One deliberate restart enters the next run');
      assert.equal(after.coresReached, before.coresReached + 1); assert.deepEqual(after.research, before.research); assert.deepEqual(after.discoveries, before.discoveries);
      return { buttonRect, colors, contrast: ratio, nextRun: after.coresReached, preservedResearch: after.research, preservedDiscoveries: after.discoveries };
    });
  } finally { snapshot(); await browser.close(); }
  const failed = results.filter(result => result.status === 'FAIL').length;
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed, failed, pageErrors: pageErrors.length, output }));
  if (failed || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
