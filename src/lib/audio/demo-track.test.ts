import { beforeAll, describe, expect, it } from "vitest";
import { createDemoTrackFile, DEMO_DURATION_SECONDS, demoPeaks } from "./demo-track";

describe("Blue Hour", () => {
  let file: File;
  let wav: DataView;

  beforeAll(async () => {
    file = createDemoTrackFile();
    wav = new DataView(await file.arrayBuffer());
  });

  it("is a stereo PCM16 file with an aligned repeat boundary", () => {
    expect(file.name).toBe("Blue Hour.wav");
    expect(file.type).toBe("audio/wav");
    const rate = wav.getUint32(24, true);
    const bytes = rate * DEMO_DURATION_SECONDS * 4;
    expect(rate).toBe(32_000);
    expect(wav.getUint16(20, true)).toBe(1);
    expect(wav.getUint16(22, true)).toBe(2);
    expect(wav.getUint16(34, true)).toBe(16);
    expect(wav.getUint32(40, true)).toBe(bytes);
    expect(wav.byteLength).toBe(44 + bytes);
    expect(wav.getInt32(44)).toBe(0);
    expect(wav.getInt32(wav.byteLength - 4)).toBe(0);
  });

  it("shows the actual track envelope and preserves headroom across both channels", () => {
    const overview = demoPeaks();
    const peaks = new Uint16Array(overview.length);
    const frames = (wav.byteLength - 44) / 4;
    let mid = 0;
    let side = 0;
    for (let frame = 0; frame < frames; frame++) {
      const left = wav.getInt16(44 + frame * 4, true);
      const right = wav.getInt16(46 + frame * 4, true);
      const i = Math.floor(frame * overview.length / frames);
      peaks[i] = Math.max(peaks[i], Math.abs(left), Math.abs(right));
      mid += (left + right) ** 2;
      side += (left - right) ** 2;
    }
    const maximum = Math.max(...peaks);
    expect(maximum).toBeGreaterThan(16_384);
    expect(maximum).toBeLessThan(30_000);
    // Stereo detail with enough common energy to drive the mono analyser.
    expect(side / mid).toBeGreaterThan(0.01);
    expect(side / mid).toBeLessThan(0.25);
    expect(Array.from(overview, v => Math.round(100 * v))).toEqual(
      Array.from(peaks, v => Math.round(100 * v / maximum)),
    );
  });
});
