import type { FeatureFrame } from "@/lib/audio";
import type { Plot } from "./sculptures";
import type { VisualSettings } from "./types";
import { cos, sin } from "./wave-table";

const TAU = Math.PI * 2;

/** Performance interpretation only. Bass expands the shell, mids deepen
 * its lobes, and high bands excite fine wrinkles and the surrounding dust. */
export function drawResonance(
  plot: Plot,
  aspect: number,
  frame: FeatureFrame,
  settings: VisualSettings,
  time: number,
): void {
  if (frame.isSilent || frame.rms <= 0) return;
  const { bands, bandCentersHz } = frame;
  let bass = 0, body = 0, air = 0;
  for (let i = 0; i < bands.length; i++) {
    const hz = bandCentersHz[i];
    if (hz < 250) bass += bands[i];
    else if (hz < 3_000) body += bands[i];
    else air += bands[i];
  }
  // Soft limits let quiet details move independently of loud bass hits.
  const gain = settings.sensitivity;
  bass = bass / (bass + 0.026 / gain);
  body = body / (body + 0.023 / gain);
  air = air / (air + 0.0024 / gain);
  const attack = Math.min(1, frame.onsetStrength * gain);
  const level = Math.min(1, Math.sqrt(frame.rms * gain * 8));
  const phase = time * 0.42;
  const center = 0.506 + 0.033 * Math.max(0, Math.min(1, 1.62 - aspect));
  const radius = Math.min(1, aspect * 1.01) * (0.348 + 0.061 * bass + 0.011 * attack);
  const radiusX = radius / aspect;
  const lobes = 0.072 + 0.042 * body;
  const folds = 0.031 + 0.015 * attack;
  const wrinkles = 0.005 + 0.014 * air;
  const columns = Math.round(282 + 158 * settings.detail);
  const rows = Math.round(50 + 48 * settings.detail);
  // Repeat the same dust offsets when a frame is held, sought or exported.
  let seed = settings.seed;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // An annular shell. Waves travel along the equator while standing waves
  // deform the cross section. Their folded edges concentrate light.
  for (let column = 0; column < columns; column++) {
    const theta = TAU * column / columns;
    const x = sin(theta);
    const y = cos(theta);
    const roll = 2 * theta + 0.46 * phase;
    const tide = 4 * theta + phase + 0.54 * cos(6 * theta - phase);
    const ripple = 6 * theta - 1.25 * phase + 1.12 * sin(2 * theta + phase);
    const twist = 0.36 * sin(4 * theta + phase);
    let priorRadius = 0;
    // Start one sample early to measure the change in radius across the seam.
    for (let i = -1; i < rows; i++) {
      const v = i * TAU / rows;
      const a = v + twist + 0.53 * phase;
      const z = sin(a);
      const swell = cos(a);
      const curl = sin(2 * a + tide);
      const fold = sin(3 * a - ripple + curl);
      const flutter = cos(6 * a + roll + fold);
      const r = 0.681 + 0.291 * swell + lobes * curl + folds * fold + wrinkles * flutter;
      const focus = Math.max(0, 1 - Math.abs(r - priorRadius) * rows * 1.21);
      priorRadius = r;
      if (i < 0) continue;
      const turn = 0.045 * curl - 0.021 * fold + 0.059 * sin(a + roll);
      const px = 0.5 + (x * r + y * turn) * radiusX;
      const py = center + (y * r - x * turn) * radius;
      const gleam = 0.5 + 0.5 * cos(roll + a * 2 - fold);
      const energy = level * (0.91 + 0.5 * z) * (0.56 + 0.78 * gleam) * (r * 1.065 + 0.63 * focus);
      plot(px, py, 2.16 + 0.72 * gleam + 0.46 * z + focus * 0.58, energy);
      if (i % 5 === 0) {
        plot(px, py, 17, energy * (0.122 + 0.141 * focus));
        const r2 = 0.357 + 0.047 * curl + (0.033 + 0.012 * body) * fold - 0.138 * swell;
        plot(0.5 + (x * r2 - y * turn) * radiusX, center + (y * r2 + x * turn) * radius,
          2.41 + 0.46 * z, energy * 0.45);
      }
      if (random() < 0.051) {
        const drift = random() - 0.28;
        const spark = random();
        const offset = drift * drift * (0.04 + 0.09 * attack + 0.08 * air);
        plot(px + x * offset / aspect, py + y * offset, 1.54 + 2 * spark * spark,
          level * (0.3 + 0.67 * spark) * (1 - drift * 0.7));
      }
    }
  }

  // Front and back of the membrane open out at the sides. Map the full
  // ERB spectrum left to right so individual bands can lift nearby strands.
  const steps = Math.max(2, Math.round((358 + settings.detail * 168) * Math.min(1, aspect * 0.74)));
  const strands = 21 + Math.round(settings.detail * 16);
  for (let i = 0; i < steps; i++) {
    const u = i / (steps - 1) * 2.16 - 1.08;
    const horizontal = 0.5 + 0.5 * u;
    const index = Math.min(1, Math.max(0, horizontal)) * (bands.length - 1);
    const band = Math.floor(index);
    const f = index - band;
    const a = bands[band];
    const power = a + ((bands[band + 1] ?? a) - a) * f * f * (3 - 2 * f);
    const amount = power / (power + 0.0025 / gain);
    const distance = Math.abs(u) * aspect * 0.5 / radius;
    const visibility = Math.min(1, Math.max(0, (distance - 0.55) * 2));
    const twist = u * 9 - phase * 1.4 + 0.91 * sin(u * 5 + phase);
    const breadth = (0.108 + attack * 0.017 + air * 0.01 + amount * 0.014)
      * Math.min(1.11, distance * 0.76);
    const baseline = center + 0.025 * sin(u * 10 + phase);
    for (let j = 0; j < strands; j++) {
      const v = j / (strands - 1);
      const angle = twist + v * TAU;
      if (visibility > 0) {
        const fold = sin(angle + 0.33 * sin(angle + u * 4));
        const bow = -cos(v * Math.PI) + 0.53 * fold
          + 0.36 * sin(u * 15 - phase + v * 7 + fold);
        const x = horizontal + 0.024 * sin(angle - phase);
        const y = baseline + breadth * bow;
        const light = level * visibility * (0.63 + 0.43 * cos(angle));
        plot(x, y, 2.85, light * 1.24);
        if (j % 6 === 0) plot(x, y, 13, light * 0.18);
      }

      const px = horizontal - 0.011 * cos(angle * 0.5 + u * 4);
      const py = center + (0.072 + 0.016 * amount) * sin(twist + 4.8 * v)
        + 0.036 * cos(u * 17 - phase * 1.4 - 4.1 * v) + 0.021 * cos(27 * u + v * 7 + phase);
      const gleam = level * (0.54 + 0.18 * amount + 0.37 * cos(u * 14 + v * 5 - phase));
      plot(px, py, 2.95, gleam * 2.11);
      if (j % 5 === 0) plot(px, py, 14, gleam * 0.34);
    }
  }
}
