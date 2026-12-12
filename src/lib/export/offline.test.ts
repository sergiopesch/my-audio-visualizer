import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_VISUAL_SETTINGS } from "../visualizer/types";
import { renderOffline, type RenderJob, type RenderMessage } from "./offline";

function beginRender() {
  const controller = new AbortController();
  const progress = vi.fn();
  const terminate = vi.fn();
  let send: (data: RenderMessage) => void;
  class Encoder {
    onmessage?: (event: { data: RenderMessage }) => void;
    terminate = terminate;
    postMessage(job: RenderJob, transfer: ArrayBuffer[]) {
      send = (data) => this.onmessage?.({ data });
      // A real worker transfer detaches the caller's buffer and rejects a
      // duplicate entry when mono audio supplies both sides of a stereo pair.
      structuredClone(job, { transfer });
    }
  }
  vi.stubGlobal("Worker", Encoder);
  for (const api of ["AudioEncoder", "AudioData", "VideoEncoder", "VideoFrame"]) vi.stubGlobal(api, class {});
  const mono = new Float32Array(48_000);
  const result = renderOffline({
    channels: [mono, mono], cues: [], settings: DEFAULT_VISUAL_SETTINGS,
    signal: controller.signal, onProgress: progress,
  });
  return {
    controller, progress, mono, result, terminate,
    emit(data: RenderMessage) { send(data); },
  };
}

afterEach(() => vi.unstubAllGlobals());

it("transfers a mono source once and terminates the worker when the user cancels", async () => {
  const job = beginRender();
  expect(job.mono.byteLength).toBe(0);
  job.emit({ progress: 0.25 });
  job.controller.abort();
  await expect(job.result).rejects.toMatchObject({ name: "AbortError" });
  expect(job.progress).toHaveBeenCalledExactlyOnceWith(0.25);
  expect(job.terminate).toHaveBeenCalledOnce();
});

it("releases the worker on codec failure without reporting successful completion", async () => {
  const job = beginRender();
  job.emit({ error: "Unavailable encoder" });
  await expect(job.result).rejects.toThrow(/Unavailable encoder/);
  expect(job.progress).not.toHaveBeenCalled();
  expect(job.terminate).toHaveBeenCalledOnce();
});
