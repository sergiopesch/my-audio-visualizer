import type { FeatureFrame } from "@/lib/audio";
import type { VisualSettings } from "./types";
import type { Plot } from "./sculptures";
import { cos, sin } from "./wave-table";

const { exp, sqrt } = Math;

// Each column uses the same cross-section. Recalculate only when the detail
// control changes, rather than repeating powers and cosines for every point.
let sectionRows = 0;
const section = new Float64Array(114 * 4);
function prepareSection(rows: number) {
  if (sectionRows === rows) return;
  sectionRows = rows;
  for (let i = 0; i < rows; i++) {
    const v = i / (rows - 1);
    const angle = v * Math.PI;
    const z = Math.cos(angle);
    section[i * 4] = v;
    section[i * 4 + 1] = angle;
    section[i * 4 + 2] = z;
    section[i * 4 + 3] = z ** 12;
  }
}

// A transverse fold runs along each ribbon. Orthographic projection packs
// points together at turning edges, so the brightest ridges emerge naturally.
export function drawField(
  plot: Plot,
  aspect: number,
  frame: FeatureFrame,
  settings: VisualSettings,
  time: number,
) {
  const columns = Math.round((206 + 308 * settings.detail) * Math.min(1, sqrt(aspect * 0.57)));
  const rows = Math.round(53 + settings.detail * 61);
  prepareSection(rows);
  const phase = time * 0.42;
  const travel = sin(phase * 0.68) * 0.042;
  const tilt = sin(phase * 0.91) * 0.028;
  const shape = Math.min(1, aspect / 1.35);
  const center = 0.565 + (1 - shape) * 0.035;
  const height = 0.7 + shape * 0.3;
  const bands = frame.bands;
  let seed = settings.seed;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let column = 0; column < columns; column++) {
    const u = column / (columns - 1) * 1.14 - 0.07;
    const x = u + travel;
    const index = Math.max(0, Math.min(bands.length - 1, u * (bands.length - 1)));
    const band = Math.floor(index);
    const f = index - band;
    const mix = f * f * (3 - 2 * f);
    const power = bands[band] * (1 - mix) + (bands[band + 1] ?? 0) * mix;
    const amount = Math.tanh(sqrt(power) * 5 * settings.sensitivity);
    const crest = exp(-((x - 0.71) ** 2) * 53);
    const valley = exp(-((x - 0.31) ** 2) * 38);
    const slope = 0.07 * sin(7.3 * x - 0.53) + valley * 0.084 - crest * 0.144 + tilt;
    const swell = 0.17 + 0.034 * cos(10 * x + phase) + amount * 0.072;
    const ripple = sin(26 * u + 2 * phase);
    const twist = 5.8 * x + sin(10 * x - phase) + phase * 0.85;
    const current = 17 * x + 1.6 * phase;
    const lift = -amount * (0.09 + crest * 0.094);
    const top = 0.49 - 0.19 * exp(-(Math.max(0, u) ** 2) * 14);
    for (let row = 0; row < rows; row++) {
      const v = section[row * 4];
      const p = section[row * 4 + 1];
      const z = section[row * 4 + 2];
      const fold = sin(twist + 6.4 * v);
      const wave = slope + swell * z + 0.073 * fold
        + 0.045 * sin(current + v * 9 + fold)
        + 0.022 * cos(37 * x - v * 14.2 + phase + ripple)
        + 0.009 * sin(66 * x + 9 * v - phase) + lift * (0.5 - 0.5 * z);
      const y = center + height * (wave < 0
        ? top * Math.tanh(wave / top) : 0.46 * Math.tanh(wave / 0.4));
      const px = u + 0.036 * sin(p + twist * 0.55) + 0.011 * cos(v * 11 + current);
      const edge = section[row * 4 + 3];
      const gleam = 0.5 + 0.5 * sin(current - v * 11 + 3 * fold);
      const opacity = 0.27 + 0.4 * gleam + 0.54 * edge + 0.55 * amount;
      const size = 1.65 + 0.7 * edge + 0.64 * gleam + 0.59 * amount;
      plot(px, y, size, opacity);
      if (row % 5 === 0) plot(px, y, 12 + 5 * gleam, opacity * 0.094);
      // A fine second fold intersects the main ribbon, pulling the midpoint
      // into an illuminated filament whose height responds to its band.
      if (row % 3 === 0) {
        const sheet = 0.14 * sin(7.3 * x - 0.52 + v * 1.13) + 0.084 * z
          + 0.048 * sin(current + 5 * v + phase) + 0.033 * sin(31 * x + v * 5 - phase)
          + 0.022 * sin(52 * x - v * 8 + phase);
        const y2 = center + height * (sheet - 0.043 * amount);
        plot(px, y2, 2.28, 0.34 + edge * 0.66);
        if (row % 9 === 0) plot(px, y2, 12, 0.038);
      }
      // Spray stays attached to the sheet. Its offsets are seeded by position,
      // never by frame number, so holding a frame also freezes the fine detail.
      if (random() < 0.265) {
        const spread = random() ** 2;
        const dust = random();
        const offset = (0.04 + 0.12 * edge + amount * 0.09) * spread;
        plot(px + (random() - 0.5) * 0.04,
          y + offset * (z + 0.72 * sin(current * 2 + phase + dust * 8)),
          1.65 + 2.38 * (dust * dust) ** 2, (0.45 + dust * 1.05) * (1 - 0.4 * spread));
      }
    }
  }
}
