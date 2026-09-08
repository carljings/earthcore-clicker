function openUniform(random: () => number): number {
  return Math.max(Number.MIN_VALUE, Math.min(1 - Number.EPSILON / 2, random()));
}

// Marsaglia & Tsang (2000), https://doi.org/10.1145/358407.358414.
// The normal proposal is rejection-corrected, not a gamma approximation.
function sampleGamma(shape: number, random: () => number): number {
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  while (true) {
    const normal = Math.sqrt(-2 * Math.log(openUniform(random))) * Math.cos(2 * Math.PI * random());
    const offset = c * normal;
    if (offset <= -1) continue;
    const delta = offset * (3 + offset * (3 + offset));
    const uniform = openUniform(random);
    if (uniform < 1 - .0331 * normal ** 4 || Math.log(uniform) < normal ** 2 / 2 + d * (Math.log1p(delta) - delta)) {
      return d * (1 + delta);
    }
  }
}

/** Nonnegative integer trials and p in [0, 1]; above MAX_SAFE_INTEGER, counts have only Number precision. */
export function sampleBinomial(trials: number, probability: number, random: () => number = Math.random): number {
  if (trials === 0 || probability === 0) return 0;
  if (probability === 1) return trials;
  // Sample failures near p = 1 to preserve their small probability.
  if (probability > .5) return trials - sampleBinomial(trials, 1 - probability, random);

  let successes = 0;
  // Devroye (1986), X.4.5: https://luc.devroye.org/chapter_ten.pdf.
  // A beta-distributed middle order statistic halves the remaining trials:
  // expected O(log n), without substituting a normal sample or the mean.
  while (trials > 32 && probability > 0 && probability < 1) {
    const middle = Math.floor(trials / 2) + 1;
    const left = sampleGamma(middle, random), right = sampleGamma(trials - middle + 1, random);
    const split = left / (left + right);
    if (split <= probability) {
      successes += middle;
      trials -= middle;
      probability = (probability - split) / (1 - split);
    } else {
      trials = middle - 1;
      probability /= split;
    }
  }
  if (probability === 1) return successes + trials;
  if (probability === 0) return successes;
  for (let i = 0; i < trials; i += 1) if (random() < probability) successes += 1;
  return successes;
}
