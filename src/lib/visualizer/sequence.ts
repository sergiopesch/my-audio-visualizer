import type { SceneId, VisualSettings } from "./types";

export interface Cue {
  at: number;
  scene: SceneId;
}

// Blue Hour is 20 bars at 96 BPM. Enter the lattice with the second chorus,
// pull back to the scope for the breakdown, then reprise the opening field.
export const BLUE_HOUR_CUES: readonly Cue[] = [
  { at: 0, scene: "field" },
  { at: 10, scene: "orbit" },
  { at: 20, scene: "lattice" },
  { at: 30, scene: "trace" },
  { at: 35, scene: "contour" },
  { at: 45, scene: "field" },
];

function cueIndexAt(cues: readonly Cue[], seconds: number): number {
  for (let i = cues.length - 1; i >= 0; i--) {
    if (seconds >= cues[i].at) return i;
  }
  return -1;
}

export function sceneAt(cues: readonly Cue[], seconds: number, fallback: SceneId): SceneId {
  return cues[cueIndexAt(cues, seconds)]?.scene ?? fallback;
}

// Resolve both sides from media time alone. Scrubbing, frame export and
// playback all see the same dissolve, even on the first frame after a seek.
export function settingsAt(
  cues: readonly Cue[],
  seconds: number,
  settings: VisualSettings,
): VisualSettings {
  const index = cueIndexAt(cues, seconds);
  const current = cues[index];
  const scene = current?.scene ?? settings.scene;
  if (index > 0 && settings.presentation === "performance" && settings.transitionSeconds > 0) {
    // Simultaneous cuts collapse to the last cue at that time.
    let previousIndex = index - 1;
    while (previousIndex >= 0 && cues[previousIndex].at === current.at) previousIndex--;
    const previous = cues[previousIndex];
    if (previous && previous.scene !== scene) {
      // Reserve at least half of short cues for the new scene. At the end
      // of the sequence use the preceding interval as the available scale.
      const span = cues[index + 1] ? cues[index + 1].at - current.at : current.at - previous.at;
      const duration = Math.min(settings.transitionSeconds, span * 0.5);
      const progress = (seconds - current.at) / duration;
      if (progress < 1) {
        return {
          ...settings,
          scene,
          blendFrom: previous.scene,
          blendProgress: progress * progress * (3 - 2 * progress),
        };
      }
    }
  }
  if (scene === settings.scene && settings.blendFrom === undefined && settings.blendProgress === undefined) {
    return settings;
  }
  return { ...settings, scene, blendFrom: undefined, blendProgress: undefined };
}

// Scan near evenly spaced cuts for a local jump in the decoded peak envelope.
// The overview is coarse by design. This makes no beat or phrase inference.
export function sequenceForFile(peaks: readonly number[], duration: number): Cue[] {
  if (duration <= 0) return [];
  const sections = Math.min(60, Math.max(5, Math.round(duration / 12)));
  const cues: Cue[] = [];
  const step = peaks.length / sections;
  for (let i = 0; i < sections; i++) {
    let at = duration * i / sections;
    const target = i * step;
    let best = 0.04;
    if (i > 0 && step >= 3) {
      const radius = step * 0.28;
      for (let j = Math.ceil(target - radius); j <= Math.floor(target + radius); j++) {
        const rise = peaks[j] - peaks[j - 1];
        const score = rise * (1 - 0.55 * Math.abs(j - target) / radius);
        if (score > best) {
          at = duration * j / peaks.length;
          best = score;
        }
      }
    }
    cues.push({ at, scene: BLUE_HOUR_CUES[i % 5].scene });
  }
  return cues;
}
