import { afterEach, expect, it, vi } from "vitest";
import { decodeStereo } from "./decode-file";

function decode(...planes: Float32Array[]) {
  vi.stubGlobal("OfflineAudioContext", class {
    constructor(channels: number, length: number, rate: number) {
      expect([channels, length, rate]).toEqual([2, 1, 48_000]);
    }
    async decodeAudioData() {
      return {
        length: planes[0].length,
        numberOfChannels: planes.length,
        getChannelData: (index: number) => planes[index],
      };
    }
  });
  return decodeStereo(new File(["audio"], "track.wav"));
}

afterEach(() => { vi.unstubAllGlobals(); });

it("retains the full mono recording in two independently transferable channels", async () => {
  const mono = new Float32Array(48_001);
  mono[48_000] = 0.5;
  const stereo = await decode(mono);
  const transferred = structuredClone(stereo, { transfer: stereo.map((plane) => plane.buffer) });
  for (const plane of transferred) {
    expect(plane).toHaveLength(48_001);
    expect(plane.at(-1)).toBe(0.5);
  }
  expect(transferred[0].buffer).not.toBe(transferred[1].buffer);
});

it("separates stereo planes backed by a shared buffer without swapping channels", async () => {
  const samples = new Float32Array([1, 0.5, -1, -0.5]);
  const [left, right] = await decode(samples.subarray(0, 2), samples.subarray(2));
  expect(Array.from(left)).toEqual([1, 0.5]);
  expect(Array.from(right)).toEqual([-1, -0.5]);
  expect(left.buffer).not.toBe(right.buffer);
});

it("folds 5.1 center into both channels, omits LFE and normalizes full-scale peaks", async () => {
  const [left, right] = await decode(
    new Float32Array([0, 0, 1]), new Float32Array([0, 0, 1]),
    new Float32Array([1, 0, 1]), new Float32Array([0, 1, 1]),
    new Float32Array([0, 0, 1]), new Float32Array([0, 0, 1]),
  );
  expect(left[0]).toBeGreaterThan(0);
  expect(left[1]).toBe(0);
  expect(left[2]).toBeCloseTo(1);
  expect(right).toEqual(left);
});

it("rejects empty recordings", async () => {
  await expect(decode(new Float32Array(0))).rejects.toThrow(/no audio samples/);
});
