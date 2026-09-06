const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const fixtureDirectory = process.env.QA_OUTPUT || '/Users/guchuan/Documents/Codex/2026-09-06/build-earthcore-clicker-directly/work/growth-qa';
const output = process.env.QA_SPEED_OUTPUT || path.join(fixtureDirectory, 'speed');
const baseUrl = process.env.QA_URL || 'http://127.0.0.1:4175/earthcore/';
const fixtures = JSON.parse(fs.readFileSync(path.join(fixtureDirectory, 'fixtures.json'), 'utf8'));
const autoSeconds = Number(process.env.QA_AUTO_SECONDS || 20), holdSeconds = Number(process.env.QA_HOLD_SECONDS || 3);
const selected = (kind, speed) => !process.env.QA_FILTER || new RegExp(process.env.QA_FILTER).test(`${kind} x${speed}`);
const viewport = { width: 1280, height: 844 };
fs.mkdirSync(output, { recursive: true });
const report = { startedAt: new Date().toISOString(), baseUrl, fixtureDirectory, methodology: 'Isolated real Chromium contexts, native requestAnimationFrame and Web Audio with observation-only wrappers; no extra damage multiplier or fake game clock. High-health layer/cells, one crawler and three spoons, no temporary boosts. Videos are native Playwright screen recordings without audio; audio evidence verifies native source scheduling, not listening quality.', cases: [], comparisons: [] };

function seedFor(manual) {
  const seed = structuredClone(fixtures.live);
  seed.dirt = 0; seed.layerIndex = 4; seed.blockIndex = 10; seed.blockHealth = 1e12; seed.awaitingDescent = false; seed.combo = 0;
  for (const key of Object.keys(seed.skills)) seed.skills[key] = 0;
  for (const key of Object.keys(seed.workers)) seed.workers[key] = 0;
  for (const key of Object.keys(seed.tools)) seed.tools[key] = 0;
  for (const key of Object.keys(seed.research)) seed.research[key] = 0;
  for (const key of Object.keys(seed.inventory)) seed.inventory[key] = 0;
  if (!manual) { seed.workers.crawler = 1; seed.tools.striker = 2; }
  seed.discoveries = []; seed.equipped = []; seed.relicFragments = []; seed.sealedCaches = 0;
  seed.boosts = { damage: 0, yield: 0, find: 0 }; seed.activeEvent = null; seed.eventSeconds = 0;
  seed.runModifier = 'standard'; seed.badges = ['firstDig', 'toolRack', 'crewFormed', 'deepDiver'];
  seed.terrain = seed.terrain.map(() => ({ stage: 2, health: 1e12 }));
  return seed;
}

function observe({ seed, speed }) {
  seed.lastSavedAt = Date.now();
  localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
  localStorage.setItem('earthcore-clicker-music-v1', 'false');
  localStorage.setItem('earthcore-clicker-sound-v1', 'true');
  localStorage.setItem('earthcore-clicker-reduced-motion-v1', 'false');
  localStorage.setItem('earthcore-clicker-game-speed-v1', String(speed));
  const log = window.__speedEvidence = { starts: [], contexts: [], gestures: [], frames: [] };
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, event => log.gestures.push({ type, at: performance.now(), trusted: event.isTrusted, target: event.target.tagName, code: event.code }), true);
  let lastFrame;
  requestAnimationFrame(function sample(now) { if (lastFrame !== undefined) log.frames.push(now - lastFrame); lastFrame = now; requestAnimationFrame(sample); });
  const Native = window.AudioContext;
  window.AudioContext = new Proxy(Native, { construct(Target, args) {
    const context = Reflect.construct(Target, args), scheduled = new WeakMap();
    log.contexts.push({ native: context instanceof Native, sampleRate: context.sampleRate });
    const createGain = context.createGain.bind(context), createSource = context.createBufferSource.bind(context);
    context.createGain = (...args) => {
      const gain = createGain(...args), setValue = gain.gain.setValueAtTime.bind(gain.gain);
      gain.gain.setValueAtTime = (value, at) => { scheduled.set(gain, { value, at }); return setValue(value, at); };
      return gain;
    };
    context.createBufferSource = (...args) => {
      const source = createSource(...args), connect = source.connect.bind(source), start = source.start.bind(source); let gain;
      source.connect = (destination, ...args) => { if (destination instanceof GainNode) gain = destination; return connect(destination, ...args); };
      source.start = (...args) => {
        log.starts.push({ at: performance.now(), gain: scheduled.get(gain)?.value, delay: args[0] - context.currentTime, audioTime: context.currentTime, native: source instanceof AudioBufferSourceNode, state: context.state, hidden: document.hidden });
        return start(...args);
      };
      return source;
    };
    return context;
  } });
}

