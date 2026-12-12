// The folds evaluate hundreds of thousands of phases per frame. Linear
// interpolation at 4096 samples per turn has < 3e-7 absolute sine error.
const PHASE_SCALE = 4096 / (2 * Math.PI);
const waveTable = Float64Array.from({ length: 4097 }, (_, i) => Math.sin(i / PHASE_SCALE));

export function sin(radians: number) {
  const offset = radians * PHASE_SCALE;
  const index = Math.floor(offset);
  const lane = index & 4095;
  return waveTable[lane] + (offset - index) * (waveTable[lane + 1] - waveTable[lane]);
}

export function cos(radians: number) {
  return sin(radians + Math.PI / 2);
}
