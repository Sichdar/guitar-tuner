// Run with: node test/pitch.test.js
// Computer-made plucked strings with a known pitch, not recordings of real instruments.
const { INSTRUMENTS, cents, detectPitch, rangeFor, nearestString } = require('../pitch.js');

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// micCut: below this frequency the "phone microphone" gets weaker, 12 dB per octave.
function pluck(f, sr, n, { micCut = 0, noise = 0, level = 0.1, partials = 14 } = {}) {
  const out = new Float32Array(n);
  for (let k = 1; k <= partials; k++) {
    const fk = f * k * Math.sqrt((1 + 0.00005 * k * k) / 1.00005); // real strings are slightly stretched
    if (fk > sr / 2.2) break;
    let amp = Math.abs(Math.sin(k * Math.PI * 0.18)) / k;
    if (micCut) amp *= 1 / (1 + (micCut / fk) ** 2);
    const phase = rnd() * Math.PI;
    for (let i = 0; i < n; i++) out[i] += amp * Math.exp((-i / sr) * (0.6 + 0.25 * k)) * Math.sin((2 * Math.PI * fk * i) / sr + phase);
  }
  let e = 0;
  for (const v of out) e += v * v;
  const g = level / Math.sqrt(e / n);
  for (let i = 0; i < n; i++) out[i] = out[i] * g + rnd() * noise * level;
  return out;
}

const cases = {
  clean: {},
  'phone mic (weak lows)': { micCut: 150 },
  'phone mic + noise': { micCut: 150, noise: 0.15 },
  'very quiet': { micCut: 150, level: 0.002 },
};
let failed = 0;
for (const instrument of Object.keys(INSTRUMENTS)) {
  const [lo, hi] = rangeFor(instrument);
  for (const [name, opt] of Object.entries(cases)) {
    let worst = 0, missed = 0, wrong = 0, total = 0;
    for (const sr of [44100, 48000]) {
      INSTRUMENTS[instrument].forEach(([, f0], index) => {
        for (let c = -90; c <= 90; c += 15) {
          const f = f0 * 2 ** (c / 1200);
          const r = detectPitch(pluck(f, sr, 8192, opt), sr, lo, hi);
          total++;
          if (!r) { missed++; continue; }
          if (nearestString(r.freq, instrument) !== index) { wrong++; continue; }
          worst = Math.max(worst, Math.abs(cents(r.freq, f)));
        }
      });
    }
    const ok = !missed && !wrong && worst <= 2;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${instrument}, ${name}: ${total} notes, worst error ${worst.toFixed(2)} cents, missed ${missed}, wrong string ${wrong}`);
  }
  let heard = 0;
  for (let t = 0; t < 50; t++) if (detectPitch(Float32Array.from({ length: 8192 }, () => rnd() * 0.05), 48000, lo, hi)) heard++;
  if (heard) failed++;
  console.log(`${heard ? 'FAIL' : 'ok  '} ${instrument}, noise only: ${heard} false notes out of 50`);
}
const t0 = process.hrtime.bigint();
const b = pluck(41.2, 48000, 8192);
for (let i = 0; i < 50; i++) detectPitch(b, 48000, 29, 139);
console.log(`time per check: ${(Number(process.hrtime.bigint() - t0) / 5e7).toFixed(2)} ms`);
process.exit(failed ? 1 : 0);
