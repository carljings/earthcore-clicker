/** Short tactile impacts: filtered grit, a soft body and a tiny tool contact. */
export function synthesizeDigImpact(sampleRate: number, material: number, variant = 0, broken = false): Float32Array<ArrayBuffer> {
  const stage = Math.max(0, Math.min(3, Math.floor(material))), duration = broken ? .24 : .15;
  const samples = new Float32Array(Math.ceil(sampleRate * duration));
  let seed = 1831565813 + variant * 7919 + stage * 3571, fast = 0, slow = 0;
  const bodyFrom = (broken ? 135 : 190) - stage * 17, bodyTo = broken ? 42 : 68;
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    fast += (noise - fast) * (.22 + stage * .07); slow += (noise - slow) * .025;
    const attack = 1 - Math.exp(-time / .0015), fade = Math.min(1, (samples.length - index - 1) / (sampleRate * .018));
    const bodyPhase = 2 * Math.PI * (bodyTo * time + (bodyFrom - bodyTo) * .018 * (1 - Math.exp(-time / .018)));
    const body = Math.sin(bodyPhase) * Math.exp(-time / (broken ? .075 : .038)) * .25;
    const grit = (fast - slow) * Math.exp(-time / (broken ? .07 : .032)) * (.62 + stage * .06);
    const grain = (fast - slow) * Math.exp(-Math.pow((time - .045) / .011, 2)) * .14;
    const contact = Math.sin(2 * Math.PI * (780 + stage * 235 + variant * 13) * time) * Math.exp(-time / .012) * .035;
    samples[index] = Math.tanh(body + grit + grain + contact) * .8 * attack * fade;
  }
  return samples;
}
