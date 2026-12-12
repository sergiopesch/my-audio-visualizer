import { describe, expect, it } from "vitest";
import type { SceneId } from "../visualizer/types";
import { runExperiment } from "./experiments";

function compare(scene: SceneId) {
  const result = runExperiment(scene);
  expect(result.change.passed, result.change.observed).toBe(true);
  expect(result.invariant.passed, result.invariant.observed).toBe(true);
  const [a, b] = result.samples;
  expect(a.file.name).not.toBe(b.file.name);
  expect(a.duration).toBe(b.duration);
  for (const sample of result.samples) {
    expect(sample.file.type).toBe("audio/wav");
    expect(sample.file.size).toBe(44 + 2 * 48_000 * sample.duration);
    expect(Math.min(...sample.series)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...sample.series)).toBeLessThanOrEqual(1);
  }
  return result;
}

function peak(values: readonly number[]): number {
  return values.indexOf(Math.max(...values));
}

describe("paired offline PCM experiments", () => {
  it("moves the dominant ERB band and correctly scales both FFT centroids", () => {
    const { samples: [a, b], change } = compare("field");
    expect(a.series).toHaveLength(24);
    expect(peak(a.series)).toBeLessThan(8);
    expect(peak(b.series)).toBeGreaterThan(16);
    expect(change.observed).toBe("375 → 6000 Hz");
  });

  it("identifies the same chroma peak in two octave-separated, off-bin tones", () => {
    const { samples } = compare("orbit");
    for (const { series } of samples) {
      expect(series).toHaveLength(12);
      expect(peak(series)).toBe(9);
      expect(series.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 5);
    }
  });

  it("renders opposite signs at the same offsets of the actual PCM files", async () => {
    const { samples: [a, b] } = compare("trace");
    for (const { file, series } of [a, b]) {
      const wav = new DataView(await file.arrayBuffer());
      // First crest in the displayed four cycles ending at one second.
      const sample = wav.getInt16(44 + 2 * (48_000 - 512 + 32), true);
      expect(series[8] - 0.5).toBe(sample / 32_768);
    }
    expect(a.series[8]).toBeGreaterThan(0.85);
    a.series.forEach((value, i) => expect(value + b.series[i]).toBeCloseTo(1, 3));
  });

  it("preserves fifteen transients but separates steady and jittered timing", () => {
    const { samples: [a, b], invariant } = compare("lattice");
    expect(invariant.observed).toBe("15 → 15");
    expect(a.series).toHaveLength(80);
    const regularPeaks = Array.from({ length: 15 }, (_, i) => 5 + i * 5);
    expect(regularPeaks.every((i) => a.series[i] > 0.5)).toBe(true);
    expect(regularPeaks.some((i) => b.series[i] < 0.2)).toBe(true);
  });

  it("shows a quieter recurrence at five seconds only in the repeating sequence", () => {
    const { samples: [a, b] } = compare("contour");
    for (const { series } of [a, b]) {
      expect(series).toHaveLength(64);
      expect(series[7]).toBeGreaterThan(0.99);
      expect(series[23]).toBeLessThan(0.01);
      expect(series[55]).toBeLessThan(0.01);
    }
    expect(a.series[39]).toBeGreaterThan(0.99);
    expect(b.series[39]).toBeLessThan(0.01);
  });
});
