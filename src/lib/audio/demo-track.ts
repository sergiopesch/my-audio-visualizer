/** Blue Hour — an original 20-bar miniature, rendered locally on first play. */
const RATE = 32_000;
const BEAT = RATE * 60 / 96;
const FRAMES = 20 * 4 * BEAT;
export const DEMO_DURATION_SECONDS = FRAMES / RATE;

// Each voicing starts with its bass note. Keep the upper voices close while
// the bass moves, and let the plucked response climb above them.
const Bm9 = [35, 54, 57, 62, 73];
const Gmaj9 = [31, 54, 57, 59, 62];
const Dmaj9 = [38, 54, 57, 61, 64];
const A6 = [33, 52, 57, 61, 66];
const Em9 = [40, 55, 59, 62, 66];
const Fsm7 = [30, 52, 57, 61, 66];
const score = [
  Bm9, Gmaj9, Dmaj9, A6,
  Bm9, Gmaj9, Dmaj9, A6,
  Bm9, Gmaj9, Em9, Fsm7,
  Gmaj9, A6, Bm9, Fsm7,
  Em9, A6, Dmaj9, // A sparse two-note pickup in the final bar leads back to Bm9.
];

// [beat, MIDI note, velocity]. The high line opens up in the second chorus,
// then drops an octave when the drums fall away.
const call = [[0, 78, 1], [0.75, 73, 0.58], [1.5, 74, 0.88], [2.75, 69, 0.6], [3.5, 71, 0.82]];
const response = [[0.5, 74, 0.7], [1.25, 78, 0.94], [2, 81, 0.8], [3.25, 76, 0.6]];
const answer = [[0, 76, 0.98], [1.5, 73, 0.8], [2.5, 69, 0.72]];
const rise = [[0, 78, 0.94], [0.5, 81, 0.6], [1.5, 83, 0.78], [2.25, 81, 0.55], [3.5, 78, 0.8]];
const fall = [[0, 76, 0.92], [0.75, 79, 0.56], [1.5, 78, 0.72], [2.5, 74, 0.96], [3.25, 71, 0.55]];
const melody = [
  call, response, call, answer,
  call, response, call, answer,
  rise, response, fall, answer,
  [[0, 71, 0.9], [1.5, 69, 0.68], [3, 66, 0.76]],
  [[0, 69, 0.89], [2, 73, 0.64], [3.25, 76, 0.7]],
  rise, answer, fall, answer, [[0, 74, 1]],
];

function samples(length: number, sample: (index: number) => number) {
  const result = new Float32Array(length);
  for (let i = 0; i < length; i++) result[i] = sample(i);
  return result;
}

function noteBank(
  seconds: number,
  decay: number,
  attack: number,
  render: (note: Float32Array, step: number, envelope: Float32Array) => void,
) {
  const amplitude = samples(seconds * RATE, i => {
    const t = i / RATE;
    return Math.min(1, t / attack, (seconds - t) * 12) * Math.exp(-decay * t);
  });
  const bank = new Map<number, Float32Array>();
  return (midi: number) => {
    const existing = bank.get(midi);
    if (existing) return existing;
    const note = new Float32Array(amplitude.length);
    const step = 440 * 2 ** ((midi - 69) / 12) / RATE;
    render(note, step, amplitude);
    bank.set(midi, note);
    return note;
  };
}

function percussion() {
  let seed = 5;
  const kick = new Float32Array(RATE / 2);
  const snare = new Float32Array(RATE / 3);
  const hat = new Float32Array(RATE / 6);
  let previous = 0;
  for (let i = 0; i < kick.length; i++) {
    const t = i / RATE;
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    const noise = seed / 2147483648;
    const phase = 2 * Math.PI * (49 * t + 2.4 * (1 - Math.exp(-65 * t)));
    kick[i] = Math.exp(-13 * t) * (Math.sin(phase) + 0.19 * Math.sin(2 * phase));
    if (i < snare.length) {
      snare[i] = 0.65 * Math.sin(2 * Math.PI * 188 * t) * Math.exp(-31 * t)
        + (noise + previous) * 0.42 * Math.exp(-19 * t);
    }
    if (i < hat.length) hat[i] = (noise - previous) * Math.exp(-53 * t);
    previous = noise;
  }
  return { kick, snare, hat };
}

