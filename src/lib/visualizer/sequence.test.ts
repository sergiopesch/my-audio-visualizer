import { describe, expect, it } from "vitest";
import { createDemoFeatureBus } from "../audio/feature-bus";
import { createParticleRaster } from "./particles";
import { BLUE_HOUR_CUES, sceneAt, sequenceForFile, settingsAt } from "./sequence";
import { DEFAULT_VISUAL_SETTINGS, type VisualSettings } from "./types";

describe("scene sequencing", () => {
  it("switches on Blue Hour's bar boundaries and follows seeks in either direction", () => {
    const at = (seconds: number) => sceneAt(BLUE_HOUR_CUES, seconds, "trace");
    expect([0, 9.999, 10, 20, 30, 35, 44.999, 45, 50].map(at)).toEqual([
      "field", "field", "orbit", "lattice", "trace", "contour", "contour", "field", "field",
    ]);
    expect([37, 12, 29, 0].map(at)).toEqual(["contour", "orbit", "lattice", "field"]);
  });

  it("moves imported cuts to nearby rises, ignoring distant attacks and falling edges", () => {
    // Two bins per second. Move the 12 s cut later and the 24 s cut earlier.
    const peaks = new Array<number>(120).fill(0);
    peaks[8] = 1;
    peaks[26] = 0.7;
    peaks[45] = 0.8;
    const cues = sequenceForFile(peaks, 60);
    expect(cues.map(({ at }) => at)).toEqual([0, 13, 22.5, 36, 48]);
    expect(sceneAt(cues, 12.9, "trace")).toBe("field");
    expect(sceneAt(cues, 13, "trace")).toBe("orbit");
  });

  it("spaces cuts evenly on a flat or sparse short file and preserves manual selection without audio", () => {
    for (const peaks of [new Array<number>(100).fill(0.5), [0, 1]]) {
      const cues = sequenceForFile(peaks, 2.5);
      expect(cues.map(({ at }) => at)).toEqual([0, 0.5, 1, 1.5, 2]);
      expect(new Set(cues.map(({ scene }) => scene)).size).toBe(5);
    }
    expect(sceneAt(sequenceForFile([], 0), 0, "orbit")).toBe("orbit");
  });

  it("keeps a dense half-hour track to 60 strictly ordered cues inside its duration", () => {
    const peaks = Array.from({ length: 1024 }, (_, index) => index % 3 === 0 ? 1 : 0);
    const cues = sequenceForFile(peaks, 1800);
    expect(cues).toHaveLength(60);
    expect(cues[0].at).toBe(0);
    expect(cues.every(({ at }, i) => at < 1800 && (!i || at > cues[i - 1].at))).toBe(true);
  });
});

describe("playhead-driven performance dissolves", () => {
  const base = DEFAULT_VISUAL_SETTINGS;
  const at = (seconds: number, settings = base) => settingsAt(BLUE_HOUR_CUES, seconds, settings);

  it("eases from the previous scene exactly at the cut, irrespective of seek order", () => {
    const middle = at(10.375);
    expect(middle).toMatchObject({ scene: "orbit", blendFrom: "field", blendProgress: 0.5 });
    expect(at(45.75, middle)).toEqual(base);
    expect(at(10, middle)).toMatchObject({ scene: "orbit", blendFrom: "field", blendProgress: 0 });
    expect(at(10.75, middle).blendFrom).toBeUndefined();
    expect(at(10.1875).blendProgress).toBeLessThan(0.25);
    expect(at(10.5625).blendProgress).toBeGreaterThan(0.75);
    expect(at(10.375, at(30.1))).toEqual(middle);
    expect(at(0, middle)).toEqual(base);
  });

  it("keeps scientific charts, disabled fades and repeated scenes as straight cuts", () => {
    const during = at(10.1);
    for (const settings of [{ ...during, presentation: "analysis" as const }, { ...during, transitionSeconds: 0 }]) {
      const cut = at(20.1, settings);
      expect(cut.scene).toBe("lattice");
      expect(cut.blendFrom).toBeUndefined();
      expect(cut.blendProgress).toBeUndefined();
    }
    const repeated = [{ at: 0, scene: "trace" }, { at: 1, scene: "trace" }] as const;
    expect(settingsAt(repeated, 1.1, during)).toEqual({ ...base, scene: "trace" });
    expect(settingsAt([], 2, during)).toEqual({ ...base, scene: "orbit" });
  });

  it("settles between short cues and skips superseded cuts at the same instant", () => {
    const cues = [
      { at: 0, scene: "field" }, { at: 0.5, scene: "trace" },
      { at: 0.5, scene: "orbit" }, { at: 0.75, scene: "contour" },
    ] as const;
    expect(settingsAt(cues, 0.5625, base)).toMatchObject({
      scene: "orbit", blendFrom: "field", blendProgress: 0.5,
    });
    expect(settingsAt(cues, 0.625, base).blendFrom).toBeUndefined();
    expect(settingsAt(cues, 0.8125, base)).toMatchObject({
      scene: "contour", blendFrom: "orbit", blendProgress: 0.5,
    });
    expect(settingsAt(cues, 0.875, base).blendFrom).toBeUndefined();
  });

  it("mixes rendered pixels after highlight compression and clears both exposures after a seek", () => {
    const frame = createDemoFeatureBus({ mode: "demo" }).update(0);
    const raster = createParticleRaster(240, 120);
    const render = (settings: VisualSettings) => {
      const pixels = new Uint8ClampedArray(240 * 120 * 4);
      raster(pixels, frame, settings, 10.375);
      return pixels;
    };
    const source = render(base);
    const destination = render({ ...base, scene: "orbit" });
    const middle = render(at(10.375));
    let maxError = 0;
    let changed = 0;
    for (let i = 0; i < middle.length; i++) {
      maxError = Math.max(maxError, Math.abs(middle[i] - (source[i] + destination[i]) / 2));
      if (Math.abs(source[i] - destination[i]) > 100) changed++;
    }
    expect(changed).toBeGreaterThan(100);
    expect(maxError).toBeLessThanOrEqual(1);
    expect(render(at(10)).every((value, i) => value === source[i])).toBe(true);
    expect(render(at(12)).every((value, i) => value === destination[i])).toBe(true);
  });
});