async function snapshot(page) {
  return page.evaluate(() => {
    document.querySelector('[data-save-export]').click();
    const state = JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));
    return { at: performance.now(), dirt: state.dirt, blockHealth: state.blockHealth, layerIndex: state.layerIndex, blockIndex: state.blockIndex, blocksBroken: state.runStats.blocksBroken,
      terrainHealth: state.terrain.reduce((total, tile) => total + tile.health, 0), terrainStages: [...new Set(state.terrain.map(tile => tile.stage))],
      version: state.version, runRules: state.runRules, boosts: state.boosts, activeEvent: state.activeEvent, combo: state.combo, workers: state.workers, tools: state.tools,
      skills: state.skills, research: state.research, relicFragments: state.relicFragments, discoveries: state.discoveries, equipped: state.equipped, runModifier: state.runModifier,
      speed: document.querySelector('[data-game-speed][aria-pressed="true"]')?.textContent, hud: document.querySelector('.dig-income')?.textContent,
      audio: structuredClone(window.__speedEvidence.starts), contexts: structuredClone(window.__speedEvidence.contexts), gestures: structuredClone(window.__speedEvidence.gestures) };
  });
}

function gainEvents(snapshot, gain, since = -Infinity) { return snapshot.audio.filter(event => Math.abs(event.gain - gain) < 1e-6 && event.at >= since); }
function rateBetween(first, last) { return (last.dirt - first.dirt) / ((last.at - first.at) / 1000); }
function hudRate(text) {
  const match = /近5秒入账\s+([\d,.]+)(K|M|B|T|Qa|Qi)?\s+土\/秒/.exec(text || '');
  assert(match, `Actual-income HUD is missing: ${text}`);
  return Number(match[1].replaceAll(',', '')) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12, Qa: 1e15, Qi: 1e18 }[match[2]] || 1);
}
function checkFixedState(first, last) {
  assert.equal(last.layerIndex, first.layerIndex); assert.equal(last.blockIndex, first.blockIndex); assert.equal(last.blocksBroken, first.blocksBroken);
  assert.deepEqual(last.boosts, { damage: 0, yield: 0, find: 0 }); assert.equal(last.activeEvent, null);
  assert.deepEqual(last.workers, first.workers); assert.deepEqual(last.tools, first.tools); assert.deepEqual(last.terrainStages, [2]);
  for (const key of ['skills', 'research']) assert(Object.values(last[key]).every(value => value === 0), `No hidden ${key} bonuses`);
  for (const key of ['relicFragments', 'discoveries', 'equipped']) assert.deepEqual(last[key], [], `No hidden ${key} bonuses`);
  assert.equal(last.runModifier, 'standard');
}

async function open(browser, speed, manual, result) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference', ...(!manual && process.env.QA_VIDEO !== '0' ? { recordVideo: { dir: path.join(output, 'raw-video'), size: viewport } } : {}) });
  await context.addInitScript(observe, { seed: seedFor(manual), speed });
  const page = await context.newPage(); page.on('pageerror', error => result.pageErrors.push(error.message));
  await page.goto(baseUrl, { waitUntil: 'networkidle' }); await page.locator('.drill-canvas').waitFor();
  result.script = await page.locator('script[type="module"]').getAttribute('src');
  if (process.env.QA_EXPECTED_SCRIPT) assert.equal(result.script, process.env.QA_EXPECTED_SCRIPT, 'Expected production asset is loaded');
  assert.equal(await page.locator(`button[data-game-speed="${speed}"]`).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#reduced-motion').isChecked(), false);
  await page.locator('.brand h1').click(); await page.waitForTimeout(900);
  return { context, page };
}

