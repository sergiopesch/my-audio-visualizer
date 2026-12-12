import { LIBRARY, type LibraryId } from "./library-data";

const RATE = 48_000;

function samples(seconds: number, value: (time: number) => number) {
  const buffer = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < buffer.length; i++) buffer[i] = value(i / RATE);
  return buffer;
}

// Phases are cycles. A shared wavetable keeps dense partials cheap enough to
// synthesize on demand. Cache notes only for the duration of one arrangement.
const cycle = new Float32Array(32768);
for (let i = 0; i < cycle.length; i++) cycle[i] = Math.sin(2 * Math.PI * i / cycle.length);
const sin = (phase: number) => cycle[(phase * 32768) & 32767];

// The envelope and modulation curves are identical at every pitch. Evaluate
// them just once, at double precision until the final note is mixed.
function curve(seconds: number, value: (time: number) => number) {
  const data = new Float64Array(Math.round(seconds * RATE));
  for (let i = 0; i < data.length; i++) data[i] = value(i / RATE);
  return data;
}

function instrument(
  seconds: number,
  attack: number,
  render: (note: Float32Array, hz: number, envelope: Float64Array) => void,
) {
  const envelope = curve(seconds, t => Math.min(1, t / attack, (seconds - t) * 6));
  const notes = new Map<number, Float32Array>();
  return (pitch: number) => {
    const cached = notes.get(pitch);
    if (cached) return cached;
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    const note = new Float32Array(envelope.length);
    render(note, hz, envelope);
    notes.set(pitch, note);
    return note;
  };
}

function mixer(bpm: number, duration: number) {
  // Leave room for the header. A float occupies four bytes, so each left
  // sample can be replaced in place by its stereo pair in the final WAV.
  const left = new Float32Array(new ArrayBuffer(44 + Math.round(duration * RATE) * 4), 44);
  const right = new Float32Array(left.length);
  const beat = RATE * 60 / bpm;
  function play(note: Float32Array, at: number, gain: number, pan = 0, beats = Infinity) {
    const start = Math.round(beat * at);
    const end = Math.min(Math.round(beats * beat), note.length);
    const count = Math.min(end, left.length - start);
    const gainL = gain * (1 - pan);
    const gainR = gain * (1 + pan);
    const release = end < note.length ? 0.09 * RATE : 0;
    const sustain = Math.min(count, end - release);
    for (let i = 0; i < sustain; i++) {
      left[i + start] += gainL * note[i];
      right[i + start] += gainR * note[i];
    }
    for (let i = sustain; i < count; i++) {
      const sample = note[i] * ((end - i) / release);
      left[i + start] += gainL * sample;
      right[i + start] += gainR * sample;
    }
  }
  // Damped stereo feedback. Apply between layers to keep bass and drums dry.
  function echo(beats: number, feedback: number) {
    const lag = Math.round(beats * beat);
    let l = 0;
    let r = 0;
    for (let i = lag; i < left.length; i++) {
      l += 0.38 * (right[i - lag] - l);
      r += 0.38 * (left[i - lag] - r);
      left[i] += l * feedback;
      right[i] += r * feedback;
    }
  }
  return { left, right, play, echo };
}

type Mix = ReturnType<typeof mixer>;

function undertow({ play, echo }: Mix) {
  const decay = curve(5.6, t => Math.exp(-0.36 * t));
  const haze = instrument(5.6, 0.83, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i / RATE * hz;
      note[i] = envelope[i] * (decay[i] * (sin(p) + 0.55 * sin(1.004 * p) + 0.18 * sin(2 * p)));
    }
  });
  const pulse = curve(4.35, t => Math.min(1, (4.35 - t) * 1.3) * (0.73 + 0.22 * sin(t + 0.25)));
  const swell = instrument(4.35, 0.15, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i / RATE * hz;
      note[i] = envelope[i] * (pulse[i] * (sin(p) + 0.39 * sin(2 * p) + 0.12 * sin(3 * p)));
    }
  });
  const tide = [
    // C# minor. Keep the center free for the changing sub tone.
    [25, 56, 63], [33, 52, 59], [28, 47, 56],
    [35, 51, 54], [30, 49, 57], [25, 44, 52],
  ];
  tide.forEach(([, a, b], i) => {
    play(haze(a), 4 * i, 0.089, -0.62);
    play(haze(b), 4 * i + 0.75, 0.07, 0.68);
  });
  echo(1.5, 0.34);
  tide.forEach(([root], i) => play(swell(root), 4 * i, 0.31));
}

