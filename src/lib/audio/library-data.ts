import type { SceneId } from "../visualizer/types";

interface LibraryTrack {
  id: string;
  title: string;
  focus: string;
  description: string;
  bpm: number;
  duration: number;
  energy: 1 | 2 | 3 | 4 | 5;
  scene: SceneId;
}

export const LIBRARY = [
  {
    id: "undertow", title: "Undertow", focus: "Sub bass",
    description: "A 35 Hz swell rises under a drifting pair of higher tones.",
    bpm: 60, duration: 24, energy: 1, scene: "field",
  },
  {
    id: "ember", title: "Ember", focus: "Bowed strings",
    description: "Listen for the 110 Hz cello and the same A two octaves above.",
    bpm: 72, duration: 80 / 3, energy: 2, scene: "orbit",
  },
  {
    id: "afterimage", title: "Afterimage", focus: "Electric keys",
    description: "A 587 Hz piano note marks a returning phrase, softer the second time.",
    bpm: 90, duration: 80 / 3, energy: 3, scene: "contour",
  },
  {
    id: "switchyard", title: "Switchyard", focus: "Breakbeat",
    description: "A kick sweeps down to 55 Hz beneath a shifting snare and hi-hat pattern.",
    bpm: 144, duration: 80 / 3, energy: 5, scene: "lattice",
  },
  {
    id: "icefall", title: "Icefall", focus: "Glass bells",
    description: "Follow a trail of 880 Hz bells and their 3,520 Hz shimmer across the stereo field.",
    bpm: 96, duration: 25, energy: 2, scene: "trace",
  },
] as const satisfies readonly LibraryTrack[];

export type LibraryId = typeof LIBRARY[number]["id"];
