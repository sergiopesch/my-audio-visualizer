import type { FeatureFrame } from "@/lib/audio";
import type { VisualSettings } from "./types";

/** Position in the unit viewport, diameter in design pixels, additive light. */
export type Plot = (x: number, y: number, diameter: number, light: number) => void;

const TAU = 2 * Math.PI;

// Repeatable flecks. Index by particle, never by frame, to prevent flicker.
function speck(index: number) {
  const mixed = Math.imul(index ^ 0x9e3779b9, 0x858ebca7);
  return (Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35) >>> 0) / 4294967296;
}

function orbit(plot: Plot, aspect: number, frame: FeatureFrame, settings: VisualSettings, time: number) {
  // A hypotrochoid with three loops per pitch class. Keep the sector
  // anchors fixed while light travels along the filament.
  const steps = 36 * (320 + Math.floor(280 * settings.detail));
  const scale = Math.min(1, aspect * 1.11);
  const focus = frame.chromaConcentration;
  const spin = 0.55 * Math.sin(time * 0.31) + 1.4 * focus;
  for (let i = 0; i < steps; i++) {
    const fraction = i / steps;
    const pitch = 12 * fraction;
    const bin = Math.floor(pitch);
    const mix = pitch - bin;
    const power = frame.chroma[bin] * (1 - mix) + frame.chroma[(bin + 1) % 12] * mix;
    const energy = Math.min(1, Math.sqrt(power * settings.sensitivity) * 1.8);
    const angle = fraction * TAU;
    const phase = angle * 36 + spin;
    const depth = Math.cos(phase);
    const turn = Math.sin(phase);
    const live = 0.5 + 0.5 * Math.sin(3 * angle + time * 0.59);
    const radius = 0.215 + 0.066 * energy + 0.008 * live;
    const width = 0.095 + 0.036 * energy + 0.012 * live;
    const radial = radius + width * depth;
    const across = width * turn;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const x = 0.5 + (dx * radial + dy * across) * scale / aspect;
    const y = 0.545 + (dy * radial - dx * across) * scale;
    const light = (0.38 + energy + live * 0.22) * (0.85 + 0.38 * turn);
    plot(x, y, 2.85, light);
    if (i % 3 === 0) plot(x, y, 18, light * 0.08);
    if (i % 4 === 0) {
      const drift = speck(i) - 0.5;
      const driftRadius = drift * drift * drift * (0.56 + 0.52 * energy) * scale;
      plot(x + dx * driftRadius / aspect, y + dy * driftRadius, 1.8 + speck(i + 1) * 2.4, light * 0.76);
    }
  }
}

function trace(plot: Plot, aspect: number, frame: FeatureFrame, settings: VisualSettings, time: number) {
  // Superpose a smooth, level-driven bundle and a bright thread modulated
  // directly by the ordered extrema of the latest waveform.
  const strands = 9 + Math.floor(9 * settings.detail);
  const steps = Math.round(Math.max(1120, Math.min(1440, aspect * 690)));
  const gain = Math.min(1, Math.sqrt(frame.rms * 3 * settings.sensitivity));
  const spread = 0.044 + Math.min(1, frame.peak * settings.sensitivity * 2) * 0.11;
  const frequency = TAU * (1.5 + Math.min(0.5, aspect / 3) + Math.min(0.44, frame.zeroCrossingRate));
  const drift = time * 0.58;
  let lastY = 0;
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const index = x * (frame.waveform.length - 1);
    const bin = Math.floor(index);
    const mix = index - bin;
    const sample = frame.waveform[bin] * (1 - mix) + (frame.waveform[bin + 1] ?? 0) * mix;
    const amplitude = Math.sin(x * Math.PI) * (0.09 + gain * 0.12) + 0.036;
    const center = 0.55 + amplitude * Math.sin(x * frequency + drift) * 0.62;
    const phase = x * TAU * 1.58 - drift * 1.5;
    const twist = spread * Math.sin(x * TAU * 1.38 - drift * 0.83);
    for (let j = 0; j <= strands; j++) {
      const z = j / strands;
      const wave = Math.sin(phase + z * 3.4 + x * z * 4);
      const y = center + twist * (z - 0.5) + amplitude * 0.72 * wave;
      const brightness = (0.25 + 0.72 * z) * (0.78 + 0.3 * gain);
      plot(x, y, 2.4, brightness);
      if (j === strands || j === 0) {
        plot(x, y, 3, 0.85);
        if (i % 3 === 0) plot(x, y, 20, 0.095);
      }
    }
    const y = center - 0.075 * Math.tanh(sample * settings.sensitivity * 2.3);
    // Bridge steep slopes, particularly the alternating extrema of a high tone.
    if (i > 0) {
      const slices = Math.min(10, Math.ceil(Math.abs(y - lastY) * 320));
      for (let k = 1; k < slices; k++) {
        plot((i - 1 + k / slices) / steps, lastY + (y - lastY) * k / slices, 3, 0.94);
      }
    }
    lastY = y;
    plot(x, y, 3.7, 1.25);
    plot(x, y, 14, 0.1);
    const dust = speck(i) - 0.5;
    plot(x, y + dust * dust * dust * 0.8, 2, 0.7);
  }
}

