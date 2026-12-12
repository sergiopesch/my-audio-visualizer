// @ts-check
/** Shared by the browser experiments and the Node science fixture generator. */
export const SAMPLE_RATE = 48_000;
export const HEADER_SIZE = 44;

/**
 * @param {number} time
 * @param {number} duration
 */
function edgeFade(time, duration, fade = 0.02) {
  return Math.min(1, Math.max(0, time / fade), Math.max(0, (duration - time) / fade));
}

/** @param {number} frequencyHz */
function tone(frequencyHz, amplitude = 0.353553, polarity = 1) {
  const durationSeconds = 4;
  return {
    durationSeconds,
    specification: `x(t) = ${polarity < 0 ? "-" : ""}${amplitude} sin(2π·${frequencyHz}·t), 20 ms edge fades`,
    expected: {
      frequencyHz,
      rmsInterior: amplitude / Math.sqrt(2),
      crestFactorInterior: Math.sqrt(2),
      pitchClass: frequencyHz === 220 || frequencyHz === 440 ? "A" : undefined,
    },
    /** @param {number} time */
    sample: (time) => polarity * amplitude * edgeFade(time, durationSeconds)
      * Math.sin(2 * Math.PI * frequencyHz * time),
  };
}

/** @param {number[]} eventTimesSeconds */
function train(eventTimesSeconds) {
  return {
    durationSeconds: 8,
    specification: "60 ms dual-sine exponential transients at the declared event times",
    expected: { eventTimesSeconds },
    /** @param {number} time */
    sample(time) {
      // Event windows are disjoint. Stops early in the long spaces between pulses.
      for (const start of eventTimesSeconds) {
        const age = time - start;
        if (age < 0) break;
        if (age <= 0.06) {
          return Math.exp(-age * 75) * (
            0.34 * Math.sin(2 * Math.PI * 880 * age)
            + 0.22 * Math.sin(2 * Math.PI * 3_520 * age)
          );
        }
      }
      return 0;
    },
  };
}

const motifFrequencies = {
  A: [187.5, 375],
  B: [750, 1_500],
  C: [3_000, 6_000],
  D: [9_000, 14_000],
};

/** @param {{ label: keyof typeof motifFrequencies, amplitude: number }[]} sections */
function motif(sections) {
  const sectionSeconds = 2;
  return {
    durationSeconds: sections.length * sectionSeconds,
    specification: "Two-second two-tone spectral-shape sections with 40 ms boundary fades",
    expected: { spectralShapesHz: motifFrequencies, sections, sectionSeconds },
    /** @param {number} time */
    sample(time) {
      const index = Math.floor(time / sectionSeconds);
      const section = sections[index];
      const [low, high] = motifFrequencies[section.label];
      const fade = edgeFade(time - index * sectionSeconds, sectionSeconds, 0.04);
      return section.amplitude * fade * 0.5 * (
        Math.sin(2 * Math.PI * low * time) + Math.sin(2 * Math.PI * high * time + 0.31)
      );
    },
  };
}

const pulses = Array.from({ length: 15 }, (_, index) => 0.5 + 0.5 * index);
const jitter = [0, 0.14, -0.11, 0.19, -0.17, 0.08, -0.2, 0.12, -0.06, 0.18, -0.15, 0.04, 0.21, -0.12, 0.09];

export const SCIENCE_FIXTURES = {
  "tone-375hz-rms025": tone(375),
  "tone-6000hz-rms025": tone(6_000),
  "tone-a3-220hz": tone(220, 0.32),
  "tone-a4-440hz": tone(440, 0.32),
  "tone-375hz-inverted": tone(375, 0.353553, -1),
  "pulses-120bpm-equivalent": train(pulses),
  "pulses-aperiodic-control": train(pulses.map((time, index) => time + jitter[index])),
  "motif-a-b-a-c": motif([
    { label: "A", amplitude: 0.5 },
    { label: "B", amplitude: 0.5 },
    { label: "A", amplitude: 0.28 },
    { label: "C", amplitude: 0.5 },
  ]),
  "motif-a-b-c-d-control": motif([
    { label: "A", amplitude: 0.5 },
    { label: "B", amplitude: 0.5 },
    { label: "C", amplitude: 0.5 },
    { label: "D", amplitude: 0.5 },
  ]),
};

/** Match the published fixture pipeline, including Float32 rounding before
 * PCM16 quantization. Hashes in docs/VALIDATION.md cover the entire file.
 * @param {keyof typeof SCIENCE_FIXTURES} name
 */
export function encodeScienceFixture(name) {
  const { durationSeconds, sample } = SCIENCE_FIXTURES[name];
  const dataSize = durationSeconds * SAMPLE_RATE * 2;
  const wav = new ArrayBuffer(HEADER_SIZE + dataSize);
  const view = new DataView(wav);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, 36 + dataSize, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, dataSize, true);
  for (let index = 0; index < dataSize / 2; index++) {
    const value = Math.fround(Math.max(-1, Math.min(1, sample(index / SAMPLE_RATE))));
    const integer = Math.round(value * (value < 0 ? 32_768 : 32_767));
    view.setInt16(HEADER_SIZE + index * 2, integer, true);
  }
  return wav;
}
