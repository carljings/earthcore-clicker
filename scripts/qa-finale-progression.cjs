const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), os = require('node:os'), crypto = require('node:crypto'), esbuild = require('esbuild');
const root = path.resolve(__dirname, '..'), output = process.env.QA_OUTPUT || '/tmp/earthcore-finale-progression';
const baselineRef = process.env.QA_BASELINE_REF || '70ef6b0a67a44967f4b0df95c085e5b5751c7177';
fs.mkdirSync(output, { recursive: true });
const baseline = fs.mkdtempSync(path.join(os.tmpdir(), 'earthcore-finale-baseline-'));
const archive = cp.execFileSync('git', ['archive', baselineRef, 'src/game'], { cwd: root, maxBuffer: 16 * 1024 * 1024 });
cp.execFileSync('tar', ['-x', '-C', baseline], { input: archive });
fs.mkdirSync(path.join(baseline, 'scripts')); fs.copyFileSync(path.join(__dirname, 'qa-finale-policy.ts'), path.join(baseline, 'scripts/qa-finale-policy.ts'));
function load(directory, name) {
  const bundle = path.join(output, `${name}.cjs`);
  esbuild.buildSync({ entryPoints: [path.join(directory, 'scripts/qa-finale-policy.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
  return require(bundle);
}
function fingerprint(directory) {
  const game = path.join(directory, 'src/game'), hash = crypto.createHash('sha256');
  for (const name of fs.readdirSync(game).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')).sort()) hash.update(name).update(fs.readFileSync(path.join(game, name)));
  return hash.digest('hex');
}
function summarize(runs) {
  return [...new Set(runs.map((run) => run.profile))].map((profile) => {
    const selected = runs.filter((run) => run.profile === profile), times = selected.filter((run) => run.completed || run.reachedCore).map((run) => run.minutes).sort((a, b) => a - b);
    return { profile, runs: selected.length, completed: selected.filter((run) => run.completed).length, reachedCore: selected.filter((run) => run.reachedCore).length, min: times[0], median: times[Math.floor(times.length / 2)], max: times.at(-1) };
  });
}
try {
  const currentSourceHash = fingerprint(root), baselineSourceHash = fingerprint(baseline);
  const current = load(root, 'current-policy'), prior = load(baseline, 'baseline-policy'), seeds = Number(process.env.QA_SEEDS || 10), saveForFinale = process.env.QA_SAVE_FOR_FINALE === '1';
  const selectedProfiles = current.profiles.filter((profile) => !process.env.QA_PROFILE || profile.name === process.env.QA_PROFILE);
  if (!Number.isInteger(seeds) || seeds < 1 || !selectedProfiles.length) throw new Error('Invalid QA_SEEDS or QA_PROFILE');
  const previousRuns = [], runs = [], resumed = [];
  for (const profile of selectedProfiles) for (let seed = 1; seed <= seeds; seed++) {
    let resumedMinutes;
    const old = prior.runFinaleModel({ profile, seed, stopAtCore: true }); previousRuns.push(old);
    const run = current.runFinaleModel({ profile, seed, saveForFinale }); runs.push(run);
    if (!run.completed || run.state.skills.coreMastery !== 1 || !run.ledger.some((entry) => entry.id === 'coreMastery' && entry.cost === 1e10 && entry.balanceBefore >= 1e10)) throw new Error(`No legal 10B completion: ${profile.name}/${seed}`);
    if (profile.name === 'active' && old.reachedCore && old.state.dirt < 5e7) {
      const resumedRun = current.runFinaleModel({ profile, seed, initialState: old.state, saveForFinale }); resumed.push(resumedRun);
      resumedMinutes = resumedRun.minutes;
      if (!resumedRun.completed || resumedRun.initialBalance !== old.state.dirt) throw new Error(`Old save cannot resume without funding: ${seed}`);
      for (const key of ['dirt', 'tools', 'workers', 'skills', 'inventory', 'discoveries', 'equipped', 'research', 'coreData', 'coresReached', 'badges', 'relicFragments', 'sealedCaches']) {
        if (JSON.stringify(resumedRun.startingState[key]) !== JSON.stringify(old.state[key])) throw new Error(`Migration changed ${key}: ${seed}`);
      }
    }
    console.log(JSON.stringify({ profile: profile.name, seed, baselineMinutes: old.minutes, finaleMinutes: run.minutes, resumedMinutes }));
  }
  if (fingerprint(root) !== currentSourceHash) throw new Error('Game sources changed during the model run; rerun against a stable revision');
  const result = { assumption: 'Deterministic x1 model using real game APIs, seeded random drops, fixed clicks, 65/85/100 percent automatic utilization, eight purchases per decision, and scheduled selling/caches. Not a browser or human time measurement. Baseline uses unmodified game sources from the recorded git ref; current uses the working directory sources. Every purchase debits actual spendable dirt; no income or skills are injected.', saveForFinale, baselineRef, baselineCommit: cp.execFileSync('git', ['rev-parse', baselineRef], { cwd: root, encoding: 'utf8' }).trim(), currentSourceHash, baselineSourceHash, summaries: { baseline: summarize(previousRuns), current: summarize(runs), resumed: summarize(resumed) }, baseline: previousRuns, runs, resumed };
  fs.writeFileSync(path.join(output, 'finale-progression.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result.summaries, null, 2));
} finally { fs.rmSync(baseline, { recursive: true, force: true }); }
