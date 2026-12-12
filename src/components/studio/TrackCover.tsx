"use client";

import { memo, useEffect, useRef } from "react";

// The covers are illustrations, independent of the live signal and its palette.
// Work in an 80 × 64 space with the origin at the centre of each sleeve.
type Artwork = (x: number) => (y: number) => [number, number, number];
const { abs, exp, sin, cos, hypot } = Math;

function glow(distance: number, radius: number) {
  const t = distance / radius;
  return 1 / (1 + t * t);
}

const peaks = [29, -8, 14, -4, 6, -2, 3, -1, 1, 0];
const blueHour: Artwork = (x) => {
  const d = abs(x);
  const t = d / 5;
  const i = Math.floor(t);
  const slope = peaks[i + 1] - peaks[i];
  const ridge = peaks[i] + slope * (t - i);
  const edge = hypot(1, slope / 5);
  return (y) => {
    const offset = y - 2.5;
    const pulse = glow((offset + ridge) / edge, 0.46) + 0.24 * glow((offset - ridge) / edge, 0.33);
    const beam = glow(offset, 0.66);
    const aura = glow(offset, 5) * (1 - 0.53 * d / 40) + glow(abs(offset) - abs(ridge), 4) * 0.3;
    return [100 * beam + 51 * pulse, 5 + 215 * pulse + 136 * beam + 96 * aura, 21 + 255 * pulse + 285 * aura];
  };
};

const undertow: Artwork = (x) => (y) => {
  const angle = Math.atan2(y, x);
  const r = hypot(x, y) - 23;
  const edge = r + 0.28 * sin(5 * angle) + 0.21 * cos(9 * angle);
  const core = glow(edge, 0.77);
  let halo = glow(edge, 4);
  for (let i = 0; i < 7; i++) {
    const drift = (2.7 + 0.5 * i) * sin(angle * (3 + i % 4) + i * 2.4);
    halo += 0.25 * glow(edge + drift - 2.8, 0.42);
  }
  const mix = (y + 32) / 64;
  return [5 + 175 * core + (36 + 105 * mix) * halo, 3 + 188 * core + (98 - 84 * mix) * halo, 16 + 282 * halo];
};

const ember: Artwork = (x) => {
  const strings = Array.from({ length: 10 }, (_, i) => ({
    height: (i < 2 ? 27 : 9 + i % 5) * sin(x / (28 + i) + i * 3.5) + cos(i * 1.7) * 5,
    heat: 0.54 + 0.42 * sin(x / 16 + i),
  }));
  return (y) => {
    let light = 0;
    let heat = 0;
    for (const string of strings) {
      const d = y - string.height;
      light += glow(d, 0.36) + 0.1 * glow(d, 3.5);
      heat += glow(d, 0.74) * string.heat;
    }
    return [13 + 206 * light, 5 + 78 * heat + 9 * light, 10 + 13 * light];
  };
};

const afterimage: Artwork = (x) => {
  const u = x / 40;
  const mix = (u + 1) / 2;
  const strands = Array.from({ length: 17 }, (_, i) => {
    const v = i / 8 - 1;
    return 24 * v * sin(2.04 * u + 0.16 * v) + 4 * cos(4 * u + 2 * v);
  });
  return (y) => {
    let light = 0;
    for (const strand of strands) light += glow(y + strand, 0.33);
    const bloom = glow(y, 9) * glow(x, 22);
    return [
      6 + 245 * light * (1 - mix) + 62 * bloom,
      3 + 156 * light * mix + 16 * bloom,
      14 + 247 * light + 80 * bloom,
    ];
  };
};

const spikes = [31, 17, 26, 13, 22, 10, 13, 6, 10, 6, 3];
const switchyard: Artwork = (x) => {
  const index = Math.round(abs(x) / 4);
  const length = spikes[index];
  const dx = abs(x) - index * 4;
  const tip = glow(dx, 0.4);
  return (y) => {
    const bar = tip * Math.max(0, 1 - abs(y) / length) ** 1.5;
    const light = 2.45 * bar + glow(y, 0.62) + 0.12 * glow(y, 6) + 0.16 * glow(dx, 1.8) * glow(y, length / 2);
    return [9 + 330 * light, 6 + 184 * light, 4 + 41 * light];
  };
};

const icefall: Artwork = (x) => (y) => {
  const streak = x + y + 4 * sin(x / 6) + 1.6 * cos(y / 2.6);
  const ripple = sin(0.52 * streak + sin(x * 0.35 + y * 0.2)) + 0.4 * cos(x + 0.31 * y);
  const texture = sin(x * 146 + y * 349) * 43578;
  const grain = texture - Math.floor(texture);
  const dust = 0.38 + 0.95 * grain + 3 * grain ** 16;
  const cloud = glow(streak + ripple * 2, 10) + 0.31 * glow(abs(streak) + ripple * 4 - 27, 4);
  const haze = (0.65 + 0.36 * ripple) * cloud * dust;
  const core = 155 * glow(streak, 5) * exp(-x * x / 360);
  const mix = 0.5 + 0.5 * Math.tanh(streak / 6);
  return [6 + core + (44 + 272 * mix) * haze, 6 + core + (209 - 158 * mix) * haze, 13 + core + 256 * haze];
};

const covers = new Map<string, Artwork>([
  ["blueHour", blueHour],
  ["undertow", undertow],
  ["ember", ember],
  ["afterimage", afterimage],
  ["switchyard", switchyard],
  ["icefall", icefall],
]);
const prints = new Map<Artwork, ImageData>();

function printCover(artwork: Artwork) {
  const cached = prints.get(artwork);
  if (cached) return cached;
  const image = new ImageData(220, 176);
  // Sample by column to reuse each string's position for the entire scan.
  for (let column = 0; column < image.width; column++) {
    const sample = artwork(((column + 0.5) / image.width - 0.5) * 80);
    for (let row = 0; row < image.height; row++) {
      const [r, g, b] = sample(((row + 0.5) / image.height - 0.5) * 64);
      const offset = 4 * (row * image.width + column);
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  prints.set(artwork, image);
  return image;
}

export const TrackCover = memo(function TrackCover({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    ctx?.putImageData(printCover(covers.get(id) ?? blueHour), 0, 0);
  }, [id]);
  return <canvas ref={ref} aria-hidden="true" width={220} height={176} />;
});
