// Pitch detection (YIN method). Works from the repeating period of the wave, so it still
// finds low bass notes when a phone microphone barely hears the fundamental.
(function (root) {
  const INSTRUMENTS = {
    guitar: [['E', 82.407], ['A', 110], ['D', 146.832], ['G', 195.998], ['B', 246.942], ['E', 329.628]],
    bass: [['E', 41.203], ['A', 55], ['D', 73.416], ['G', 97.999]],
  };

  const cents = (f, ref) => 1200 * Math.log2(f / ref);

  // Moving average over `width` samples.
  function smooth(x, width) {
    const out = new Float32Array(x.length - width + 1);
    let s = 0;
    for (let i = 0; i < x.length; i++) {
      s += x[i];
      if (i >= width) s -= x[i - width];
      if (i >= width - 1) out[i - width + 1] = s / width;
    }
    return out;
  }

  // Returns { freq, clarity } or null. fmin/fmax: the range worth reporting.
  function detectPitch(input, sampleRate, fmin, fmax, minLevel = 0.0008) {
    let n = input.length;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += input[i];
    mean /= n;
    let energy = 0;
    for (let i = 0; i < n; i++) energy += (input[i] - mean) ** 2;
    if (Math.sqrt(energy / n) < minLevel) return null;

    // Rough search on a reduced copy (about 12 kHz), which keeps it light on phones.
    const step = Math.max(1, Math.round(sampleRate / 12000));
    const m = Math.floor(n / step);
    const x = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let k = 0; k < step; k++) s += input[i * step + k];
      x[i] = s / step - mean;
    }
    const rate = sampleRate / step;
    const tauMax = Math.min(Math.ceil(rate / fmin), Math.floor(m / 2));
    const win = m - tauMax - 1;
    const norm = new Float32Array(tauMax + 1);
    norm[0] = 1;
    let sum = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      let d = 0;
      for (let i = 0; i < win; i++) {
        const diff = x[i] - x[i + tau];
        d += diff * diff;
      }
      sum += d;
      norm[tau] = sum > 0 ? (d * tau) / sum : 1;
    }

    // Search above fmax too, so a higher note is ignored instead of misread as a low one.
    const tauMin = Math.max(2, Math.floor(rate / (fmax * 2.2)));
    let best = Infinity;
    for (let tau = tauMin; tau < tauMax; tau++) if (norm[tau] < best) best = norm[tau];
    if (best > 0.3) return null;
    let pick = 0;
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (norm[tau] <= best + 0.05 && norm[tau] <= norm[tau - 1] && norm[tau] <= norm[tau + 1]) {
        pick = tau;
        break;
      }
    }
    if (!pick) return null;

    // Exact period at full detail around the rough answer. High overtones of real strings
    // run slightly sharp, so they are smoothed away first.
    const centre = pick * step;
    const width = Math.max(1, Math.round(centre / 4));
    input = smooth(smooth(input, width), width);
    n = input.length;
    const lo = Math.max(1, centre - 2 * step - 1);
    const hi = centre + 2 * step + 1;
    const w = n - hi - 1;
    const fine = [];
    let mi = 0;
    for (let tau = lo; tau <= hi; tau++) {
      let d = 0;
      for (let i = 0; i < w; i++) {
        const diff = input[i] - input[i + tau];
        d += diff * diff;
      }
      fine.push(d);
      if (d < fine[mi]) mi = fine.length - 1;
    }
    let shift = 0;
    if (mi > 0 && mi < fine.length - 1) {
      const a = fine[mi - 1], b = fine[mi], c = fine[mi + 1];
      const den = a - 2 * b + c;
      if (den > 0) shift = (a - c) / (2 * den);
    }
    const freq = sampleRate / (lo + mi + shift);
    if (freq < fmin || freq > fmax) return null;
    return { freq, clarity: 1 - best };
  }

  function rangeFor(instrument) {
    const s = INSTRUMENTS[instrument];
    return [s[0][1] * 2 ** (-9 / 12), s[s.length - 1][1] * 2 ** (6 / 12)];
  }

  function nearestString(freq, instrument) {
    let index = 0;
    INSTRUMENTS[instrument].forEach(([, f], i, all) => {
      if (Math.abs(cents(freq, f)) < Math.abs(cents(freq, all[index][1]))) index = i;
    });
    return index;
  }

  const api = { INSTRUMENTS, cents, detectPitch, rangeFor, nearestString };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Pitch = api;
})(this);