function mix(
  left: Float32Array, right: Float32Array, note: Float32Array,
  start: number, gainL: number, gainR: number,
) {
  const end = Math.min(note.length, left.length - start);
  for (let i = 0; i < end; i++) {
    left[start + i] += gainL * note[i];
    right[start + i] += gainR * note[i];
  }
}

function arrange() {
  // Each float is the same size as a stereo PCM16 pair. Reserve the WAV
  // header here, then replace each left sample with its pair on encoding.
  const left = new Float32Array(new ArrayBuffer(44 + FRAMES * 4), 44);
  const right = new Float32Array(FRAMES);
  // Reuse a single cycle and one envelope per instrument across all pitches.
  const table = samples(16384, i => Math.sin(2 * Math.PI * i / 16384));
  const sine = (cycles: number) => table[(cycles * 16384) & 16383];
  // Render a whole note per call. The inner loops stay specific to each
  // instrument instead of swapping oscillators on every sample.
  const keys = noteBank(3.5, 0.68, 0.07, (note, step, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i * step;
      note[i] = envelope[i] * (0.58 * sine(p) + 0.42 * sine(p * 1.003) + 0.17 * sine(p * 2));
    }
  });
  const modulation = samples(RATE * 1.8, i => 0.21 * Math.exp(-11 * i / RATE));
  const glass = noteBank(1.8, 3.6, 0.004, (note, step, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i * step;
      note[i] = envelope[i] * sine(p + modulation[i] * sine(2.006 * p));
    }
  });
  const bass = noteBank(1.12, 2.1, 0.045, (note, step, envelope) => {
    for (let i = 0; i < note.length; i++) {
      const p = i * step;
      note[i] = envelope[i] * (sine(p) + 0.37 * sine(2 * p) + 0.14 * sine(3 * p));
    }
  });

  function play(note: Float32Array, beat: number, gain: number, pan = 0) {
    const start = Math.round(beat * BEAT);
    mix(left, right, note, start, gain * (1 - pan), gain * (1 + pan));
  }

  score.forEach((chord, bar) => {
    const beat = bar * 4;
    for (let i = 1; i < chord.length; i++) {
      play(keys(chord[i]), beat + i * 0.018, 0.108, i % 2 ? -0.42 : 0.42);
    }
    for (const [offset, pitch, velocity] of melody[bar]) {
      play(glass(pitch), beat + offset, velocity * 0.22, 0.32 * Math.sin(beat + offset));
    }
    if ((bar >= 4 && bar < 12) || (bar >= 14 && bar < 18)) {
      for (const [offset, voice] of [[0.5, 1], [1.75, 3], [2.5, 2], [3.75, 3]]) {
        play(glass(chord[voice]), beat + offset + 0.025, 0.112, voice === 3 ? -0.51 : 0.51);
      }
    }
  });
  play(glass(69), 78.5, 0.105, -0.34);
  play(glass(73), 79.25, 0.135, 0.24);

  // A damped dotted-eighth ping-pong delay only on the pitched upper voices.
  let echoLeft = 0;
  let echoRight = 0;
  const lag = BEAT * 0.75;
  for (let i = lag; i < FRAMES; i++) {
    echoLeft += (right[i - lag] - echoLeft) * 0.38;
    echoRight += (left[i - lag] - echoRight) * 0.38;
    left[i] += echoLeft * 0.35;
    right[i] += echoRight * 0.35;
  }

  const { kick, snare, hat } = percussion();
  score.forEach(([root], bar) => {
    const beat = bar * 4;
    const quiet = bar < 2 || bar === 12 || bar === 13 || bar === 18;
    play(bass(root), beat + 0.085, quiet ? 0.22 : 0.39);
    if (!quiet) {
      play(bass(root), beat + 1.58, 0.25);
      play(bass(root + 12), beat + 2.76, 0.21);
      play(snare, beat + 1.02, 0.25);
      play(snare, beat + 3.02, 0.29);
      for (let i = 0; i < 8; i++) {
        play(hat, beat + i / 2 + (i % 2) * 0.034, i % 2 ? 0.092 : 0.038, 0.22);
      }
      if (bar % 4 === 3) play(hat, beat + 3.77, 0.065, -0.45);
    }
    if (bar === 12 || bar === 13) return;
    const pattern = quiet ? [0] : bar % 2 ? [0, 1.5, 2.75, 3.5] : [0, 1.5, 2.5];
    for (const offset of pattern) {
      play(kick, beat + offset, offset === 0 ? 0.52 : 0.43);
    }
  });
  return { left, right };
}