function ember({ play, echo }: Mix) {
  // Gradually widen vibrato after each bow stroke.
  const vibrato = curve(3.9, t => 0.055 * Math.min(1, t * 1.9) * sin(4.9 * t));
  const pressure = curve(3.9, t => (0.69 + 0.16 * sin(0.53 * t)) * Math.min(1, (3.9 - t) * 1.7));
  const bow = instrument(3.9, 0.18, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const phase = i / RATE * hz + vibrato[i];
      const body = sin(phase) + 0.3 * sin(2 * phase) + 0.2 * sin(3 * phase);
      const hair = 0.11 * sin(4 * phase) + 0.08 * sin(5 * phase) + 0.05 * sin(7 * phase);
      note[i] = envelope[i] * ((body + hair) * pressure[i]);
    }
  });
  const phrases = [
    // Cello, viola, then three violin notes per bar.
    [45, 60, 69, 71, 72], [41, 57, 76, 72, 69],
    [40, 55, 67, 69, 72], [43, 59, 71, 69, 67],
    [38, 53, 65, 67, 69], [48, 52, 72, 76, 79],
    [40, 59, 77, 76, 68], [45, 60, 69, 64, 69],
  ];
  phrases.forEach(([bass, middle, a, b, c], bar) => {
    const at = bar * 4;
    play(bow(bass), at, 0.17, -0.12, 4.2);
    play(bow(middle - 0.035), at + 0.22, 0.088, 0.59, 3.94);
    play(bow(a), at, 0.125, -0.39, 2.16);
    play(bow(b), at + 2, 0.095, -0.29, 0.95);
    play(bow(c), at + 2.78, 0.108, -0.31, 1.35);
  });
  echo(0.11, 0.25);
}

function afterimage({ play, echo }: Mix) {
  const decay = curve(1.85, t => Math.exp(-2.35 * t));
  const tine = curve(1.85, t => 0.24 * Math.exp(-6 * t));
  const keys = instrument(1.85, 0.005, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i / RATE * hz;
      note[i] = envelope[i] * (decay[i] * sin(p + tine[i] * sin(3 * p)));
    }
  });
  const bars = [
    // A-B-A-C, a variation and a two-bar coda. Each A returns after 5⅓ seconds.
    [50, 57, 64, 74, 76, 77], [46, 53, 60, 72, 69, 65],
    [50, 57, 64, 74, 76, 77], [48, 55, 64, 79, 76, 72],
    [50, 57, 64, 74, 76, 77], [43, 53, 58, 82, 81, 77],
    [50, 57, 64, 74, 76, 77], [45, 55, 61, 76, 73, 74],
    [46, 53, 57, 77, 76, 72], [50, 57, 64, 74, 69, 65],
  ];
  bars.forEach(([root, fifth, color, a, b, c], i) => {
    const at = 4 * i;
    const gain = i % 4 === 2 ? 0.18 : 0.29;
    play(keys(root), at, gain * 0.67);
    play(keys(fifth), at + 0.04, gain * 0.49, -0.35);
    play(keys(color), at + 0.09, gain * 0.47, 0.45);
    play(keys(a), at, gain, -0.1);
    play(keys(b), at + 0.78, gain * 0.63, 0.42);
    play(keys(c), at + 1.5, gain * 0.88, 0.12);
    play(keys(fifth + 12), at + 2.25, gain * 0.56, -0.48);
    play(keys(color), at + 3, gain * 0.64, 0.16);
    if (i % 2) play(keys(a - 12), at + 3.55, gain * 0.48, -0.24);
  });
  echo(0.75, 0.39);
}

function switchyard({ play, echo }: Mix) {
  let seed = 29;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return seed / 2147483648;
  }
  const kick = samples(0.49, t =>
    Math.exp(-16 * t) * sin(55 * t + 2.6 * (1 - Math.exp(-72 * t))));
  let filtered = 0;
  const snare = samples(0.34, t => {
    filtered += 0.53 * (noise() - filtered);
    return 0.67 * sin(188 * t) * Math.exp(-32 * t) + 0.93 * filtered * Math.exp(-17 * t);
  });
  let metal = 0;
  const hat = samples(0.22, t => {
    metal += 0.58 * (noise() - metal);
    return (metal + 0.36 * sin(6740 * t) + 0.24 * sin(8890 * t))
      * Math.exp(-39 * t) * Math.min(1, t * 900);
  });
  const bassDecay = curve(0.54, t => Math.exp(-6 * t));
  const bass = instrument(0.54, 0.011, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i / RATE * hz;
      note[i] = envelope[i] * (bassDecay[i] * (sin(p) + 0.48 * sin(2 * p) + 0.28 * sin(3 * p)));
    }
  });
  const stabDecay = curve(0.48, t => Math.exp(-11 * t));
  const mod = curve(0.48, t => Math.exp(-8 * t));
  const stab = instrument(0.48, 0.003, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i / RATE * hz;
      note[i] = envelope[i] * (stabDecay[i] * sin(p + 0.29 * sin(2 * p) * mod[i]));
    }
  });
  const roots = [33, 36, 40, 31, 33, 36, 38, 40];
  for (let i = 0; i < 16; i++) {
    const root = roots[i % roots.length];
    play(stab(root + 31), i * 4 + 0.75, 0.18, -0.61);
    play(stab(root + 24), i * 4 + 1.5, 0.21, 0.14);
    if (i % 2) play(stab(root + 36), i * 4 + 2.5, 0.13, 0.59);
  }
  echo(0.375, 0.34);
  for (let i = 0; i < 16; i++) {
    const at = i * 4;
    const root = roots[i % roots.length];
    const fill = i % 4 === 3;
    // Pull out the kick for two bars. Tighten the rolls into the return.
    if (i !== 8 && i !== 9) {
      const accents = i % 2 ? [0, 1.75, 2.5, 3.5] : [0, 1.5, 2.25];
      for (const hit of accents) play(kick, at + hit, hit === 0 ? 0.77 : 0.62);
      play(bass(root), at + 0.17, 0.48);
      play(bass(root + 12), at + 2.66, 0.27);
    }
    play(snare, at + 1.018, 0.5, -0.09);
    play(snare, at + 3.008, 0.61, 0.1);
    play(snare, at + 2.77, 0.12, -0.31);
    if (fill || i === 9) {
      for (let n = 1; n <= 5; n++) play(snare, at + 3 + n / 6, 0.047 * n, n / 6 - 0.5);
    }
    for (let n = 0; n < 8; n++) {
      play(hat, at + 0.5 * n + 0.031 * (n % 2), n % 2 ? 0.145 : 0.078, n % 2 ? 0.42 : -0.42);
      if (i >= 4 && n % 2) play(hat, at + 0.5 * n + 0.26, 0.064, -0.5);
    }
  }
}

