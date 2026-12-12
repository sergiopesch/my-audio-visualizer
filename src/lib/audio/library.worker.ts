import { createLibraryTrackFile } from "./library-synth";

self.onmessage = ({ data }: MessageEvent<string>) => {
  self.postMessage(createLibraryTrackFile(data));
};
