import { describe, expect, it } from "vitest";
import { decodeScore, encodeScore, MAX_SCORE_BYTES, type Score } from "./score";
import { BLUE_HOUR_CUES, settingsAt } from "./sequence";
import { DEFAULT_VISUAL_SETTINGS } from "./types";

const score: Score = {
  duration: 50,
  settings: {
    ...DEFAULT_VISUAL_SETTINGS,
    aspect: "portrait",
    intensity: 0,
    sensitivity: 2.2,
    transitionSeconds: 2,
    highlightCompression: false,
  },
  cues: [...BLUE_HOUR_CUES],
};
const json = encodeScore(score);
const saved = JSON.parse(json);

describe("portable Performance scores", () => {
  it("preserves the edit, including the settings at a partially dissolved cut", () => {
    const restored = decodeScore(json, 50.024);
    expect(restored).toEqual(score);
    expect(settingsAt(restored.cues, 11, restored.settings)).toMatchObject({
      scene: "orbit", blendFrom: "field", blendProgress: 0.5, intensity: 0,
    });
  });

  it("keeps a manual scene manual and strips audio, identifiers and transient state", () => {
    const manual = {
      duration: 50,
      fileName: "private.wav",
      settings: { ...score.settings, scene: "trace" as const, blendFrom: "field" as const, blendProgress: 0.5 },
      cues: [],
    };
    const exported = encodeScore(manual);
    expect(exported).not.toMatch(/private|blendFrom|blendProgress/);
    const restored = decodeScore(exported, 50);
    expect(settingsAt(restored.cues, 30, restored.settings).scene).toBe("trace");
    const withExtras = {
      ...saved,
      audio: "private.wav",
      settings: { ...score.settings, blendFrom: "field", blendProgress: 0.25 },
      cues: score.cues.map((cue) => ({ ...cue, metadata: "private.wav" })),
    };
    expect(decodeScore(JSON.stringify(withExtras), 50)).toEqual(score);
  });

  it("does not accept arbitrary data, unknown versions or oversized imports", () => {
    for (const data of ["{", "null", "[]", "{}", json + " ".repeat(MAX_SCORE_BYTES),
      JSON.stringify({ ...saved, version: 2 }), JSON.stringify({ ...saved, format: "unknown" })]) {
      expect(() => decodeScore(data, 50)).toThrow(Error);
    }
  });

  it("allows small decoder offsets but never accepts a cue outside either clip", () => {
    expect(decodeScore(json, 49.95)).toEqual(score);
    for (const duration of [0, -1, 47.9, 50.051, NaN, Infinity]) {
      expect(() => decodeScore(json, duration)).toThrow(Error);
    }
    const late = encodeScore({ ...score, cues: [...score.cues, { at: 49.99, scene: "field" }] });
    expect(() => decodeScore(late, 49.98)).toThrow(/inside the track/);
  });

  it("requires ordered cue times starting at zero, bounded count and known scene IDs", () => {
    const decode = (cues: unknown) => decodeScore(JSON.stringify({ ...saved, cues }), 50);
    const cue = (at: unknown) => ({ at, scene: "field" });
    const limit = Array.from({ length: 60 }, (_, i) => cue(i / 2));
    expect(decode(limit).cues).toHaveLength(60);
    for (const invalid of [null, [null], [cue(1)], [cue(-1)], [cue(0), cue("12")],
      [cue(0), cue(0)], [cue(0), cue(10), cue(8)], [cue(0), cue(50)],
      [{ at: 0, scene: "unknown" }], [...limit, cue(40)]]) {
      expect(() => decode(invalid)).toThrow(Error);
    }
  });

  it("rejects unsafe settings before rendering or saving", () => {
    for (const invalid of [
      { presentation: "analysis" }, { scene: "constructor" }, { aspect: "giant" },
      { opticalSystem: "unknown" }, { intensity: "1" }, { intensity: -0.1 }, { detail: 1.1 },
      { bloom: null }, { sensitivity: 0.44 }, { sensitivity: 2.21 }, { seed: 0.5 },
      { transitionSeconds: 2.01 }, { highlightCompression: "true" },
    ]) {
      const data = JSON.stringify({ ...saved, settings: { ...score.settings, ...invalid } });
      expect(() => decodeScore(data, 50)).toThrow(Error);
    }
    expect(() => encodeScore({ ...score, settings: { ...score.settings, detail: Infinity } })).toThrow(/detail/);
    const overflow = json.replace(/"detail": [\d.]+/, '"detail": 1e999');
    expect(() => decodeScore(overflow, 50)).toThrow(/detail/);
  });
});
