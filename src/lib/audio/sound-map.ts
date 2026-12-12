import type { Cue } from "../visualizer/sequence";
import type { SceneId } from "../visualizer/types";

export interface SoundMap {
  /** Approximate shares of sampled linear power, with crossovers at 250 Hz and 3 kHz. */
  low: number;
  mid: number;
  high: number;
  cues: Cue[];
}

type Decoded = Pick<AudioBuffer, "sampleRate" | "length" | "numberOfChannels" | "getChannelData">;
type Bands = Pick<SoundMap, "low" | "mid" | "high">;
type ProfileWindow = Bands & { rms: number; attack: boolean };

// Second-order Butterworth low/high pairs have complementary power responses.
// Smooth crossovers, not brick walls. The upper split acts on the first high pass.
function crossover(hz: number, rate: number) {
  const k = Math.tan(Math.PI * Math.min(0.49, hz / rate));
  const high = 1 / (1 + Math.SQRT2 * k + k * k);
  return {
    low: high * k * k,
    high,
    a: 2 * (k * k - 1) * high,
    b: (1 - Math.SQRT2 * k + k * k) * high,
  };
}

function windowReader(buffer: Decoded) {
  const { sampleRate: rate, length, numberOfChannels } = buffer;
  const channels = Array.from({ length: numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const bass = crossover(250, rate);
  const treble = crossover(3000, rate);
  const size = Math.min(length, Math.ceil(rate * 0.04), 4096);
  const warmup = Math.ceil(rate * 0.006);
  // Stratify across the whole song, jittering within each slot to avoid always
  // landing between repeated drum hits. Cap work even for 30-minute inputs.
  const count = Math.max(1, Math.min(
    Math.ceil(length / rate * 16), 1536,
    Math.floor(6_000_000 / ((size + warmup) * channels.length)),
  ));

  function read(index: number): ProfileWindow {
    const stride = length / count;
    const offset = ((index + 1) * 0.61803398875) % 1;
    const start = Math.floor(index * stride + offset * Math.max(0, stride - size));
    const end = Math.min(length, start + size);
    let low = 0, mid = 0, high = 0, power = 0, earlyPower = 0, peak = 0;
    // Combine power, not samples, so out-of-phase stereo is not mistaken for silence.
    for (const samples of channels) {
      let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
      for (let j = Math.max(0, start - warmup); j < end; j++) {
        const x = Number.isFinite(samples[j]) ? samples[j] : 0;
        const l = x - bass.a * l1 - bass.b * l2;
        const upper = bass.high * (l - 2 * l1 + l2);
        const h = upper - treble.a * h1 - treble.b * h2;
        if (j >= start) {
          low += (bass.low * (l + 2 * l1 + l2)) ** 2;
          mid += (treble.low * (h + 2 * h1 + h2)) ** 2;
          high += (treble.high * (h - 2 * h1 + h2)) ** 2;
          power += x * x;
          if (j < start + size / 2) earlyPower += x * x;
          peak = Math.max(peak, Math.abs(x));
        }
        l2 = l1;
        l1 = l;
        h2 = h1;
        h1 = h;
      }
    }
    const rms = Math.sqrt(power / (channels.length * (end - start)));
    const attack = earlyPower < power * 0.15 || peak > 3.6 * rms;
    return { low, mid, high, rms, attack };
  }

  return { count, read };
}

function summarize(windows: ProfileWindow[], start: number, end: number) {
  let low = 0, mid = 0, high = 0, level = 0, power = 0;
  for (let i = start; i < end; i++) {
    const w = windows[i];
    low += w.low;
    mid += w.mid;
    high += w.high;
    level += w.rms;
    power += w.rms ** 2;
  }
  const total = low + mid + high || 1;
  const rms = Math.sqrt(power / (end - start));
  const dynamics = Math.sqrt(Math.max(0, rms ** 2 - (level / (end - start)) ** 2));
  return { low: low / total, mid: mid / total, high: high / total, rms, dynamics };
}

function distance(a: Bands, b: Bands): number {
  return (Math.abs(a.low - b.low) + Math.abs(a.mid - b.mid) + Math.abs(a.high - b.high)) / 2;
}

/** Choose cuts jointly. Reward changes in level or texture and penalize rushing
 * or holding a shot too long. Longer tracks stretch the pacing to fit 60 cues. */
function cuts(windows: ProfileWindow[], duration: number) {
  const n = windows.length;
  const step = duration / n;
  const min = Math.ceil(Math.max(6 / step, n / 60));
  const target = Math.max(9, duration / 54);
  const max = Math.max(2 * min - 1, Math.floor(12 / step));
  const span = Math.max(1, Math.round(0.6 / step));
  const best = new Float64Array(n + 1).fill(-Infinity);
  const previous = new Uint16Array(n + 1);
  best[0] = 0;
  for (let i = 0; i <= n - min; i++) {
    if (best[i] === -Infinity) continue;
    let change = 0;
    if (i > 0) {
      const before = summarize(windows, i - span, i);
      const after = summarize(windows, i, i + span);
      const level = Math.abs(after.rms - before.rms) / (after.rms + before.rms + 0.005);
      change = distance(before, after) + 0.65 * level;
    }
    for (let j = i + min; j <= Math.min(n, i + max); j++) {
      const deviation = ((j - i) * step - target) / target;
      const score = best[i] + change - 0.24 - 3 * deviation ** 2;
      if (score > best[j]) {
        previous[j] = i;
        best[j] = score;
      }
    }
  }
  const boundaries = [n];
  for (let i = n; i > 0; i = previous[i]) boundaries.push(previous[i]);
  return boundaries.reverse();
}

function arrange(windows: ProfileWindow[], duration: number, trackRms: number): Cue[] {
  const boundaries = cuts(windows, duration);
  const step = duration / windows.length;
  const profiles: Bands[] = [];
  const cues: Cue[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    const part = summarize(windows, start, end);
    const { low, mid, high, rms, dynamics } = part;
    let attacks = 0;
    for (let j = start; j < end; j++) {
      const w = windows[j];
      const rise = step < 0.2 && j > start && w.rms > 2 * windows[j - 1].rms;
      if (w.rms > rms * 0.5 && (w.attack || rise)) attacks++;
    }

    // Artistic preferences only. Repeated attacks are not a tempo estimate,
    // and a returning three-band balance does not identify a repeated section.
    const returning = i >= 2 && distance(part, profiles[i - 1]) > 0.25 &&
      profiles.some((earlier) => distance(part, earlier) < 0.1);
    profiles.push(part);
    // A sparse succession of short, loud pulses can have a very low average.
    const quiet = rms < 0.001 || (rms < trackRms * 0.1 && attacks < 3);
    const variation = dynamics / (rms + 0.001);
    // A sustained mix of fundamentals and upper partials also makes a
    // useful pitch-class view. Give sparse accents room in the waveform
    // before favoring the lattice for denser attacks.
    const sustained = 4 * low * mid * Math.max(0, 1 - 2 * variation);
    const scores: Record<SceneId, number> = {
      field: quiet ? 2 : 0.2 + low,
      orbit: Math.min(1.1, 2.8 * high + 0.3 * mid + sustained),
      trace: 0.4 * mid + Math.min(0.6, variation),
      lattice: Math.min(1.3, 8 * attacks / (end - start)),
      contour: returning ? 1.4 : 0,
    };
    const last = cues[cues.length - 1]?.scene;
    if (last) scores[last] -= 0.3;
    let scene: SceneId = "field";
    for (const id of Object.keys(scores) as SceneId[]) if (scores[id] > scores[scene]) scene = id;
    if (scene !== last) cues.push({ at: Math.round(start * step * 100) / 100, scene });
  }
  return cues;
}

/** Profile directly from the waveform decoder's PCM without retaining it. */
export async function buildSoundMap(buffer: Decoded, cancelled = () => false): Promise<SoundMap | null> {
  if (!buffer.length || !buffer.numberOfChannels || !(buffer.sampleRate > 0)) return null;
  const { count, read } = windowReader(buffer);
  const windows: ProfileWindow[] = [];
  let lastYield = performance.now();
  for (let i = 0; i < count; i++) {
    if (cancelled()) return null;
    windows.push(read(i));
    if (i % 32 === 31 && performance.now() - lastYield >= 8) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
  if (cancelled()) return null;
  const { low, mid, high, rms } = summarize(windows, 0, count);
  const cues = arrange(windows, buffer.length / buffer.sampleRate, rms);
  return { low, mid, high, cues };
}
