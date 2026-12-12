import { createDemoTrackFile } from "./demo-track";

// Files are structured-cloneable. Only the finished WAV leaves this worker.
self.postMessage(createDemoTrackFile());
