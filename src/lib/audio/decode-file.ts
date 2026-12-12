const EXPORT_SAMPLE_RATE = 48_000;

/**
 * Decode at the encoder's clock, independent of the live audio device. The
 * offline context's single frame is unused: decodeAudioData returns the whole
 * recording, resampled by the browser. Both planes can be transferred to a worker.
 */
export async function decodeStereo(file: File): Promise<[Float32Array, Float32Array]> {
  if (typeof OfflineAudioContext === "undefined") {
    throw new Error("This browser cannot decode audio for offline export.");
  }
  const decoder = new OfflineAudioContext(2, 1, EXPORT_SAMPLE_RATE);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer());
  const { length, numberOfChannels: channels } = audio;
  if (length === 0 || channels === 0) {
    throw new Error("The selected file has no audio samples.");
  }

  const left = audio.getChannelData(0);
  if (channels === 1) return [left, left.slice()];
  const second = audio.getChannelData(1);
  const right = left.buffer === second.buffer ? second.slice() : second;
  if (channels === 2) return [left, right];

  // AudioBuffer exposes channel order, but no speaker mask. Assume conventional
  // L/R, center (except quad), LFE (5.1+), then surround pairs. Fold a lone
  // rear center equally into both sides and leave LFE out of the stereo mix.
  // Normalize the weights to keep coincident full-scale channels in range.
  let weight = 1;
  const mix = (l: number, r: number, gain: number) => {
    const sourceLeft = audio.getChannelData(l);
    const sourceRight = audio.getChannelData(r);
    for (let i = 0; i < length; i++) {
      left[i] += gain * sourceLeft[i];
      right[i] += gain * sourceRight[i];
    }
    weight += gain;
  };
  if (channels !== 4) mix(2, 2, Math.SQRT1_2);
  let start = channels === 4 ? 2 : channels >= 6 ? 4 : 3;
  if ((channels - start) % 2 !== 0) {
    mix(start, start, 0.5);
    start++;
  }
  for (let i = start; i < channels; i += 2) {
    mix(i, i + 1, channels === 4 ? 1 : Math.SQRT1_2);
  }
  for (let i = 0; i < length; i++) {
    left[i] /= weight;
    right[i] /= weight;
  }
  return [left, right];
}
