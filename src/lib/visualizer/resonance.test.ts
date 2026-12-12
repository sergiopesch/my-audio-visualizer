import { describe, expect, it } from "vitest";
import type { FeatureFrame } from "@/lib/audio";
import { createOfflineReader } from "../audio/experiments";
import { SAMPLE_RATE } from "../audio/fixtures.mjs";
import { drawResonance } from "./resonance";
import { DEFAULT_VISUAL_SETTINGS } from "./types";

// Whole FFT bins keep RMS identical across these tones. Use the same
// analyser as offline export instead of supplying artificial band levels.
function tone(hz: number) {
  const pcm = Float32Array.from({ length: SAMPLE_RATE / 4 }, (_, i) =>
    0.35 * Math.sin(2 * Math.PI * hz * i / SAMPLE_RATE));
  return createOfflineReader(pcm)(0.25);
}

function measure(frame: FeatureFrame, time = 2, aspect = 2) {
  let energy = 0, spread = 0, left = 0, right = 0;
  drawResonance((x, y, diameter, light) => {
    if (!Number.isFinite(x + y + diameter + light) || diameter <= 0 || light < 0) {
      throw new Error("Invalid particle");
    }
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    energy += light;
    spread += light * (y - 0.5) ** 2;
    if (x < 0.1) left += light;
    if (x > 0.9) right += light;
  }, aspect, frame, { ...DEFAULT_VISUAL_SETTINGS, detail: 0 }, time);
  return { energy, height: energy ? Math.sqrt(spread / energy) : 0, left, right };
}

describe("Prism resonance", () => {
  it("goes dark on digital silence, even if smoothed bands linger", () => {
    expect(measure(tone(0)).energy).toBe(0);
    expect(measure({ ...tone(750), isSilent: true }).energy).toBe(0);
  });

  it("expands with bass and lights different wings for equal-RMS tones", () => {
    const low = measure(tone(93.75));
    const mid = measure(tone(750));
    const high = measure(tone(12_000));
    expect(low.height).toBeGreaterThan(mid.height);
    expect(low.left).toBeGreaterThan(high.left);
    expect(high.right).toBeGreaterThan(low.right);
  });

  it("responds to attacks and reproduces the same particles after a seek", () => {
    const frame = tone(750);
    const first = measure(frame);
    expect(measure({ ...frame, onsetStrength: 1 }).height).toBeGreaterThan(first.height);
    expect(measure(frame, 17)).not.toEqual(first);
    expect(measure(frame)).toEqual(first);
  });

  it.each([9 / 16, 1, 16 / 9, 2.5])("reaches both sides at aspect %f", (aspect) => {
    const { left, right } = measure(tone(187.5), 3, aspect);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);
  });
});
