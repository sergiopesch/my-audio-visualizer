import type { SceneId } from "../visualizer/types";
import { runExperiment } from "./experiments";

self.onmessage = ({ data }: MessageEvent<SceneId>) => {
  self.postMessage(runExperiment(data));
};
