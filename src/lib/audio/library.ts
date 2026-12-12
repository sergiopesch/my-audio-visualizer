import { LIBRARY } from "./library-data";

export { LIBRARY };

async function synthesize(id: string): Promise<File> {
  const worker = new Worker(new URL("./library.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<File>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<File>) => resolve(data);
      worker.onerror = (event) => {
        event.preventDefault();
        reject(event.error);
      };
      worker.onmessageerror = reject;
      worker.postMessage(id);
    });
  } finally {
    worker.terminate();
  }
}

// Only synthesize a track when selected. The five completed files together
// occupy less than 25 MiB and can be replayed without launching another worker.
const cache = new Map<string, Promise<File>>();

export function renderLibraryTrack(id: string): Promise<File> {
  if (!LIBRARY.some(track => track.id === id)) return Promise.reject(new Error("Unknown library track."));
  const cached = cache.get(id);
  if (cached) return cached;
  const file = synthesize(id)
    .catch(async () => {
      const { createLibraryTrackFile } = await import("./library-synth");
      return createLibraryTrackFile(id);
    })
    .catch((error) => {
      cache.delete(id);
      throw error;
    });
  cache.set(id, file);
  return file;
}
