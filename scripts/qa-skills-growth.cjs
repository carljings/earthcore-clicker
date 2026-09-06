const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-growth-qa';
const base = process.env.QA_URL || 'http://127.0.0.1:4175/earthcore/';
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`));
const { skills, tools, workers } = fixtures.catalog;
fs.mkdirSync(output, { recursive: true });
const results = [], pageErrors = [], consoleErrors = [];
let browser;
const saved = page => page.evaluate(() => { document.querySelector('[data-save-export]').click(); return JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')); });
const tab = (page, name) => page.locator(`[data-store-tab="${name}"]`).click();

function fresh() {
  const state = structuredClone(fixtures.live);
  for (const group of ['skills', 'tools', 'workers']) for (const id in state[group]) state[group][id] = 0;
  state.dirt = 1e13; state.coresReached = 1; state.combo = 0;
  state.boosts = { damage: 0, yield: 0, find: 0 }; state.activeEvent = null; state.eventSeconds = 0;
  return state;
}
function requireSkill(state, id) {
  const item = skills.find(entry => entry.id === id);
  for (const need of !item.requires ? [] : Array.isArray(item.requires) ? item.requires : [item.requires]) {
    requireSkill(state, need.id); state.skills[need.id] = Math.max(state.skills[need.id], need.level);
  }
}
function skillSeed(id, level = 0) {
  const state = fresh(); requireSkill(state, id); state.skills[id] = level; return state;
}
async function openDiscoveries(page) { for (const selector of ['.cache-console', '.event-line']) { const panel = page.locator(selector); if (await panel.isVisible() && !await panel.evaluate(element => element.open)) await panel.locator('summary').click(); } }
async function open(seed, width = 1280) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 920 });
  await context.addInitScript(state => {
    localStorage.setItem('earthcore-clicker-music-v1', 'false');
    localStorage.setItem('earthcore-clicker-sound-v1', 'false');
    if (!localStorage.getItem('earthcore-clicker-save-v2')) { state.lastSavedAt = Date.now(); localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(state)); }
  }, seed);
  const page = await context.newPage(); page.setDefaultTimeout(7000);
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.goto(base, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  return { page, context };
}
async function select(page, id) {
  const node = page.locator(`[data-purchase="${id}"]`);
  assert(!await node.evaluate(element => element.hidden), `${id}: prerequisite-valid node hidden`);
  // Keep mouse hover from selecting a different node while keyboard focus scrolls the map.
  await page.mouse.move(0, 0);
  await node.focus();
  await page.waitForFunction(skillId => document.querySelector('[data-skill-inspector]').dataset.skillId === skillId, id);
  await page.locator('[data-skill-locate]').click();
  return page.locator('[data-skill-inspector]');
}
async function condition(page) {
  const details = page.locator('.skill-conditions');
  if (!await details.evaluate(element => element.open)) await details.locator('summary').click();
  return page.locator('[data-skill-effect-note]').textContent();
}
async function check(name, action) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) return;
  const start = Date.now();
  try { results.push({ name, status: 'PASS', evidence: await action(), seconds: +(Date.now() - start).toFixed(0) / 1000 }); }
  catch (error) {
    const page = browser.contexts().at(-1)?.pages().at(-1);
    const screenshot = `failed-${results.length}-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    if (page) await page.screenshot({ path: `${output}/${screenshot}`, fullPage: true }).catch(() => {});
    results.push({ name, status: 'FAIL', error: error.message, screenshot });
  }
  await Promise.all(browser.contexts().map(context => context.close()));
  fs.writeFileSync(`${output}/skills-growth-results.json`, JSON.stringify({ base, results, pageErrors, consoleErrors }, null, 2));
  console.log(JSON.stringify(results.at(-1)));
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  for (const item of skills) await check(`skill ${item.id}: preview, explicit last upgrade, cap`, async () => {
    const level = item.maxLevel - 1, seed = skillSeed(item.id, level), { page } = await open(seed);
    await tab(page, 'skills'); const inspector = await select(page, item.id);
    assert.equal((await saved(page)).skills[item.id], level, 'Focusing is inspection only');
    assert.equal(await inspector.locator('[data-skill-inspector-name]').textContent(), item.name);
    assert((await inspector.locator('[data-skill-inspector-cost]').textContent()).includes(`等级 ${level}/${item.maxLevel}`));
    const lines = await page.locator('[data-skill-change-lines]').innerText(); assert(lines.includes('→'), `${item.id}: no real before/after line`);
    const button = page.locator('[data-skill-upgrade]'); assert(await button.isEnabled());
    assert((await button.textContent()).includes(`升级至 L${item.maxLevel}`));
    const before = await saved(page); await button.click(); const after = await saved(page);
    assert.equal(after.skills[item.id], item.maxLevel); assert.equal(after.runStats.purchases, before.runStats.purchases + 1);
    const price = Math.ceil(item.baseCost * Math.pow(item.scale, level)); assert.equal(before.dirt - after.dirt, price);
    assert(await button.isDisabled()); assert.equal(await page.locator(`[data-purchase="${item.id}"]`).getAttribute('data-skill-state'), 'maxed');
    await page.locator(`[data-purchase="${item.id}"]`).focus(); await page.keyboard.press('Enter');
    assert.equal((await saved(page)).skills[item.id], item.maxLevel); assert.equal((await saved(page)).dirt, after.dirt);
    return { from: level, to: item.maxLevel, price, lines, capped: true };
  });

  const conditional = [
    { id: 'crew', contains: ['当前无挖土工'], state: () => skillSeed('crew') },
    { id: 'badgerBond', contains: ['尚未雇佣岩獾助手', '雇佣后生效'], state: () => skillSeed('badgerBond') },
    { id: 'combo', contains: ['当前 0 连击', '最多计算 25', '连击后生效'], state: () => skillSeed('combo') },
    { id: 'overdrive', contains: ['需达到', '18 连击'], state: () => skillSeed('overdrive') },
    { id: 'steadyHands', contains: ['仅命中矿脉精准点', '普通落点伤害不变'], state: () => skillSeed('steadyHands') },
    { id: 'critical', contains: ['暴击率已封顶 65%'], state: () => { const s = skillSeed('critical'); s.tools.breaker = 8; s.workers.engineer = 16; return s; } },
    { id: 'commandAmplifier', contains: ['宝物发现率已封顶 92%', '剩余时长不变'], state: () => { const s = skillSeed('commandAmplifier'); s.boosts.find = 70; return s; } },
    { id: 'commandAmplifier', name: 'commandAmplifier future cap', contains: ['下次寻宝强化已封顶 92%', '当前未开启强化'], state: () => skillSeed('commandAmplifier') },
    { id: 'timeDilation', contains: ['仅下次激活', '当前强化剩余时间不延长'], state: () => { const s = skillSeed('timeDilation'); s.boosts.damage = 70; return s; } },
    { id: 'echoCast', contains: ['仅下次激活', '不会重复施放'], state: () => skillSeed('echoCast') }
  ];
  for (const test of conditional) await check(`mobile condition ${test.name || test.id}`, async () => {
    const { page } = await open(test.state(), 390); await tab(page, 'skills'); await select(page, test.id);
    const note = await condition(page); for (const text of test.contains) assert(note.includes(text), `${test.id}: missing ${text}; actual ${note}`);
    const lines = await page.locator('[data-skill-change-lines]').innerText();
    const before = await saved(page); await page.locator('[data-skill-upgrade]').click(); const after = await saved(page);
    assert.equal(after.skills[test.id], before.skills[test.id] + 1);
    if (test.id === 'timeDilation') assert(after.boosts.damage <= before.boosts.damage && after.boosts.damage > before.boosts.damage - 3, 'An already active command was extended');
    return { lines, note, actualUpgrade: after.skills[test.id] };
  });

  for (const width of [320, 390, 768, 1280]) await check(`responsive skill inspector ${width}px`, async () => {
    const { page } = await open(skillSeed('timeDilation', 1), width);
    await tab(page, 'skills'); await select(page, 'timeDilation'); await condition(page); await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => {
      const rect = selector => { const b = document.querySelector(selector).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right, bottom: b.bottom }; };
      const inspector = rect('.skill-inspector'), map = rect('.skill-map-viewport'), upgrade = rect('[data-skill-upgrade]'), toolbar = rect('.skill-map-toolbar');
      const overlap = Math.max(0, Math.min(inspector.right, map.right) - Math.max(inspector.x, map.x)) * Math.max(0, Math.min(inspector.bottom, map.bottom) - Math.max(inspector.y, map.y));
      const fonts = [...document.querySelectorAll('[data-skill-inspector-name],[data-skill-inspector-cost],[data-skill-change-lines] p,[data-skill-effect-note],[data-skill-effect-status],[data-skill-upgrade]')].map(e => ({ text: e.textContent.slice(0, 40), size: parseFloat(getComputedStyle(e).fontSize) }));
      const zoom = new DOMMatrix(getComputedStyle(document.querySelector('.skill-map-canvas')).transform).a;
      return { inspector, map, upgrade, toolbar, selected: rect('[data-purchase="timeDilation"]'), overlap, fonts, overflow: document.documentElement.scrollWidth - innerWidth, zoom, selectedNodeFont: parseFloat(getComputedStyle(document.querySelector('[data-purchase="timeDilation"] em')).fontSize) * zoom };
    });
    assert.equal(metrics.overflow, 0); assert.equal(metrics.overlap, 0); assert(metrics.map.height >= 100);
    assert(metrics.inspector.x >= 0 && metrics.inspector.right <= width + 1 && metrics.inspector.bottom <= 844);
    assert(metrics.upgrade.y >= metrics.inspector.y && metrics.upgrade.bottom <= metrics.inspector.bottom + 1 && metrics.upgrade.height >= 44);
    assert(metrics.fonts.every(font => font.size >= 12)); assert(metrics.selectedNodeFont >= 11.9);
    assert(metrics.selected.x >= metrics.map.x - 1 && metrics.selected.right <= metrics.map.right + 1 && metrics.selected.y >= metrics.map.y - 1 && metrics.selected.bottom <= metrics.map.bottom + 1, 'Locate current must bring the selected skill into view');
    await page.screenshot({ path: `${output}/skills-growth-${width}.png` });
    await page.locator('[data-skill-upgrade]').click(); assert.equal((await saved(page)).skills.timeDilation, 2);
    return metrics;
  });

  for (const item of [...tools, ...workers]) await check(`stock ${item.id}: last unit and sold out`, async () => {
    const seed = fresh(), group = tools.some(tool => tool.id === item.id) ? 'tools' : 'workers'; seed[group][item.id] = item.maxLevel - 1;
    const { page } = await open(seed); await tab(page, group);
    const card = page.locator(`[data-purchase="${item.id}"]`); assert.equal(await card.getAttribute('data-stock-remaining'), '1'); assert(await card.isEnabled());
    await card.click(); const after = await saved(page); assert.equal(after[group][item.id], item.maxLevel);
    assert(await card.isDisabled()); assert.equal(await card.getAttribute('data-stock-remaining'), '0'); assert((await card.textContent()).includes('已停售'));
    await page.reload({ waitUntil: 'networkidle' }); await tab(page, group);
    assert.equal((await saved(page))[group][item.id], item.maxLevel); assert(await page.locator(`[data-purchase="${item.id}"]`).isDisabled());
    return { maximum: item.maxLevel, displayed: await page.locator(`[data-purchase="${item.id}"] .card-owned`).textContent(), reloadedSoldOut: true };
  });

  await check('legacy excess quantities persist and retain production', async () => {
    const baseline = fresh(), legacy = fresh();
    for (const [group, catalog] of [['tools', tools], ['workers', workers]]) for (const item of catalog) { baseline[group][item.id] = item.maxLevel; legacy[group][item.id] = item.maxLevel + 3; }
    const capped = await open(baseline), reference = { click: Number(await capped.page.locator('#click').textContent()), auto: Number(await capped.page.locator('#dps').textContent()) }; await capped.context.close();
    const { page } = await open(legacy); await saved(page); await page.reload({ waitUntil: 'networkidle' });
    const state = await saved(page), observed = { click: Number(await page.locator('#click').textContent()), auto: Number(await page.locator('#dps').textContent()) };
    for (const [group, catalog] of [['tools', tools], ['workers', workers]]) {
      await tab(page, group);
      for (const item of catalog) { assert.equal(state[group][item.id], item.maxLevel + 3); const card = page.locator(`[data-purchase="${item.id}"]`); assert(await card.isDisabled()); assert((await card.locator('.card-owned').textContent()).includes('超额保留')); }
    }
    assert(observed.click > reference.click); assert(observed.auto > reference.auto);
    return { reference, observed, preservedKinds: 15, allSoldOut: true };
  });

  await check('wealth cache displayed amount equals settled dirt', async () => {
    const seed = skillSeed('cacheYield', 3); seed.sealedCaches = 1; seed.dirt = 5000; seed.layerIndex = 4; seed.blockIndex = 0; seed.blockHealth = 1000000;
    const { page } = await open(seed, 390), button = page.locator('[data-cache="wealth"]');
    const title = await button.getAttribute('title'), advertised = Number(title.match(/立即获得 ([\d,]+) 泥土/)[1].replaceAll(',', ''));
    await openDiscoveries(page); const before = await saved(page); await button.click(); const after = await saved(page), settled = after.dirt - before.dirt;
    assert.equal(settled, advertised); assert.equal(after.sealedCaches, 0); assert(after.boosts.yield > 0);
    const message = await page.locator('.toast').textContent(); assert(message.includes(advertised.toLocaleString('zh-CN')));
    return { title, advertised, settled, message };
  });
  for (const width of [320, 1280]) await check(`amplified command and cache labels ${width}px`, async () => {
    const seed = skillSeed('commandAmplifier', 3); seed.workers.crawler = 1; seed.workers.hauler = 1; seed.workers.surveyor = 1; seed.layerIndex = 4; seed.blockHealth = 1e12; seed.terrain = seed.terrain.map(() => ({ stage: 3, health: 1e12 })); seed.sealedCaches = 1;
    const { page } = await open(seed, width), before = Number(await page.locator('#dps').textContent());
    await openDiscoveries(page);
    const rally = await page.locator('[data-field-command="rally"] .field-command-effect').textContent(), haul = await page.locator('[data-field-command="haulRush"] .field-command-effect').textContent(), cache = await page.locator('[data-cache="power"] i').textContent();
    assert(rally.includes('2.45')); assert(haul.includes('2.05')); assert(cache.includes('2.45'));
    await openDiscoveries(page); await page.locator('[data-cache="power"]').click(); await page.waitForTimeout(150);
    const after = Number(await page.locator('#dps').textContent()), toast = await page.locator('.toast').textContent(); assert(Math.abs(after / before - 2.45) < .005); assert(toast.includes('2.45'));
    await tab(page, 'workers'); const store = await page.locator('.command-rally small').textContent(); assert(store.includes('2.45') && store.includes('28'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    return { rally, haul, cache, before, after, actualMultiplier: after / before, toast, store };
  });
  await browser.close();
  const failures = results.filter(result => result.status === 'FAIL');
  console.log(JSON.stringify({ total: results.length, passed: results.length - failures.length, failed: failures.length, pageErrors, consoleErrors, output }));
  if (failures.length || pageErrors.length) process.exitCode = 1;
})().catch(async error => { console.error(error); await browser?.close(); process.exitCode = 1; });