function lattice(plot: Plot, aspect: number, frame: FeatureFrame, settings: VisualSettings, time: number) {
  // Three planes of beads. A transient raises the middle of the curtain;
  // a travelling crest only emerges when the onset history supports a pulse.
  const columns = Math.round(Math.min(55, Math.max(13, aspect * (12 + 7 * settings.detail))));
  const strike = Math.min(1, frame.onsetStrength * settings.sensitivity);
  const evidence = frame.periodicityEvidence;
  const phase = frame.pulsePhase * TAU;
  // Only supported pulse candidates drive the lateral wave. Faster candidates
  // pack the wavefronts closer without changing the number of columns.
  const spacing = 2 + Math.min(2, frame.periodicityBpm / 120);
  const drift = time * 0.48;
  for (let z = 2; z >= 0; z--) {
    const depth = 1 / (1 + z * 0.43);
    for (let i = 0; i < columns; i++) {
      const x = (i + 0.5 + z * 0.33) / columns;
      const position = x * TAU;
      const pulse = 0.5 + 0.5 * Math.cos(Math.abs(x - 0.5) * spacing * TAU - phase);
      const fold = Math.cos(position * 2.1 + z + drift);
      const envelope = (0.65 + 0.35 * Math.sin(position * 3.4 - drift)) * speck(i + 9 * z);
      const length = 0.15 + envelope * 0.15 + 0.059 * strike + 0.05 * pulse * evidence;
      const center = 0.56 + 0.062 * fold;
      const energy = (0.62 + 0.38 * envelope + 0.6 * pulse * evidence + strike * 0.33) * depth * depth;
      const crest = 0.09 + strike * 0.35 + 0.49 * pulse * evidence;
      const rise = strike * (0.4 + 0.6 * envelope) + pulse ** 3 * evidence;
      for (let row = -28; row <= 28; row++) {
        const offset = row / 28;
        const y = center + offset * length * depth;
        const focus = 1 - offset * offset;
        const size = (2.4 + focus * (2.85 + 0.75 * strike)) * depth;
        const light = (0.43 + focus * focus * 1.45) * energy;
        plot(x, y, size, light);
        plot(x, y, size * 4.8, light * 0.072);
        if (z === 0) {
          // Twin bands of light split out from each attack. Offset the dust
          // around their leading edges to give a sense of depth at the crest.
          const distance = Math.abs(offset) - crest;
          const flare = rise / (1 + distance * distance * 170);
          if (flare > 0.035) {
            plot(x, y, size * 1.12, flare * 1.7);
            plot(x, y, size * 6, flare * 0.17);
          }
          const driftX = (speck(57 * i + row) - 0.5) * (0.035 + strike * 0.038);
          plot(x + driftX * (1 + flare), y + offset * 0.03, size * 0.46, light * 0.66 + flare);
        }
      }
    }
  }
}

function atlas(plot: Plot, frame: FeatureFrame, settings: VisualSettings, time: number) {
  // Unroll the circular matrix in both dimensions. Stretch the available
  // history to the stage rather than inventing values for unobserved time.
  const count = frame.selfSimilarityCount;
  const size = frame.selfSimilaritySize;
  const start = (frame.selfSimilarityHead - count + 1 + size) % size;
  const rows = 36 + Math.floor(28 * settings.detail);
  const columns = 64;
  const movement = time * 0.37;
  const contrast = 9 / settings.sensitivity;
  for (let row = 0; row < rows; row++) {
    const position = (row + 0.5) / rows;
    const y = 0.18 + position * 0.77;
    const falloff = Math.min(1, position * 10, (1 - position) * 10);
    const v = (start + Math.floor(row * count / rows)) % size;
    const drift = 0.018 * Math.sin(row * 0.5 + movement);
    const phase = (speck(row) - 0.5) * 0.063 + drift;
    let previous = 0;
    for (let col = 0; col < columns; col++) {
      const u = (start + Math.floor(col * count / columns)) % size;
      const similarity = count ? frame.selfSimilarity[v * size + u] : 0;
      const value = Math.pow(similarity, contrast);
      const salt = speck(row * columns + col);
      const shimmer = 0.5 + 0.5 * Math.sin(col * 0.35 + row * 0.16 - movement * 3);
      const x = (col + 0.5) / columns + phase;
      const width = 0.004 + 0.015 * value * salt;
      const light = (0.11 + value * (0.21 + shimmer)) * (0.13 + salt * 1.25) * falloff;
      const dot = 2.4 + value * (1.6 + frame.recurrence * 1.3);
      // Edges come from changes in similarity across the row. Separate them
      // from the base scanline to reveal fine contours within bright regions.
      const edge = col === 0 ? 0 : value - previous;
      previous = value;
      const relief = y - 0.014 * value * frame.recurrence;
      for (let i = 0; i < 8; i++) {
        plot(x + (i / 8 - 0.44) * width, relief, dot, light);
      }
      plot(x, relief, dot * 5, light * 0.16);
      if (Math.abs(edge) > 0.045) {
        const tip = x - Math.sign(edge) * width * 0.44;
        const glint = Math.abs(edge) * falloff;
        plot(tip, relief, 4.2, 2.6 * glint);
        plot(tip, relief, 19, 0.29 * glint);
        plot(tip, relief - edge * 0.022, 2.3, glint);
      }
    }
  }
}

export function drawSculpture(
  plot: Plot,
  aspect: number,
  frame: FeatureFrame,
  settings: VisualSettings,
  time: number,
): void {
  switch (settings.scene) {
    case "orbit": return orbit(plot, aspect, frame, settings, time);
    case "trace": return trace(plot, aspect, frame, settings, time);
    case "lattice": return lattice(plot, aspect, frame, settings, time);
    case "contour": return atlas(plot, frame, settings, time);
  }
}
