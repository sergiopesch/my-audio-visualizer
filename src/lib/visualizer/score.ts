import type { Cue } from "./sequence";
import { ASPECTS, SCENES, type SceneId, type VisualSettings } from "./types";

export interface Score {
  duration: number;
  settings: VisualSettings;
  cues: Cue[];
}

export const MAX_SCORE_BYTES = 64 * 1024;
const FORMAT = "av01-score";
const VERSION = 1;
// Decoders may disagree by a frame or two of compressed audio.
const DURATION_TOLERANCE = 0.05;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The score is incomplete. Choose a JSON score saved by AV/01.");
  }
  return value as Record<string, unknown>;
}

function numberIn(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`The score’s ${name} must be between ${min} and ${max}.`);
  }
  return value;
}

function scene(value: unknown): SceneId {
  const match = SCENES.find(({ id }) => id === value);
  if (!match) throw new Error("The score includes an unknown scene.");
  return match.id;
}

// Rebuild each object explicitly in both directions. Never save a track name,
// audio payload, or the renderer's in-progress blend state.
function settingsForScore(value: unknown): VisualSettings {
  const settings = record(value);
  if (settings.presentation !== "performance") {
    throw new Error("Choose Performance mode to use scene scores.");
  }
  const aspect = ASPECTS.find(({ id }) => id === settings.aspect);
  if (!aspect) throw new Error("The score has an unknown frame shape.");
  if (settings.opticalSystem !== "electric" || typeof settings.highlightCompression !== "boolean") {
    throw new Error("The score’s visual settings are invalid.");
  }
  if (settings.prism !== undefined && typeof settings.prism !== "boolean") {
    throw new Error("The score’s Prism setting is invalid.");
  }
  const seed = numberIn(settings.seed, "seed", 0, 0xffff_ffff);
  if (!Number.isInteger(seed)) throw new Error("The score’s seed must be a whole number.");
  return {
    presentation: "performance",
    scene: scene(settings.scene),
    opticalSystem: "electric",
    ...(settings.prism ? { prism: true } : {}),
    aspect: aspect.id,
    intensity: numberIn(settings.intensity, "intensity", 0, 1),
    bloom: numberIn(settings.bloom, "glow", 0, 1),
    detail: numberIn(settings.detail, "detail", 0, 1),
    sensitivity: numberIn(settings.sensitivity, "sensitivity", 0.45, 2.2),
    transitionSeconds: numberIn(settings.transitionSeconds, "transition time", 0, 2),
    highlightCompression: settings.highlightCompression,
    seed,
  };
}

function checkScore(value: unknown, duration: number): Score {
  const score = record(value);
  const saved = score.duration;
  if (typeof saved !== "number" || !Number.isFinite(saved) || saved <= 0) {
    throw new Error("The score needs a valid audio duration.");
  }
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Open an audio file first.");
  if (Math.max(saved, duration) > Math.min(saved, duration) + DURATION_TOLERANCE) {
    throw new Error(`This score is for ${saved.toFixed(2)} s of audio. Open the matching track.`);
  }
  if (!Array.isArray(score.cues) || score.cues.length > 60) {
    throw new Error("A score must contain a list of up to 60 cues.");
  }
  let previous = -1;
  const cues = Array.from(score.cues, (item, index) => {
    const cue = record(item);
    const at = cue.at;
    if (index === 0 && at !== 0) throw new Error("The first cue must start at zero.");
    if (typeof at !== "number" || !Number.isFinite(at) || at <= previous || at >= Math.min(saved, duration)) {
      throw new Error("Cue times must increase and stay inside the track.");
    }
    previous = at;
    return { at, scene: scene(cue.scene) };
  });
  return { duration: saved, settings: settingsForScore(score.settings), cues };
}

export function encodeScore(score: Score): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, ...checkScore(score, score.duration) }, null, 2);
}

export function decodeScore(json: string, duration: number): Score {
  if (json.length > MAX_SCORE_BYTES || new TextEncoder().encode(json).length > MAX_SCORE_BYTES) {
    throw new Error("Choose an AV/01 score no larger than 64 KB.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("This file is not valid JSON. Choose a score saved by AV/01.");
  }
  const score = record(parsed);
  if (score.format !== FORMAT || score.version !== VERSION) {
    throw new Error("This file is not a supported AV/01 score.");
  }
  return checkScore(score, duration);
}
