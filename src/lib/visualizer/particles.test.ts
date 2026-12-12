import { describe, expect, it } from "vitest";
import { createDemoFeatureBus } from "../audio/feature-bus";
import { createParticleRaster } from "./particles";
import { DEFAULT_VISUAL_SETTINGS } from "./types";

describe("software particle raster", () => {
  const width = 251, height = 127;
  const length = width * height * 4;
  const frame = createDemoFeatureBus({ mode: "demo" }).update(200);
  const settings = { ...DEFAULT_VISUAL_SETTINGS, detail: 0, prism: true };

  it.each([4, 5])("clears opaque frames without writing outside a view at byte %i", (offset) => {
    const render = createParticleRaster(width, height);
    const storage = new Uint8ClampedArray(length + offset + 1).fill(123);
    const pixels = storage.subarray(offset, offset + length);
    render(pixels, frame, settings, 1);
    expect(pixels.some((v, i) => i % 4 !== 3 && v > 0)).toBe(true);
    expect(pixels.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);

    render(pixels, { ...frame, isSilent: true }, settings, 2);
    expect(pixels.every((v, i) => v === (i % 4 === 3 ? 255 : 0))).toBe(true);
    expect(storage[offset - 1]).toBe(123);
    expect(storage[offset + length]).toBe(123);
  });

  it("drops both previous exposures on a blackout and redraws after it", () => {
    const render = createParticleRaster(width, height);
    const pixels = new Uint8ClampedArray(length);
    const blend = { ...settings, blendFrom: "trace" as const, blendProgress: 0.35 };
    render(pixels, frame, blend, 1);
    const first = pixels.slice();
    render(pixels, frame, { ...blend, intensity: 0 }, 1);
    expect(pixels.every((v, i) => v === (i % 4 === 3 ? 255 : 0))).toBe(true);
    render(pixels, frame, blend, 1);
    expect(pixels.every((v, i) => v === first[i])).toBe(true);
  });
});
