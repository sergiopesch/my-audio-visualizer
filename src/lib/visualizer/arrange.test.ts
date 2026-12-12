import { describe, expect, it } from "vitest";
import { activeCue, assignScene, historyFor, limits, moveCue, revise, splitCue } from "./arrange";
import { BLUE_HOUR_CUES } from "./sequence";

const base = { cues: BLUE_HOUR_CUES, fade: 0.75 };

describe("score editing", () => {
  it("splits at the playhead, or halfway when the cursor is on a cut", () => {
    expect(splitCue(base.cues, 6.14, 50)).toEqual({ at: 6.14, scene: "orbit" });
    expect(splitCue(base.cues, 0, 50)?.at).toBe(5);
    expect(splitCue(base.cues, 20, 50)?.at).toBe(25);
    expect(splitCue(base.cues, 50, 50)?.at).toBe(47.5);
    expect(splitCue([{ at: 0, scene: "field" }], 0, 0.12)).toBeNull();
    expect(splitCue(Array(60).fill(base.cues[0]), 0, 50)).toBeNull();
  });

  it("keeps the opening cue fixed and never lets adjoining cuts cross", () => {
    expect(moveCue(base.cues, 0, 6, 50)).toBe(base.cues);
    expect(moveCue(base.cues, 1, -1, 50)[1].at).toBe(0.1);
    expect(moveCue(base.cues, 1, 21, 50)[1].at).toBe(19.9);
    expect(moveCue(base.cues, 5, 100, 50)[5].at).toBe(49.9);
    expect(limits(base.cues, 3, 50)).toEqual({ min: 20.1, max: 34.9 });
    expect(base.cues[1].at).toBe(10);
  });

  it("targets the cue at the playhead and preserves the undo branch for no-op edits", () => {
    const start = historyFor(base);
    const cues = assignScene(base.cues, activeCue(base.cues, 20), "field");
    expect(cues[2].scene).toBe("field");
    expect(cues[3]).toBe(base.cues[3]);
    const edited = revise(start, { type: "edit", value: { ...base, cues } });
    const undo = revise(edited, { type: "undo" });
    expect(undo.present).toEqual(base);
    expect(revise(undo, { type: "redo" })).toEqual(edited);
    expect(revise(undo, { type: "edit", value: { ...base } })).toBe(undo);
    const branch = revise(undo, { type: "edit", value: { ...base, fade: 2 } });
    expect(branch.future).toHaveLength(0);
    expect(revise(branch, { type: "load", value: base })).toEqual(start);
  });
});