async function autoCase(browser, speed) {
  const result = { kind: 'automatic', speed, pass: false, pageErrors: [] }; report.cases.push(result);
  let context, page, video;
  try {
    ({ context, page } = await open(browser, speed, false, result)); video = page.video();
    await page.waitForTimeout(4200); // Fill the real five-second meter before measuring.
    const first = await snapshot(page), samples = [first];
    result.first = first; result.samples = samples;
    await page.screenshot({ path: path.join(output, `auto-x${speed}-00s.png`) });
    for (let second = 1; second <= autoSeconds; second += 1) {
      const remaining = first.at + second * 1000 - await page.evaluate(() => performance.now());
      if (remaining > 0) await page.waitForTimeout(remaining);
      samples.push(await snapshot(page));
      if ([6, 12, autoSeconds].includes(second)) await page.screenshot({ path: path.join(output, `auto-x${speed}-${String(second).padStart(2, '0')}s.png`) });
    }
    const last = samples.at(-1), elapsed = (last.at - first.at) / 1000, contacts = gainEvents(last, .09, first.at);
    checkFixedState(first, last);
    assert(last.dirt > first.dirt, 'Automatic digging earns real dirt'); assert(last.blockHealth < first.blockHealth, 'Automatic digging causes effective damage');
    assert(contacts.length > 0 && contacts.every(event => event.native && event.state === 'running' && !event.hidden));
    const windowStart = samples[Math.max(0, samples.length - 6)], measuredHudRate = rateBetween(windowStart, last), shownHudRate = hudRate(last.hud);
    assert(Math.abs(shownHudRate - measuredHudRate) <= Math.max(.25, measuredHudRate * .2), `Five-second HUD ${shownHudRate} disagrees with observed ${measuredHudRate}`);
    result.measurement = { wallSeconds: elapsed, damage: first.blockHealth - last.blockHealth, dirt: last.dirt - first.dirt, dirtPerSecond: rateBetween(first, last), soundContacts: contacts.length, firstAudioAt: contacts[0]?.at, hud: last.hud, measuredLastFiveSeconds: measuredHudRate, hudRelativeError: Math.abs(shownHudRate - measuredHudRate) / measuredHudRate };
    const mutedStart = await snapshot(page); await page.locator('#sound-enabled').uncheck(); const mutedAudioCount = (await snapshot(page)).audio.length;
    await page.waitForTimeout(5000); const mutedEnd = await snapshot(page);
    assert.equal(mutedEnd.audio.length, mutedAudioCount, 'Mute starts no new impact sources'); assert(mutedEnd.dirt > mutedStart.dirt, 'Mute preserves productive digging');
    result.muted = { wallSeconds: (mutedEnd.at - mutedStart.at) / 1000, dirt: mutedEnd.dirt - mutedStart.dirt, dirtPerSecond: rateBetween(mutedStart, mutedEnd), newSounds: mutedEnd.audio.length - mutedAudioCount, hud: mutedEnd.hud };
    assert(Math.abs(result.muted.dirtPerSecond / result.measurement.dirtPerSecond - 1) < .35, 'Muted income remains comparable over whole worker routes');
    assert(Math.abs(hudRate(mutedEnd.hud) - result.muted.dirtPerSecond) <= Math.max(.25, result.muted.dirtPerSecond * .2), 'Muted five-second HUD still matches real income');
    const frames = await page.evaluate(() => window.__speedEvidence.frames.slice(5));
    result.frame = { count: frames.length, meanMs: frames.reduce((sum, value) => sum + value, 0) / frames.length, over50ms: frames.filter(value => value > 50).length };
    assert.deepEqual(result.pageErrors, []); result.pass = true;
  } catch (error) { result.error = error.stack; }
  finally {
    if (page) result.final = await snapshot(page).catch(error => ({ error: error.message }));
    if (context) await context.close();
    if (video) { result.video = path.join(output, `auto-x${speed}.webm`); await video.saveAs(result.video); }
    fs.writeFileSync(path.join(output, `automatic-x${speed}.json`), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ kind: result.kind, speed, pass: result.pass, measurement: result.measurement, muted: result.muted, error: result.error }));
  }
}

