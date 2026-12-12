import { createDemoTrackFile } from "./demo-track";

let pending: Promise<File> | undefined;

async function renderInWorker(): Promise<File> {
  const worker = new Worker(new URL("./demo-track.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<File>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<File>) => resolve(event.data);
      worker.onerror = (event) => {
        event.preventDefault();
        reject(event.error);
      };
      worker.onmessageerror = reject;
    });
  } finally {
    worker.terminate();
  }
}

/** Share in-flight renders and keep the finished file for subsequent plays. */
export function renderDemoTrack(): Promise<File> {
  pending ??= renderInWorker()
    // Some browser policies allow local playback but disable Web Workers.
    .catch(() => createDemoTrackFile())
    .catch((error) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
