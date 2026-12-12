import { SCENES, type SceneId } from "./types";
import type { Cue } from "./sequence";

export type Arrangement = { cues: readonly Cue[]; fade: number };
export type History = { past: Arrangement[]; present: Arrangement; future: Arrangement[] };
export type Action = { type: "undo" | "redo" } | { type: "edit" | "load"; value: Arrangement };

export function historyFor(present: Arrangement): History {
  return { past: [], present, future: [] };
}

export function revise(history: History, action: Action): History {
  const { past, present, future } = history;
  switch (action.type) {
    case "undo":
      if (!past.length) return history;
      return { past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] };
    case "redo":
      if (!future.length) return history;
      return { past: [...past, present], present: future[0], future: future.slice(1) };
    case "load":
      return historyFor(action.value);
    case "edit":
      if (action.value.cues === present.cues && action.value.fade === present.fade) return history;
      return { past: [...past.slice(-49), present], present: action.value, future: [] };
  }
}

export function activeCue(cues: readonly Cue[], time: number) {
  for (let i = cues.length - 1; i >= 0; i--) if (time >= cues[i].at) return i;
  return 0;
}

export function assignScene(cues: readonly Cue[], index: number, scene: SceneId): readonly Cue[] {
  if (!cues[index] || cues[index].scene === scene) return cues;
  return cues.map((cue, i) => i === index ? { ...cue, scene } : cue);
}

export function limits(cues: readonly Cue[], index: number, duration: number) {
  const start = cues[index - 1].at;
  const end = cues[index + 1]?.at ?? duration;
  const gap = Math.min(0.1, (end - start) / 3);
  // Preserve unusually short intervals imported from an existing score.
  return { min: Math.min(start + gap, cues[index].at), max: Math.max(end - gap, cues[index].at) };
}

export function moveCue(cues: readonly Cue[], index: number, time: number, duration: number) {
  if (index < 1 || index >= cues.length || !Number.isFinite(time)) return cues;
  const { min, max } = limits(cues, index, duration);
  const at = Math.min(max, Math.max(min, Math.round(time * 100) / 100));
  if (at === cues[index].at) return cues;
  return cues.map((cue, i) => i === index ? { ...cue, at } : cue);
}

export function splitCue(cues: readonly Cue[], time: number, duration: number): Cue | null {
  if (!cues.length || cues.length >= 60) return null;
  const index = activeCue(cues, time);
  const current = cues[index];
  const end = cues[index + 1]?.at ?? duration;
  if (end - current.at < 0.2) return null;
  // At a cut, split the selected block in half instead of creating a zero-length shot.
  const cut = time - current.at < 0.1 || end - time < 0.1 ? (current.at + end) / 2 : time;
  const next = SCENES.findIndex((scene) => scene.id === current.scene) + 1;
  return { at: Math.round(cut * 100) / 100, scene: SCENES[next % SCENES.length].id };
}