async function manualCase(browser, speed) {
  const result = { kind: 'manual', speed, pass: false, pageErrors: [] }; report.cases.push(result); let context, page;
  try {
    ({ context, page } = await open(browser, speed, true, result));
    const before = await snapshot(page), box = await page.locator('.drill-canvas').boundingBox();
    await page.mouse.move(box.x + box.width * .38, box.y + box.height * .58);
    await page.mouse.down(); await page.waitForTimeout(holdSeconds * 1000); await page.mouse.up(); await page.waitForTimeout(150);
    const held = await snapshot(page), gestures = held.gestures.filter(event => event.at >= before.at && event.target === 'CANVAS'), down = gestures.find(event => event.type === 'pointerdown'), up = gestures.find(event => event.type === 'pointerup');
    assert(down?.trusted && up?.trusted, 'Hold uses trusted native canvas pointerdown/up');
    const contacts = gainEvents(held, .2, down.at), duration = (up.at - down.at) / 1000, expected = 1 + Math.floor(duration * speed / .24);
    assert(Math.abs(contacts.length - expected) <= 2, `Expected approximately ${expected} held hits; got ${contacts.length}`);
    assert(contacts.every(event => event.native && event.state === 'running' && !event.hidden), 'Manual sources are native, running and visible');
    assert(contacts.every(event => Math.abs(event.delay - .07 / speed) < .012), 'Native manual sound delay matches accelerated impact');
    assert(held.dirt > before.dirt); assert(held.blockHealth < before.blockHealth, 'Held input actually damages terrain'); checkFixedState(before, held);
    await page.waitForTimeout(450); const stopped = await snapshot(page); assert.equal(gainEvents(stopped, .2).length, gainEvents(held, .2).length, 'Release stops held input');
    assert.equal(stopped.dirt, held.dirt, 'Release stops manual income with no workers'); assert.equal(stopped.blockHealth, held.blockHealth, 'Release stops manual damage with no workers');
    const shortcut = page.locator('.tool-access-list button').first(); await shortcut.focus(); await shortcut.press('Enter'); await page.waitForTimeout(180);
    const once = await snapshot(page); assert.equal(gainEvents(once, .2).length - gainEvents(stopped, .2).length, 1, 'One trusted shortcut activation creates one manual hit');
    assert(once.dirt > stopped.dirt && once.blockHealth < stopped.blockHealth, 'Shortcut activation causes one effective dig');
    result.measurement = { wallSeconds: duration, nativeManualHits: contacts.length, expected, repeatRate: (contacts.length - 1) / duration, dirt: held.dirt - before.dirt, damage: before.blockHealth - held.blockHealth, delays: contacts.map(event => event.delay), shortcutHits: 1, stoppedWithoutExtraHits: true };
    result.settlement = { held: { dirt: held.dirt, health: held.blockHealth }, stopped: { dirt: stopped.dirt, health: stopped.blockHealth }, shortcut: { dirt: once.dirt, health: once.blockHealth } };
    await page.screenshot({ path: path.join(output, `manual-x${speed}.png`) });
    result.final = once; assert.deepEqual(result.pageErrors, []); result.pass = true;
  } catch (error) { result.error = error.stack; }
  finally {
    if (page && !result.final) result.final = await snapshot(page).catch(error => ({ error: error.message }));
    if (context) await context.close();
    fs.writeFileSync(path.join(output, `manual-x${speed}.json`), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ kind: result.kind, speed, pass: result.pass, measurement: result.measurement, error: result.error }));
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] }); report.browserVersion = browser.version();
  try {
    // One live page at a time avoids background-tab throttling or shared CPU contention changing the comparison.
    for (const speed of [1, 4]) if (selected('automatic', speed)) await autoCase(browser, speed);
    for (const speed of [1, 4]) if (selected('manual', speed)) await manualCase(browser, speed);
    for (const kind of ['automatic', 'manual']) {
      const one = report.cases.find(entry => entry.kind === kind && entry.speed === 1), four = report.cases.find(entry => entry.kind === kind && entry.speed === 4);
      if (!one || !four || !one.pass || !four.pass) continue;
      if (kind === 'automatic') for (const key of ['version', 'runRules', 'workers', 'tools', 'skills', 'research', 'relicFragments', 'discoveries', 'equipped', 'runModifier', 'boosts', 'activeEvent']) assert.deepEqual(one.first[key], four.first[key], `Same normalized ${key} at both speeds`);
      const a = one.measurement, b = four.measurement;
      const comparison = kind === 'automatic' ? { kind, damageRateRatio: (b.damage / b.wallSeconds) / (a.damage / a.wallSeconds), incomeRateRatio: b.dirtPerSecond / a.dirtPerSecond, scheduledContactRateRatio: (b.soundContacts / b.wallSeconds) / (a.soundContacts / a.wallSeconds) } : { kind, heldRepeatRateRatio: b.repeatRate / a.repeatRate, shortcutHits: [a.shortcutHits, b.shortcutHits] };
      comparison.pass = kind === 'automatic' ? Math.abs(comparison.damageRateRatio - 4) < .6 && Math.abs(comparison.incomeRateRatio - 4) < .6 && Math.abs(comparison.scheduledContactRateRatio - 4) < 1.2 : Math.abs(comparison.heldRepeatRateRatio - 4) < .3;
      report.comparisons.push(comparison);
    }
  } finally {
    await browser.close(); report.finishedAt = new Date().toISOString();
    report.fullSuite = report.cases.length === 4;
    report.sameBuild = new Set(report.cases.map(entry => entry.script)).size === 1;
    const expectedComparisons = ['automatic', 'manual'].filter(kind => selected(kind, 1) && selected(kind, 4)).length;
    report.pass = report.cases.length > 0 && report.sameBuild && report.cases.every(entry => entry.pass) && report.comparisons.length === expectedComparisons && report.comparisons.every(entry => entry.pass);
    fs.writeFileSync(path.join(output, process.env.QA_REPORT_NAME || 'results.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ pass: report.pass, comparisons: report.comparisons, output })); process.exitCode = report.pass ? 0 : 1;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
