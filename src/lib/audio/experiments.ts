import type { SceneId } from "../visualizer/types";
import { AudioFeatureBus } from "./feature-bus";
import { encodeScienceFixture, HEADER_SIZE, SAMPLE_RATE, SCIENCE_FIXTURES } from "./fixtures.mjs";
import {
  PITCH_CLASS_NAMES,
  RHYTHM_SAMPLE_RATE_HZ,
  SELF_SIMILARITY_RATE_HZ,
} from "./scientific-analysis";

export interface ExperimentSample {
  readonly label: string;
  readonly file: File;
  readonly duration: number;
  /** Plot heights in [0, 1], with zero at the bottom. */
  readonly series: readonly number[];
}

export interface ExperimentCheck {
  readonly label: string;
  readonly expected: string;
  readonly observed: string;
  readonly passed: boolean;
}

export interface ExperimentResult {
  readonly title: string;
  readonly description: string;
  readonly plotLabel: string;
  readonly plotType: "line" | "bars";
  readonly samples: readonly [ExperimentSample, ExperimentSample];
  readonly change: ExperimentCheck;
  readonly invariant: ExperimentCheck;
}

const FFT_SIZE = 4096;
const BIN_COUNT = FFT_SIZE / 2;

/** Periodic Blackman window and a radix-2 FFT, scaled as in Web Audio.
 * Compute the tables once, only when an experiment is requested. */
function makeTables() {
  const window = new Float64Array(FFT_SIZE);
  const reverse = new Uint16Array(FFT_SIZE);
  const cosine = new Float64Array(BIN_COUNT);
  const sine = new Float64Array(BIN_COUNT);
  for (let i = 0; i < FFT_SIZE; i++) {
    const angle = 2 * Math.PI * i / FFT_SIZE;
    window[i] = 0.42 - 0.5 * Math.cos(angle) + 0.08 * Math.cos(2 * angle);
    reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * BIN_COUNT);
    if (i < BIN_COUNT) {
      cosine[i] = Math.cos(angle);
      sine[i] = -Math.sin(angle);
    }
  }
  return { window, reverse, cosine, sine };
}

let tables: ReturnType<typeof makeTables> | undefined;

/** Feed the same quantized samples that are heard into the studio's feature
 * bus. Each read ends at an explicit sample, independent of playback timing. */
export function createOfflineReader(pcm: Float32Array) {
  const { reverse, window, cosine, sine } = tables ??= makeTables();
  const real = new Float64Array(FFT_SIZE);
  const imaginary = new Float64Array(FFT_SIZE);
  const samples = new Float32Array(FFT_SIZE);
  let silent = false;

  const analyser = {
    context: { sampleRate: SAMPLE_RATE },
    fftSize: FFT_SIZE,
    frequencyBinCount: BIN_COUNT,
    getFloatTimeDomainData(target: Float32Array) {
      target.set(samples);
    },
    getFloatFrequencyData(target: Float32Array) {
      if (silent) {
        target.fill(-Infinity);
        return;
      }
      imaginary.fill(0);
      for (let i = 0; i < FFT_SIZE; i++) real[reverse[i]] = samples[i] * window[i];
      for (let half = 1; half < FFT_SIZE; half *= 2) {
        const step = BIN_COUNT / half;
        for (let start = 0; start < FFT_SIZE; start += half * 2) {
          for (let index = start, twiddle = 0; index < start + half; index++, twiddle += step) {
            const other = index + half;
            const re = cosine[twiddle] * real[other] - sine[twiddle] * imaginary[other];
            const im = sine[twiddle] * real[other] + cosine[twiddle] * imaginary[other];
            real[other] = real[index] - re;
            imaginary[other] = imaginary[index] - im;
            real[index] += re;
            imaginary[index] += im;
          }
        }
      }
      for (let i = 0; i < BIN_COUNT; i++) {
        const power = real[i] ** 2 + imaginary[i] ** 2;
        target[i] = 10 * Math.log10(power / (FFT_SIZE * FFT_SIZE));
      }
    },
  };

  const bus = new AudioFeatureBus(analyser);
  return (seconds: number) => {
    const end = Math.round(seconds * SAMPLE_RATE);
    if (end < FFT_SIZE) samples.fill(0, 0, FFT_SIZE - end);
    samples.set(pcm.subarray(Math.max(0, end - FFT_SIZE), end), Math.max(0, FFT_SIZE - end));
    silent = !samples.some(Boolean);
    return bus.update(seconds * 1000);
  };
}

