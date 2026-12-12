import type { FeatureFrame } from "@/lib/audio";

export type BandLevels = [number, number, number];

/** Peak smoothed ERB magnitude in each region, displayed on a compressed scale. */
export function bandLevels(frame: FeatureFrame): BandLevels {
  const levels: BandLevels = [0, 0, 0];
  if (frame.isSilent) return levels;
  for (let i = 0; i < frame.bands.length; i++) {
    const hz = frame.bandCentersHz[i];
    const group = hz < 250 ? 0 : hz < 3000 ? 1 : 2;
    levels[group] = Math.max(levels[group], frame.bands[i]);
  }
  for (let i = 0; i < levels.length; i++) {
    // A digital magnitude range of -84 through -24 dB, without calibration.
    levels[i] = Math.min(1, Math.max(0, (Math.log10(levels[i]) + 4.2) / 3));
  }
  return levels;
}

// Light at each particle is dispersed along a ribbon of colors. The progression
// from bass to treble is an artistic convention. There is no unique conversion
// from frequency in the ear to wavelength in the eye.
const DEEP = [
  [22, 210, 255], [28, 100, 255], [93, 60, 255], [150, 67, 255],
  [227, 70, 248], [111, 61, 255], [37, 139, 255], [22, 210, 255],
];
const BRIGHT = [
  [21, 255, 225], [67, 176, 255], [232, 69, 215], [255, 100, 65],
  [255, 218, 91], [255, 109, 155], [87, 170, 255], [21, 255, 225],
];

/** One small circular lookup table drives both the GPU and software renderer. */
export function disperse(rgba: Uint8Array, frame: FeatureFrame, time: number) {
  const [, mid, high] = bandLevels(frame);
  const tilt = Math.max(0, Math.min(1, Math.log2(Math.max(120, frame.spectralCentroidHz) / 120) / 5));
  const warmth = Math.min(1, 0.57 * tilt * tilt + 0.3 * high * high + 0.13 * frame.onsetStrength);
  const phase = -0.12 + 0.10 * Math.sin(time * 0.41) + mid * 0.11 + high * 0.14;
  for (let i = 0; i < 256; i++) {
    const t = ((1 + phase + i / 256) % 1) * (DEEP.length - 1);
    const index = Math.floor(t);
    const u = t - index;
    const mix = u * u * (3 - 2 * u);
    for (let ch = 0; ch < 3; ch++) {
      const a = DEEP[index][ch] * (1 - mix) + DEEP[index + 1][ch] * mix;
      const b = BRIGHT[index][ch] * (1 - mix) + BRIGHT[index + 1][ch] * mix;
      rgba[i * 4 + ch] = Math.round(a * (1 - warmth) + b * warmth);
    }
    rgba[i * 4 + 3] = 255;
  }
}

/** Run after the original tone map and dissolve. Black stays black. */
export function tintParticles(
  pixels: Uint8ClampedArray, width: number, height: number, ramp: Uint8Array,
) {
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height - 0.5;
    const row = 2.7 * v * v - 0.55 * v;
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      if (pixels[i + 2] === 0) continue;
      const u = (x + 0.5) / width - 0.5;
      const light = pixels[i + 2] / 255;
      const white = pixels[i] * 0.76;
      const ix = (Math.floor((row + 5.4 * u * u + 2.9 * u * v + 0.26 * light) * 256) & 255) * 4;
      const dye = light - white / 255;
      pixels[i] = white + dye * ramp[ix];
      pixels[i + 1] = white + dye * ramp[ix + 1];
      pixels[i + 2] = white + dye * ramp[ix + 2];
    }
  }
}
