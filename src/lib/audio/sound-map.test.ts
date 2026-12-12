import { describe, expect, it } from "vitest";
import { encodeScienceFixture, HEADER_SIZE, SAMPLE_RATE } from "./fixtures.mjs";
import { buildSoundMap } from "./sound-map";

function tone(hz: number, seconds: number, rate = SAMPLE_RATE) {
  const pcm = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(2 * Math.PI * hz * i / rate);
  return pcm;
}

function buffer(channels: Float32Array<ArrayBuffer>[], sampleRate = SAMPLE_RATE) {
  return {
    sampleRate,
    length: channels[0].length,
    numberOfChannels: channels.length,
    getChannelData: (index: number) => channels[index],
  };
}

describe("local sound map", () => {
  it("measures channel power before combining, with crossovers independent of device rate", async () => {
    const rate = 44_100;
    const bass = tone(65, 2, rate);
    const inverted = bass.map(x => -x);
    const antiphase = await buildSoundMap(buffer([bass, inverted], rate));
    expect(antiphase?.low).toBeGreaterThan(0.98);
    const quieter = tone(850, 2, rate).map(x => x / 2);
    const balance = await buildSoundMap(buffer([bass, quieter], rate));
    expect(balance?.low).toBeCloseTo(0.8, 2);
    expect(balance?.mid).toBeCloseTo(0.2, 2);
    expect(balance!.low + balance!.mid + balance!.high).toBeCloseTo(1, 10);
  });

  it("places cuts at unequal spectral changes and selects views from the new sound", async () => {
    const pcm = new Float32Array(27 * SAMPLE_RATE);
    pcm.set(tone(90, 7));
    pcm.set(tone(6_000, 11), 7 * SAMPLE_RATE);
    pcm.set(tone(800, 9), 18 * SAMPLE_RATE);
    const source = buffer([pcm]);
    const map = await buildSoundMap(source);
    expect(map?.cues).toEqual([
      { at: 0, scene: "field" },
      { at: 7, scene: "orbit" },
      { at: 18, scene: "trace" },
    ]);
    expect(await buildSoundMap(source)).toEqual(map);
  });

  it("responds to bursts, dynamics and a returning texture even after louder passages", async () => {
    const pcm = new Float32Array(40 * SAMPLE_RATE);
    const bright = tone(6_000, 8);
    const wav = encodeScienceFixture("pulses-120bpm-equivalent");
    const pulses = Float32Array.from(new Int16Array(wav, HEADER_SIZE), x => x / 32_768);
    const swell = tone(750, 8).map((x, i) => x * (0.5 + 0.45 * Math.sin(i * Math.PI / (2 * SAMPLE_RATE))));
    pcm.set(tone(90, 8));
    pcm.set(bright, 8 * SAMPLE_RATE);
    pcm.set(pulses, 16 * SAMPLE_RATE);
    pcm.set(swell, 24 * SAMPLE_RATE);
    pcm.set(bright, 32 * SAMPLE_RATE);
    const map = await buildSoundMap(buffer([pcm]));
    expect(map?.cues.map(cue => cue.scene)).toEqual(["field", "orbit", "lattice", "trace", "contour"]);
    expect(map?.high).toBeGreaterThan(0.5);
  });

  it("keeps a silent clip still and stops when a new source takes priority", async () => {
    const silence = buffer([new Float32Array(300)]);
    expect(await buildSoundMap(silence)).toEqual({
      low: 0, mid: 0, high: 0, cues: [{ at: 0, scene: "field" }],
    });
    expect(await buildSoundMap(silence, () => true)).toBeNull();
  });

  it("covers the end of a half-hour file and keeps every cue in range", async () => {
    const rate = 8_000;
    const pcm = new Float32Array(1800 * rate);
    const bass = tone(80, 30, rate);
    const bright = tone(3_700, 30, rate);
    for (let i = 0; i < 60; i++) pcm.set(i % 2 ? bright : bass, i * bass.length);
    const map = await buildSoundMap(buffer([pcm], rate));
    expect(map?.low).toBeCloseTo(0.5, 1);
    expect(map?.high).toBeCloseTo(0.5, 1);
    const cues = map!.cues;
    expect(cues[0].at).toBe(0);
    expect(cues.length).toBeLessThanOrEqual(60);
    expect(cues[cues.length - 1].at).toBeGreaterThan(1700);
    expect(cues.every(({ at }, i) => at < 1800 && (!i || at >= cues[i - 1].at + 6))).toBe(true);
  });
});
