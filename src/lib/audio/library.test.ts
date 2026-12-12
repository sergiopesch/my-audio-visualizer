import { describe, expect, it } from "vitest";
import { createOfflineReader } from "./experiments";
import { LIBRARY } from "./library";
import { createLibraryTrackFile } from "./library-synth";

const rate = 48_000;

// Single-frequency projection of a phrase, independent of the studio FFT.
function amplitude(mono: Float32Array, hz: number, start: number, duration: number) {
  const offset = Math.round(start * rate);
  const size = Math.round(duration * rate);
  let real = 0;
  let imag = 0;
  for (let i = 0; i < size; i++) {
    const phase = 2 * Math.PI * hz * i / rate;
    real += mono[offset + i] * Math.cos(phase);
    imag += mono[offset + i] * Math.sin(phase);
  }
  return 2 * Math.hypot(real, imag) / size;
}

describe("local music library", () => {
  it.each(LIBRARY)("renders $title with its advertised sound and stereo headroom", async (track) => {
    const file = createLibraryTrackFile(track.id);
    const wav = new DataView(await file.arrayBuffer());
    const frames = Math.round(track.duration * rate);
    expect(file.name).toBe(track.title + ".wav");
    expect(file.type).toBe("audio/wav");
    expect(wav.getUint16(20, true)).toBe(1);
    expect(wav.getUint16(22, true)).toBe(2);
    expect(wav.getUint32(24, true)).toBe(rate);
    expect(wav.getUint16(34, true)).toBe(16);
    expect(wav.getUint32(40, true)).toBe(frames * 4);
    expect(wav.byteLength).toBe(44 + frames * 4);
    expect(wav.getInt32(44)).toBe(0);
    expect(wav.getInt32(wav.byteLength - 4)).toBe(0);

    let energy = 0;
    let side = 0;
    let peak = 0;
    const mono = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const l = wav.getInt16(44 + i * 4, true) / 32768;
      const r = wav.getInt16(46 + i * 4, true) / 32768;
      mono[i] = (l + r) / 2;
      energy += (l * l + r * r) / 2;
      side += ((l - r) / 2) ** 2;
      peak = Math.max(peak, Math.abs(l), Math.abs(r));
    }
    const rms = Math.sqrt(energy / frames);
    expect(rms).toBeGreaterThan(0.06);
    expect(rms).toBeLessThan(0.2);
    expect(peak).toBeLessThan(0.86);
    expect(side / energy).toBeGreaterThan(0.01);
    expect(side / energy).toBeLessThan(0.25);

    // Sample the spectral envelope across the entire piece. These snapshots
    // compare timbres only, independent of the time-based rhythm tracker.
    const read = createOfflineReader(mono);
    let total = 0;
    let count = 0;
    for (let t = 0.1; t < track.duration; t += 0.1) {
      total += read(t).spectralCentroidHz;
      count++;
    }
    const centroid = total / count;
    const crest = peak / rms;
    switch (track.id) {
      case "undertow":
        expect(amplitude(mono, 34.65, 0.5, 2)).toBeGreaterThan(0.16);
        expect(centroid).toBeLessThan(160);
        expect(crest).toBeLessThan(3.5);
        break;
      case "ember":
        expect(amplitude(mono, 110, 0.2, 0.8)).toBeGreaterThan(0.1);
        expect(amplitude(mono, 440, 0.2, 0.8)).toBeGreaterThan(0.06);
        expect(centroid).toBeGreaterThan(320);
        expect(centroid).toBeLessThan(660);
        break;
      case "afterimage": {
        const opening = amplitude(mono, 587.33, 0.012, 0.28);
        const reprise = amplitude(mono, 587.33, 8 * 60 / track.bpm + 0.012, 0.28);
        expect(opening).toBeGreaterThan(0.17);
        expect(reprise / opening).toBeCloseTo(0.62, 1);
        expect(centroid).toBeGreaterThan(720);
        expect(centroid).toBeLessThan(1250);
        break;
      }
      case "switchyard":
        expect(amplitude(mono, 55, 0.055, 0.075)).toBeGreaterThan(0.07);
        expect(centroid).toBeGreaterThan(3500);
        expect(crest).toBeGreaterThan(4);
        break;
      case "icefall":
        expect(amplitude(mono, 880, 0.01, 0.18)).toBeGreaterThan(0.12);
        expect(amplitude(mono, 3520, 0.01, 0.18)).toBeGreaterThan(0.03);
        expect(centroid).toBeGreaterThan(1350);
        expect(centroid).toBeLessThan(2300);
        expect(crest).toBeGreaterThan(5.5);
        break;
    }
  });
});
