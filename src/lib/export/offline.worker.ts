import {
  AudioSample, AudioSampleSource, canEncodeAudio, canEncodeVideo, Output,
  Quality, StreamTarget, type StreamTargetChunk, VideoSample, VideoSampleSource, WebMOutputFormat,
} from "mediabunny";
import { createOfflineReader } from "../audio/experiments";
import { SAMPLE_RATE } from "../audio/fixtures.mjs";
import { RHYTHM_SAMPLE_RATE_HZ } from "../audio/scientific-analysis";
import { createParticleRaster } from "../visualizer/particles";
import { settingsAt } from "../visualizer/sequence";
import { findAspect } from "../visualizer/types";
import type { RenderJob, RenderMessage } from "./offline";
import { createWebMStore, MAX_BYTES, PAGE_SIZE } from "./webm-store";

const FPS = 30;
const SAMPLES_PER_FRAME = SAMPLE_RATE / FPS;
const AUDIO_BITRATE = 192_000;

function send(message: RenderMessage) {
  self.postMessage(message);
}

async function render({ channels: [left, right], settings, cues }: RenderJob): Promise<Blob> {
  const duration = left.length / SAMPLE_RATE;
  if (!duration || duration > 600 || left.length !== right.length) {
    throw new Error("Choose audio with matching channels and a duration of up to ten minutes.");
  }
  const { width, height } = findAspect(settings.aspect);
  // Reserve space for the container and variable bitrate peaks on long tracks.
  const bitrate = Math.min(8_000_000, Math.floor(MAX_BYTES * 8 * 0.90 / duration) - AUDIO_BITRATE);
  const quality = new Quality({ bitrate });
  const audioQuality = new Quality({ bitrate: AUDIO_BITRATE });
  const options = { width, height, frameRate: FPS, quality, latencyMode: "quality" } as const;
  const [vp9, opus] = await Promise.all([
    canEncodeVideo("vp9", options),
    canEncodeAudio("opus", { sampleRate: SAMPLE_RATE, numberOfChannels: 2, quality: audioQuality }),
  ]);
  if (!opus || (!vp9 && !await canEncodeVideo("vp8", options))) {
    throw new Error("This browser needs VP9 or VP8 video and Opus audio encoding for frame export.");
  }

  const movie = createWebMStore();
  const target = new StreamTarget(new WritableStream<StreamTargetChunk>({ write: movie.write }), {
    chunked: true,
    chunkSize: PAGE_SIZE,
  });
  const output = new Output({ target, format: new WebMOutputFormat() });
  const video = new VideoSampleSource({ codec: vp9 ? "vp9" : "vp8", quality, latencyMode: "quality" });
  const audio = new AudioSampleSource({ codec: "opus", quality: audioQuality });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);

  // Reuse consumed left-channel storage for mono analysis. Copy each stereo
  // block first. The reader only ever looks back from the current video time.
  const read = createOfflineReader(left);
  const stereo = new Float32Array(2 * SAMPLES_PER_FRAME);
  const rasterize = createParticleRaster(width, height);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const count = Math.ceil(left.length / SAMPLES_PER_FRAME);
  let frame = read(0);
  let hop = 1;
  try {
    await output.start();
    for (let i = 0; i < count; i++) {
      const time = i / FPS;
      const start = i * SAMPLES_PER_FRAME;
      const end = Math.min(left.length, start + SAMPLES_PER_FRAME);
      const length = end - start;
      stereo.set(left.subarray(start, end));
      stereo.set(right.subarray(start, end), length);
      for (let j = start; j < end; j++) left[j] = (left[j] + right[j]) * 0.5;

      while (hop / RHYTHM_SAMPLE_RATE_HZ <= time) frame = read(hop++ / RHYTHM_SAMPLE_RATE_HZ);
      rasterize(pixels, frame, settingsAt(cues, time, settings), time);
      const picture = new VideoSample(pixels, {
        format: "RGBA", codedWidth: width, codedHeight: height, timestamp: time, duration: 1 / FPS,
      });
      const sound = new AudioSample({
        data: stereo.subarray(0, length * 2), format: "f32-planar", numberOfChannels: 2,
        sampleRate: SAMPLE_RATE, timestamp: start / SAMPLE_RATE,
      });
      try {
        // Respect encoder and writer backpressure before reusing either buffer.
        await Promise.all([video.add(picture), audio.add(sound)]);
      } finally {
        picture.close();
        sound.close();
      }
      if (i % 5 === 0) send({ progress: i / count });
    }
    await output.finalize();
    return movie.file();
  } catch (error) {
    if (output.state === "started") await output.cancel();
    throw error;
  }
}

self.onmessage = ({ data }: MessageEvent<RenderJob>) => {
  render(data).then(
    file => send({ file }),
    error => send({ error: error instanceof Error ? error.message : "Frame export failed." }),
  );
};
