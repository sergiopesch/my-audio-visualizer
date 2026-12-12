// Fixed-step Performance export. Node 24 can run the studio's TypeScript
// directly once we resolve its extensionless relative imports.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  constants, copyFileSync, existsSync, mkdirSync, mkdtempSync,
  readFileSync, realpathSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { finished } from "node:stream/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    input: { type: "string" },
    track: { type: "string" },
    prism: { type: "boolean" },
    output: { type: "string" },
    frame: { type: "string" },
    score: { type: "string" },
  },
});
const sizes = new Map([
  ["landscape", [1600, 900]],
  ["square", [1080, 1080]],
  ["portrait", [900, 1600]],
]);
if (values.frame !== undefined && !sizes.has(values.frame)) {
  throw new Error("Use --frame landscape, square or portrait.");
}
if (values.input !== undefined && values.track !== undefined) throw new Error("Choose either --input or --track.");
const source = values.input === undefined ? null : realpathSync(values.input);
if (source && !statSync(source).isFile()) throw new Error("Choose a local audio file.");
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const relative = specifier.startsWith("./") || specifier.startsWith("../");
    const name = relative && !extname(specifier) ? specifier + ".ts" : specifier;
    const result = next(name, context);
    return name.endsWith(".ts") ? { ...result, format: "module-typescript" } : result;
  },
});
const { createDemoTrackFile } = await import("../src/lib/audio/demo-track.ts");
const { createLibraryTrackFile } = await import("../src/lib/audio/library-synth.ts");
const { LIBRARY } = await import("../src/lib/audio/library-data.ts");
const { buildSoundMap } = await import("../src/lib/audio/sound-map.ts");
const { createOfflineReader } = await import("../src/lib/audio/experiments.ts");
const { SAMPLE_RATE } = await import("../src/lib/audio/fixtures.mjs");
const { RHYTHM_SAMPLE_RATE_HZ } = await import("../src/lib/audio/scientific-analysis.ts");
const { createParticleRaster } = await import("../src/lib/visualizer/particles.ts");
const { DEFAULT_VISUAL_SETTINGS } = await import("../src/lib/visualizer/types.ts");
const { BLUE_HOUR_CUES, sequenceForFile, settingsAt } = await import("../src/lib/visualizer/sequence.ts");
const { decodeScore, MAX_SCORE_BYTES } = await import("../src/lib/visualizer/score.ts");
hooks.deregister();

const track = LIBRARY.find(({ id }) => id === values.track);
if (values.track !== undefined && !track) {
  throw new Error("Use --track with " + LIBRARY.map(({ id }) => id).join(", ") + ".");
}
const stem = track?.title ?? (source ? "performance" : "Blue-Hour");
const output = resolve(values.output ?? "output/" + stem + ".mp4");
if (extname(output).toLowerCase() !== ".mp4") throw new Error("Use an .mp4 output path.");
if (existsSync(output)) throw new Error("Output already exists. Choose a new --output path.");

const fps = 30;
const maxSeconds = 600;

function loadScore(path, duration) {
  if (path === undefined) return null;
  const file = statSync(path);
  if (!file.isFile() || file.size > MAX_SCORE_BYTES) {
    throw new Error("Choose a local AV/01 score no larger than 64 KB.");
  }
  return decodeScore(readFileSync(path, "utf8"), duration);
}

function overview(samples) {
  const peaks = new Array(Math.min(samples.length, 1024)).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor(i * peaks.length / samples.length);
    peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
  }
  const max = Math.max(...peaks) || 1;
  return peaks.map((value) => value / max);
}

async function writeFrames(stream, pcm, duration, score, aspect) {
  const [width, height] = sizes.get(aspect);
  const map = source && values.prism && !score ? await buildSoundMap({
    numberOfChannels: 1, sampleRate: SAMPLE_RATE, length: pcm.length, getChannelData: () => pcm,
  }) : null;
  const cues = score?.cues ?? map?.cues ?? (track ? [] : source ? sequenceForFile(overview(pcm), duration) : BLUE_HOUR_CUES);
  const read = createOfflineReader(pcm);
  const rasterize = createParticleRaster(width, height);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const bytes = Buffer.from(pixels.buffer);
  const base = score
    ? { ...score.settings, aspect }
    : { ...DEFAULT_VISUAL_SETTINGS, aspect, highlightCompression: false };
  if (!score && track) base.scene = track.scene;
  if (values.prism || (!score && track)) base.prism = true;
  let frame = read(0);
  let hop = 1;
  for (let i = 0; i < Math.ceil(duration * fps); i++) {
    const time = i / fps;
    while (hop / RHYTHM_SAMPLE_RATE_HZ <= time) frame = read(hop++ / RHYTHM_SAMPLE_RATE_HZ);
    const settings = settingsAt(cues, time, base);
    const presented = score ? settings : {
      ...settings,
      intensity: 0.81 * Math.min(1, time * 3, (duration - time) * 1.3),
    };
    rasterize(pixels, frame, presented, time);
    if (i % (fps * 5) === 0) console.log(time + "s", settings.scene);
    // Wait for the pipe to consume the buffer before drawing into it again.
    // Backpressure alone does not guarantee that a write has finished.
    await new Promise((resolve, reject) => {
      stream.write(bytes, error => error ? reject(error) : resolve());
    });
  }
  stream.end();
}

const scratch = mkdtempSync(join(tmpdir(), "av01-"));
try {
  const audio = source ?? join(scratch, "Blue Hour.wav");
  if (!source) {
    const file = track ? createLibraryTrackFile(track.id) : createDemoTrackFile();
    writeFileSync(audio, new Uint8Array(await file.arrayBuffer()));
  }

  const input = ["-protocol_whitelist", "file", "-i", audio];
  const raw = execFileSync("ffmpeg", [
    "-v", "error", ...input, "-map", "0:a:0", "-t", String(maxSeconds + 1),
    "-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "f32le", "-",
  ], { maxBuffer: (maxSeconds + 2) * SAMPLE_RATE * 4 });
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const duration = pcm.length / SAMPLE_RATE;
  if (duration <= 0 || duration > maxSeconds) throw new Error("Use audio up to ten minutes long.");
  const score = loadScore(values.score, duration);
  const aspect = values.frame ?? score?.settings.aspect ?? DEFAULT_VISUAL_SETTINGS.aspect;
  const [width, height] = sizes.get(aspect);
  const movie = join(scratch, "film.mp4");
  const encoder = spawn("ffmpeg", [
    "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", width + "x" + height,
    "-r", String(fps), "-i", "pipe:0", ...input, "-map", "0:v:0", "-map", "1:a:0",
    "-map_metadata", "-1", "-map_chapters", "-1", "-c:v", "libx264", "-preset", "veryfast",
    "-crf", "15", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2", "-b:a", "224k",
    "-movflags", "+faststart", "-threads", "3", movie,
  ], { stdio: ["pipe", "ignore", "inherit"] });
  try {
    const [[code]] = await Promise.all([
      once(encoder, "close"),
      finished(encoder.stdin),
      writeFrames(encoder.stdin, pcm, duration, score, aspect),
    ]);
    if (code !== 0) throw new Error("FFmpeg could not finish the film.");
  } finally {
    if (encoder.exitCode === null && !encoder.signalCode) encoder.kill();
  }
  mkdirSync(dirname(output), { recursive: true });
  copyFileSync(movie, output, constants.COPYFILE_EXCL);
  console.log("Saved", output);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
