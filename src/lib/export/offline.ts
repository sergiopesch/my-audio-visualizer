import type { Cue } from "../visualizer/sequence";
import type { VisualSettings } from "../visualizer/types";

export interface RenderJob {
  channels: [Float32Array, Float32Array];
  settings: VisualSettings;
  cues: readonly Cue[];
}

export type RenderMessage = { progress: number } | { file: Blob } | { error: string };

interface RenderOptions extends RenderJob {
  signal: AbortSignal;
  onProgress: (ratio: number) => void;
}

/** The worker checks actual codec support at the selected output dimensions. */
export function canRenderOffline(): boolean {
  return typeof Worker !== "undefined"
    && typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"
    && typeof AudioEncoder !== "undefined" && typeof AudioData !== "undefined";
}

/**
 * Takes ownership of the 48 kHz channel buffers. Transfer them once to avoid
 * duplicating up to ten minutes of stereo PCM on the main thread.
 */
export async function renderOffline({ signal, onProgress, ...job }: RenderOptions): Promise<Blob> {
  signal.throwIfAborted();
  if (!canRenderOffline()) {
    throw new Error("Frame export requires a browser with WebCodecs audio and video encoding.");
  }
  const worker = new Worker(new URL("./offline.worker.ts", import.meta.url), { type: "module" });
  let abort: (() => void) | undefined;
  try {
    return await new Promise<Blob>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      worker.onerror = (event) => {
        event.preventDefault();
        reject(new Error(event.message || "The frame export worker could not start."));
      };
      worker.onmessageerror = () => reject(new Error("The browser could not receive the rendered file."));
      worker.onmessage = ({ data }: MessageEvent<RenderMessage>) => {
        if ("error" in data) return reject(new Error(data.error));
        try {
          onProgress("file" in data ? 1 : data.progress);
          if ("file" in data) resolve(data.file);
        } catch (error) {
          reject(error);
        }
      };
      // A mono file can supply the same channel for both sides.
      const buffers = new Set(job.channels.map(channel => channel.buffer));
      worker.postMessage(job, [...buffers].filter(buffer => buffer instanceof ArrayBuffer));
    });
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}