type FixtureId = keyof typeof SCIENCE_FIXTURES;

function prepare(name: FixtureId, label: string) {
  const wav = encodeScienceFixture(name);
  const view = new DataView(wav, HEADER_SIZE);
  const pcm = new Float32Array(view.byteLength / 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = view.getInt16(i * 2, true) / 32_768;
  const duration = pcm.length / SAMPLE_RATE;
  const file = new File([wav], `${name}.wav`, { type: "audio/wav", lastModified: 0 });
  return { sample: { label, file, duration }, pcm, read: createOfflineReader(pcm) };
}

function measureTone(name: FixtureId, label: string) {
  const { sample, read, pcm } = prepare(name, label);
  return { sample, pcm, frame: read(1) };
}

function spectrum(): ExperimentResult {
  function measure(name: FixtureId, label: string) {
    const { sample, frame } = measureTone(name, label);
    const maximum = Math.max(Number.EPSILON, ...frame.bandsRaw);
    const series = Array.from(frame.bandsRaw, (value) => value / maximum);
    return { sample: { ...sample, series }, level: frame.levelDbFs, centroid: frame.spectralCentroidHz };
  }
  const a = measure("tone-375hz-rms025", "375 Hz");
  const b = measure("tone-6000hz-rms025", "6 kHz");
  return {
    title: "Same level, different frequency",
    description: "Listen for the jump in pitch. Watch the energy move right across the spectrum.",
    plotLabel: "24 ERB bands · relative magnitude",
    plotType: "bars",
    samples: [a.sample, b.sample],
    change: {
      label: "Spectral centroid",
      expected: "Rise of at least 5,000 Hz",
      observed: `${a.centroid.toFixed(0)} → ${b.centroid.toFixed(0)} Hz`,
      passed: b.centroid - a.centroid >= 5_000,
    },
    invariant: {
      label: "RMS level",
      expected: "Within 0.01 dB",
      observed: `${a.level.toFixed(2)} → ${b.level.toFixed(2)} dBFS`,
      passed: Math.abs(a.level - b.level) <= 0.01,
    },
  };
}

function octave(): ExperimentResult {
  function measure(name: FixtureId, label: string) {
    const { sample, frame } = measureTone(name, label);
    return {
      sample: { ...sample, series: Array.from(frame.chromaRaw) },
      centroid: frame.spectralCentroidHz,
      pitch: PITCH_CLASS_NAMES[frame.dominantChroma],
    };
  }
  const a = measure("tone-a3-220hz", "A3 · 220 Hz");
  const b = measure("tone-a4-440hz", "A4 · 440 Hz");
  return {
    title: "An octave apart",
    description: "Double the frequency. Folding the spectrum into one octave keeps the strongest class in place.",
    plotLabel: "Pitch-class energy · C to B",
    plotType: "bars",
    samples: [a.sample, b.sample],
    change: {
      label: "Spectral centroid",
      expected: "Ratio 2.00 ± 0.02",
      observed: `${a.centroid.toFixed(1)} → ${b.centroid.toFixed(1)} Hz`,
      passed: Math.abs(b.centroid / a.centroid - 2) <= 0.02,
    },
    invariant: {
      label: "Strongest class",
      expected: "A in both tones",
      observed: `${a.pitch ?? "—"} → ${b.pitch ?? "—"}`,
      passed: a.pitch === "A" && b.pitch === "A",
    },
  };
}

function polarity(): ExperimentResult {
  function measure(name: FixtureId, label: string) {
    const { sample, pcm, frame } = measureTone(name, label);
    // Zoom into four complete cycles for display. Test all 256 ordered
    // extrema from the entire analysis window before scaling the plot.
    const series = Array.from({ length: 129 }, (_, i) => 0.5 + pcm[SAMPLE_RATE - 512 + i * 4]);
    return {
      sample: { ...sample, series },
      trace: frame.waveform,
      descriptors: [frame.rmsRaw, frame.peakRaw, frame.crestFactorRaw],
    };
  }
  const a = measure("tone-375hz-rms025", "Original");
  const b = measure("tone-375hz-inverted", "Inverted");
  const mirrorError = Math.max(...a.trace.map((y, i) => Math.abs(y + b.trace[i])));
  const differences = a.descriptors.map((value, i) => Math.abs(value - b.descriptors[i]));
  return {
    title: "Flip the waveform",
    description: "One tone is the negative of the other. They can sound identical in isolation while their traces mirror each other.",
    plotLabel: "Waveform · 10.67 ms",
    plotType: "line",
    samples: [a.sample, b.sample],
    change: {
      label: "Polarity reversal",
      expected: "Mirror error ≤ 0.001",
      observed: `${mirrorError.toFixed(5)} max. error`,
      passed: mirrorError <= 0.001,
    },
    invariant: {
      label: "RMS · Peak · Crest",
      expected: "Each difference ≤ 0.001",
      observed: differences.map((d) => d.toFixed(5)).join(" · "),
      passed: differences.every((d) => d <= 0.001),
    },
  };
}

function measurePulses(name: FixtureId, label: string) {
  const { sample, read } = prepare(name, label);
  const series: number[] = [];
  let frame = read(0);
  // Use every 20 ms hop for the tracker and retain the peak in each 100 ms
  // interval for a legible plot. Both inputs start with the same zero padding.
  for (let i = 0; i < sample.duration * RHYTHM_SAMPLE_RATE_HZ; i++) {
    frame = read((i + 1) / RHYTHM_SAMPLE_RATE_HZ);
    const bin = Math.floor(i * 10 / RHYTHM_SAMPLE_RATE_HZ);
    series[bin] = Math.max(series[bin] ?? 0, frame.onsetStrength);
  }
  return {
    sample: { ...sample, series },
    score: frame.periodicityEvidence,
    count: frame.transientCandidateCount,
  };
}

function periodicity(): ExperimentResult {
  const a = measurePulses("pulses-120bpm-equivalent", "Steady");
  const b = measurePulses("pulses-aperiodic-control", "Jittered");
  return {
    title: "Move the pulses",
    description: "Keep all fifteen pulses but shift their timing. A regular pattern should produce stronger periodicity evidence.",
    plotLabel: "Onset strength · 8 seconds",
    plotType: "bars",
    samples: [a.sample, b.sample],
    change: {
      label: "Periodicity index",
      expected: "Drop of at least 0.35",
      observed: `${a.score.toFixed(2)} → ${b.score.toFixed(2)}`,
      passed: a.score - b.score >= 0.35,
    },
    invariant: {
      label: "Detected transients",
      expected: "15 candidates in each",
      observed: `${a.count} → ${b.count}`,
      passed: a.count === 15 && b.count === 15,
    },
  };
}

function measureMotif(name: FixtureId, label: string) {
  const { sample, read } = prepare(name, label);
  const rate = SELF_SIMILARITY_RATE_HZ;
  const series: number[] = [];
  const opening: number[] = [];
  for (let i = 1; i <= sample.duration * rate; i++) {
    const frame = read(i / rate);
    if (i === rate || i === 3 * rate) {
      opening.push(1 + frame.bandsRaw.indexOf(Math.max(...frame.bandsRaw)));
    }
    // The first frame is already inside the first sustained shape.
    series.push(frame.selfSimilarity[frame.selfSimilarityHead * frame.selfSimilaritySize]);
  }
  return {
    sample: { ...sample, series },
    score: series[5 * rate - 1],
    opening: opening.join(" & "),
  };
}

function recurrence(): ExperimentResult {
  const a = measureMotif("motif-a-b-a-c", "A–B–A–C");
  const b = measureMotif("motif-a-b-c-d-control", "A–B–C–D");
  return {
    title: "Hear a shape return",
    description: "The first pair of tones returns more quietly in section three of the first clip. The second clip introduces a new pair.",
    plotLabel: "Similarity to the opening · 8 seconds",
    plotType: "bars",
    samples: [a.sample, b.sample],
    change: {
      label: "Similarity at 5 s",
      expected: "Drop of at least 0.90",
      observed: `${a.score.toFixed(2)} → ${b.score.toFixed(2)}`,
      passed: a.score - b.score >= 0.9,
    },
    invariant: {
      label: "First two sections",
      expected: "Same peak bands at 1 s and 3 s",
      observed: `${a.opening} → ${b.opening}`,
      passed: a.opening === b.opening,
    },
  };
}

const experiments = {
  field: spectrum,
  orbit: octave,
  trace: polarity,
  lattice: periodicity,
  contour: recurrence,
} satisfies Record<SceneId, () => ExperimentResult>;

/** Run only the selected A/B pair. These are offline PCM observations, separate
 * from telemetry collected during real-time, potentially resampled playback. */
export function runExperiment(scene: SceneId): ExperimentResult {
  return experiments[scene]();
}
