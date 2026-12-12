import { createOfflineReader } from "./experiments";
import { SAMPLE_RATE } from "./fixtures.mjs";
import { RHYTHM_SAMPLE_RATE_HZ } from "./scientific-analysis";

let pcm: Float32Array | undefined;

self.onmessage = ({ data }: MessageEvent<[Float32Array, Float32Array] | number>) => {
  if (typeof data !== "number") {
    const [left, right] = data;
    for (let i = 0; i < left.length; i++) left[i] = (left[i] + right[i]) * 0.5;
    pcm = left;
    return;
  }
  if (!pcm) return;

  // Each seek gets a fresh history. Start on a whole second to align the 8 Hz
  // recurrence and 4 Hz rhythm updates with the exporter's 50 Hz analysis clock.
  const end = Math.min(data, pcm.length / SAMPLE_RATE);
  const start = Math.max(0, Math.floor(end) - 8);
  const read = createOfflineReader(pcm);
  let frame = read(start);
  for (let hop = start * RHYTHM_SAMPLE_RATE_HZ + 1; hop / RHYTHM_SAMPLE_RATE_HZ <= end; hop++) {
    frame = read(hop / RHYTHM_SAMPLE_RATE_HZ);
  }
  self.postMessage({ time: data, frame });
};
