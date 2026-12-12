import { describe, expect, it } from "vitest";
import { createOfflineReader } from "../audio/experiments";
import { SAMPLE_RATE } from "../audio/fixtures.mjs";
import { bandLevels, disperse, tintParticles } from "./prism";
import { createParticleRaster } from "./particles";
import { decodeScore, encodeScore } from "./score";
import { DEFAULT_VISUAL_SETTINGS } from "./types";

function tone(hz: number) {
  const pcm = Float32Array.from({ length: SAMPLE_RATE / 4 }, (_, i) =>
    0.1 * Math.sin(2 * Math.PI * hz * i / SAMPLE_RATE));
  return createOfflineReader(pcm)(0.25);
}

describe("Prism performance", () => {
  it("separates the three live meters by ERB center frequency at equal input levels", () => {
    [93.75, 750, 6_000].forEach((hz, i) => {
      const levels = bandLevels(tone(hz));
      expect(levels.indexOf(Math.max(...levels))).toBe(i);
      expect(levels[i]).toBeGreaterThan(0.45);
    });
    expect(bandLevels(tone(0))).toEqual([0, 0, 0]);
  });

  it("changes the color distribution with the signal and preserves black and alpha", () => {
    const ramp = new Uint8Array(1024);
    const meanRed = (hz: number) => {
      disperse(ramp, tone(hz), 1);
      return ramp.filter((_, i) => i % 4 === 0).reduce((a, b) => a + b) / 256;
    };
    expect(meanRed(6000)).toBeGreaterThan(meanRed(93.75));
    const pixels = new Uint8ClampedArray([0, 0, 0, 255, 0, 140, 255, 255]);
    tintParticles(pixels, 2, 1, ramp);
    expect(Array.from(pixels.subarray(0, 4))).toEqual([0, 0, 0, 255]);
    expect(pixels[4]).toBeGreaterThan(0);
    expect(pixels[7]).toBe(255);
  });

  it("reproduces Prism after a score round trip and preserves legacy scores", () => {
    const frame = tone(180);
    const raster = createParticleRaster(192, 108);
    const score = { cues: [], duration: 7, settings: { ...DEFAULT_VISUAL_SETTINGS, prism: true } };
    const render = (prism?: boolean) => {
      const pixels = new Uint8ClampedArray(192 * 108 * 4);
      raster(pixels, frame, { ...score.settings, prism }, 2);
      return pixels;
    };
    const first = render(true);
    const restored = decodeScore(encodeScore(score), 7);
    expect(first).not.toEqual(render(false));
    expect(render(restored.settings.prism)).toEqual(first);
    expect(encodeScore({ ...score, settings: DEFAULT_VISUAL_SETTINGS })).not.toContain("prism");
    expect(() => decodeScore(encodeScore(score).replace('"prism": true', '"prism": 42'), 7)).toThrow(/Prism/);
  });
});
