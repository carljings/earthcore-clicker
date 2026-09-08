const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-experience-qa';
fs.mkdirSync(output, { recursive: true });
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`));
const baseUrl = process.env.QA_URL || 'http://127.0.0.1:4173/earthcore/';
const report = { startedAt: new Date().toISOString(), baseUrl, methodology: 'Isolated Chromium contexts; real native Web Audio nodes with observational wrappers; trusted Playwright clicks; normal game speed; no fake AudioContext.', observerNotes: ['AudioParam.value immediately before the first render quantum can still be its default value. Verify the scheduled native setValueAtTime call instead; the initial observer incorrectly treated that default as the played gain.', 'These checks verify native audio scheduling and lifecycle, not subjective speaker loudness or listening quality.'], cases: [] };

function observeAudio(seed) {
  seed.lastSavedAt = Date.now();
  localStorage.setItem('earthcore-clicker-save-v2', JSON.stringify(seed));
  localStorage.setItem('earthcore-clicker-music-v1', 'false');
  localStorage.setItem('earthcore-clicker-sound-v1', 'true');
  localStorage.setItem('earthcore-clicker-game-speed-v1', '1');
  const log = window.__audioEvidence = { contexts: [], starts: [], stops: [], operations: [], gestures: [] };
  window.__nativeAudioContexts = [];
  document.addEventListener('pointerdown', e => log.gestures.push({ at: performance.now(), trusted: e.isTrusted, target: e.target.tagName }), true);
  const NativeAudioContext = window.AudioContext;
  window.AudioContext = new Proxy(NativeAudioContext, {
    construct(Target, args) {
      const context = Reflect.construct(Target, args);
      const id = log.contexts.length;
      log.contexts.push({ id, at: performance.now(), sampleRate: context.sampleRate, nativeInstance: context instanceof NativeAudioContext });
      window.__nativeAudioContexts.push(context);
      for (const method of ['resume', 'suspend']) {
        const original = context[method].bind(context);
        context[method] = (...args) => { log.operations.push({ id, method, at: performance.now(), state: context.state }); return original(...args); };
      }
      const scheduledGains = new WeakMap(), createGain = context.createGain.bind(context);
      context.createGain = (...args) => {
        const gain = createGain(...args), setValue = gain.gain.setValueAtTime.bind(gain.gain);
        gain.gain.setValueAtTime = (value, at) => { scheduledGains.set(gain, { value, at }); return setValue(value, at); };
        return gain;
      };
      const createSource = context.createBufferSource.bind(context);
      context.createBufferSource = (...args) => {
        const source = createSource(...args), connect = source.connect.bind(source), start = source.start.bind(source), stop = source.stop.bind(source);
        let gain;
        source.connect = (destination, ...args) => { if (destination instanceof GainNode) gain = destination; return connect(destination, ...args); };
        source.start = (...args) => {
          log.starts.push({ contextId: id, at: performance.now(), audioTime: context.currentTime, scheduledAt: args[0], gain: scheduledGains.get(gain)?.value, gainScheduledAt: scheduledGains.get(gain)?.at, gainBeforeRenderQuantum: gain?.gain.value, rate: source.playbackRate.value, duration: source.buffer?.duration, contextState: context.state, hidden: document.hidden, nativeSource: source instanceof AudioBufferSourceNode });
          return start(...args);
        };
        source.stop = (...args) => { log.stops.push({ contextId: id, at: performance.now(), audioTime: context.currentTime }); return stop(...args); };
        return source;
      };
      return context;
    }
  });
}

async function snapshot(page) {
  return page.evaluate(() => {
    document.querySelector('[data-save-export]')?.click();
    const state = JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));
    return { audio: structuredClone(window.__audioEvidence), contextStates: window.__nativeAudioContexts.map(c => c.state), dirt: state.dirt, terrain: state.terrain, workers: state.workers, layerIndex: state.layerIndex, awaitingDescent: state.awaitingDescent, soundEnabled: document.querySelector('#sound-enabled').checked };
  });
}

async function runCase(browser, width, scenario) {
  const seed = structuredClone(scenario === 'crew' ? fixtures.rich : fixtures.live);
  if (scenario === 'crew') {
    Object.assign(seed.workers, { crawler: 12, badger: 6, sporeling: 10, golem: 4 });
    Object.assign(seed.tools, { striker: 15, resonator: 10, scanner: 8 });
    seed.terrain = seed.terrain.map(() => ({ stage: 3, health: 100000000 }));
  }
  if (scenario === 'no-diggers') for (const kind of ['crawler', 'badger', 'sporeling', 'golem']) seed.workers[kind] = 0;
  if (scenario === 'empty') { seed.terrain = seed.terrain.map(() => ({ stage: 4, health: 0 })); Object.assign(seed, { layerIndex: 7, blockHealth: 0, awaitingDescent: false }); }
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  const result = { width, scenario, pass: false, pageErrors: [], steps: [] };
  report.cases.push(result);
  await context.addInitScript(observeAudio, seed);
  const page = await context.newPage();
  page.on('pageerror', error => result.pageErrors.push(error.message));
  try {
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    result.scriptUrl = await page.locator('script[type="module"]').getAttribute('src');
    await page.waitForTimeout(2500);
    const locked = await snapshot(page);
    assert.equal(locked.audio.contexts.length, 0, 'No AudioContext before any user gesture');
    assert.equal(locked.audio.starts.length, 0, 'No buffer source before any user gesture');
    result.steps.push({ name: 'uninteracted', contexts: 0, starts: 0, dirt: locked.dirt });
    await page.locator('.brand h1').click();
    await page.waitForTimeout(scenario === 'crew' ? 10000 : 7000);
    const playing = await snapshot(page);
    assert.equal(playing.audio.contexts.length, 1, 'One real native audio context after trusted click');
    assert(playing.audio.contexts.every(c => c.nativeInstance));
    assert(playing.audio.gestures.some(g => g.trusted), 'Unlock uses a trusted input event');
    assert(playing.contextStates.every(s => s === 'running'));
    if (scenario === 'no-diggers' || scenario === 'empty') {
      assert.equal(playing.audio.starts.length, 0, 'No automatic buffer sources without effective digging');
      assert.equal(playing.dirt, locked.dirt, 'No unearned digging income');
      if (scenario === 'empty') assert(playing.terrain.every(t => t.stage === 4));
      result.steps.push({ name: 'unproductive-silent', starts: 0, unchangedDirt: true, contextStates: playing.contextStates });
    } else {
      assert(playing.audio.starts.length >= (scenario === 'crew' ? 8 : 2), 'Effective work produces actual native AudioBufferSource starts');
      assert(playing.dirt > locked.dirt, 'Productive workers gain dirt');
      const gains = [...new Set(playing.audio.starts.map(s => s.gain))];
      assert(gains.every(g => Math.abs(g - .09) < .000001), 'Automatic gain is 0.2 × 0.45');
      assert(playing.audio.starts.every(s => s.nativeSource && s.contextState === 'running' && !s.hidden));
      const gaps = playing.audio.starts.slice(1).map((s, i) => s.audioTime - playing.audio.starts[i].audioTime);
      // currentTime advances by render quanta; the gate and source scheduling read it separately.
      const renderQuantumSeconds = 128 / playing.audio.contexts[0].sampleRate;
      assert(gaps.every(g => g >= .15 - renderQuantumSeconds - .000001), 'Shared 150 ms sound limit, observed within one native render quantum');
      result.steps.push({ name: 'productive-audio', starts: playing.audio.starts.length, gains, minGapSeconds: Math.min(...gaps), nominalMinGapSeconds: .15, renderQuantumSeconds, dirtGain: playing.dirt - locked.dirt });
      if (scenario === 'single') {
        await page.locator('#sound-enabled').uncheck();
        const muted = await snapshot(page);
        await page.waitForTimeout(5000);
        const stillMuted = await snapshot(page);
        assert.equal(stillMuted.audio.starts.length, muted.audio.starts.length, 'Muted workers do not start new sources');
        assert(stillMuted.contextStates.every(s => s === 'suspended'));
        assert(stillMuted.dirt > muted.dirt, 'Muted audio does not stop real worker production');
        result.steps.push({ name: 'muted', noNewSources: true, contextStates: stillMuted.contextStates, dirtGain: stillMuted.dirt - muted.dirt });
        await page.locator('#sound-enabled').check();
        await page.waitForTimeout(6000);
        const resumed = await snapshot(page);
        assert(resumed.audio.starts.length > stillMuted.audio.starts.length, 'Enabling sound restores future worker impacts');
        assert(resumed.contextStates.every(s => s === 'running'));
        result.steps.push({ name: 'resumed', newSources: resumed.audio.starts.length - stillMuted.audio.starts.length, contextStates: resumed.contextStates });
      }
    }
    assert.deepEqual(result.pageErrors, []);
    result.pass = true;
  } catch (error) { result.error = error.stack; }
  finally {
    result.final = await snapshot(page).catch(error => ({ error: error.message }));
    fs.writeFileSync(`${output}/${width}-${scenario}.json`, JSON.stringify(result, null, 2));
    await context.close();
    console.log(JSON.stringify({ width, scenario, pass: result.pass, steps: result.steps, error: result.error }));
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.QA_EDGE || undefined, args: ['--no-proxy-server'] });
  report.browserVersion = browser.version();
  try {
    await Promise.all([1280, 390].map(async width => {
      for (const scenario of ['single', 'crew', 'no-diggers', 'empty']) await runCase(browser, width, scenario);
    }));
  } finally {
    await browser.close();
    report.finishedAt = new Date().toISOString();
    report.passed = report.cases.filter(c => c.pass).length;
    report.failed = report.cases.length - report.passed;
    fs.writeFileSync(`${output}/results.json`, JSON.stringify(report, null, 2));
  }
  process.exitCode = report.failed ? 1 : 0;
})();