export function createDemoTrackFile(): File {
  const { left, right } = arrange();
  const bytes = FRAMES * 4; // Interleaved stereo PCM16.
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
  for (let i = 0; i < FRAMES; i++) {
    const remaining = FRAMES - i - 1;
    const fade = i < 64 ? i / 64 : remaining < RATE * 0.12 ? remaining / (RATE * 0.12) : 1;
    const gain = 30_000 * fade;
    const sample = left[i];
    wav.setInt16(44 + 4 * i, gain * limit(sample), true);
    wav.setInt16(46 + 4 * i, gain * limit(right[i]), true);
  }
  return new File([wav.buffer], "Blue Hour.wav", { type: "audio/wav", lastModified: 0 });
}

function limit(x: number): number {
  return x / Math.sqrt(1 + x * x);
}

/**
 * Quantized stereo maxima from the rendered WAV, one row per two bars.
 * The overview can paint before playback without synthesizing any audio.
 * The waveform test checks every bucket against the actual PCM.
 */
export function demoPeaks(): Float32Array {
  return Float32Array.from([
    85, 64, 60, 42, 53, 36, 33, 33, 28, 41, 32, 76, 75, 46, 55, 37, 51, 37, 31, 32, 30, 17,
    99, 75, 61, 49, 83, 57, 75, 58, 65, 53, 39, 94, 79, 62, 49, 82, 55, 67, 72, 75, 60, 36,
    94, 77, 76, 55, 89, 74, 80, 72, 71, 69, 50, 87, 87, 67, 58, 76, 66, 56, 70, 65, 75, 43,
    97, 81, 65, 51, 83, 70, 78, 78, 68, 56, 46, 92, 79, 60, 52, 83, 66, 68, 77, 72, 66, 41,
    95, 83, 72, 51, 80, 67, 77, 75, 76, 57, 53, 89, 86, 68, 55, 76, 66, 56, 69, 65, 71, 41,
    100, 85, 72, 52, 87, 60, 89, 75, 68, 49, 44, 94, 80, 62, 49, 87, 64, 69, 76, 74, 71, 46,
    73, 57, 39, 28, 38, 27, 29, 23, 39, 23, 15, 86, 68, 50, 35, 30, 41, 29, 26, 39, 38, 25,
    95, 79, 71, 50, 80, 68, 77, 76, 76, 54, 50, 94, 77, 66, 49, 81, 67, 65, 73, 74, 71, 46,
    95, 83, 72, 50, 84, 60, 87, 75, 68, 50, 45, 96, 79, 63, 50, 84, 64, 74, 80, 71, 65, 35,
    91, 67, 45, 32, 28, 27, 24, 19, 18, 15, 13, 10, 10, 8, 7, 6, 3, 19, 18, 29, 29, 12,
  ], peak => peak / 100);
}