function icefall({ play, echo }: Mix) {
  const sustain = curve(2.7, t => Math.exp(-1.93 * t));
  const attack = curve(2.7, t => Math.exp(-4.6 * t));
  const bell = instrument(2.7, 0.008, (note, hz, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i / RATE * hz;
      const ring = 0.6 * sin(p) + 0.4 * sin(1.0018 * p);
      const sparkle = 0.51 * sin(2 * p) + 0.31 * sin(4 * p) + 0.16 * sin(6.03 * p);
      note[i] = envelope[i] * (ring * sustain[i] + sparkle * attack[i]);
    }
  });
  const cascade = [
    [81, 88, 85, 83], [78, 81, 85, 88], [76, 83, 88, 90], [73, 76, 81, 83],
    [78, 90, 88, 85], [76, 88, 85, 83], [73, 81, 76, 73], [71, 78, 83, 76],
    [69, 76, 81, 85], [81, 76, 73, 69],
  ];
  cascade.forEach(([a, b, c, d], i) => {
    const at = i * 4;
    const pan = i % 2 ? 0.49 : -0.49;
    play(bell(a), at, 0.22, pan);
    play(bell(b), at + 2 / 3, 0.14, -pan);
    play(bell(c), at + 1, 0.08, -0.27);
    play(bell(d), at + 2, 0.17, 0.16);
    if (i > 1 && i < 8) play(bell(b - 12), at + 10 / 3, 0.11, -pan);
  });
  echo(1 / 3, 0.42);
}

const scores = { undertow, ember, afterimage, switchyard, icefall } satisfies Record<LibraryId, (mix: Mix) => void>;

// Keep low-level detail linear, bending only the strongest transient peaks.
function pcm(sample: number) {
  if (Math.abs(sample) <= 0.56) return Math.floor(32767 * sample + 0.5);
  const excess = Math.abs(sample) - 0.56;
  const limited = sample - Math.sign(sample) * excess * excess / (0.3 + excess);
  return Math.round(32767 * limited);
}

export function createLibraryTrackFile(id: string): File {
  const track = LIBRARY.find(entry => entry.id === id);
  if (!track) throw new Error("Unknown library track.");
  const mix = mixer(track.bpm, track.duration);
  scores[track.id](mix);
  const { left, right } = mix;
  const bytes = left.length * 4;
  const wav = new DataView(left.buffer);
  wav.setUint32(0, 0x52494646); // RIFF
  wav.setUint32(4, 36 + bytes, true);
  wav.setUint32(8, 0x57415645); // WAVE
  wav.setUint32(12, 0x666d7420); // fmt
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 2, true);
  wav.setUint32(24, RATE, true);
  wav.setUint32(28, RATE * 4, true);
  wav.setUint16(32, 4, true);
  wav.setUint16(34, 16, true);
  wav.setUint32(36, 0x64617461); // data
  wav.setUint32(40, bytes, true);
  for (let i = 0; i < left.length; i++) {
    const fade = Math.min(1, i / (RATE * 0.005), (left.length - i - 1) / (RATE * 0.16));
    const sample = left[i];
    wav.setInt16(44 + 4 * i, pcm(sample * fade), true);
    wav.setInt16(46 + 4 * i, pcm(right[i] * fade), true);
  }
  return new File([wav.buffer], track.title + ".wav", { type: "audio/wav", lastModified: 0 });
}
