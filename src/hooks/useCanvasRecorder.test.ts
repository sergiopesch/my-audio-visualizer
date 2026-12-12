import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  useCanvasRecorder,
  type CanvasRecorderOptions,
  type CanvasRecorderResult,
  type RecorderSourceMode,
} from "./useCanvasRecorder";

// Exercise the actual React effects. The probe has no DOM output, so the
// root only needs a document fragment that can receive events.
let root: Root;
function mountRecorder(mode: RecorderSourceMode, isPlaying = false) {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { document: doc, HTMLIFrameElement: class {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  const fragment = Object.assign(new EventTarget(), { nodeType: 11, ownerDocument: doc });
  root = createRoot(fragment as unknown as DocumentFragment);

  let stopFromBrowser: () => void;
  class FakeRecorder {
    static isTypeSupported() { return true; }
    state = "inactive";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = "recording"; stopFromBrowser = () => this.stop(); }
    pause() { this.state = "paused"; }
    resume() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(["final chunk"], { type: "video/mp4" }) });
        this.onstop?.();
      });
    }
  }
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("MediaStream", class {});

  const clone = { stop: vi.fn() };
  const source = { stop: vi.fn(), clone: () => clone };
  const video = { stop: vi.fn() };
  const audio = Object.assign(new EventTarget(), { paused: !isPlaying, ended: false });
  const play = vi.fn(async () => true);
  const pause = vi.fn();
  const seek = vi.fn();
  const getPlaybackTime = vi.fn(() => 0);
  const options: CanvasRecorderOptions = {
    canvasRef: {
      current: { captureStream: () => ({ getVideoTracks: () => [video] }) } as unknown as HTMLCanvasElement,
    },
    audioRef: { current: audio as HTMLAudioElement },
    sourceMode: mode,
    isPlaying,
    duration: 30,
    getPlaybackTime,
    getCaptureStream: () => ({ getAudioTracks: () => [source] }) as unknown as MediaStream,
    play, pause, seek,
  };
  let result: CanvasRecorderResult;
  function Probe(props: CanvasRecorderOptions) {
    result = useCanvasRecorder(props);
    return null;
  }
  const render = (props: Partial<CanvasRecorderOptions>) =>
    root.render(createElement(Probe, { ...options, ...props }));
  act(() => render({}));
  return {
    get recorder() { return result; },
    play, pause, seek, source, video, clone, audio, getPlaybackTime, render,
    endCapture() { stopFromBrowser(); },
    hide(hidden: boolean) {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("restores a previously paused microphone without stopping the source track", async () => {
  const studio = mountRecorder("microphone");
  await act(() => studio.recorder.start());
  await act(async () => studio.recorder.stop());
  expect(studio.recorder.status).toBe("ready");
  expect(studio.recorder.extension).toBe("mp4");
  expect(studio.pause).toHaveBeenCalledOnce();
  expect(studio.seek).not.toHaveBeenCalled();
  expect(studio.source.stop).not.toHaveBeenCalled();
  expect(studio.clone.stop).toHaveBeenCalledOnce();
  expect(studio.video.stop).toHaveBeenCalledOnce();
});

it("flushes the final chunk when the browser ends sharing and retains the download", async () => {
  const studio = mountRecorder("system", true);
  await act(() => studio.recorder.start());
  await act(async () => studio.render({ sourceMode: "none", isPlaying: false }));
  expect(studio.recorder.status).toBe("ready");
  expect(studio.recorder.notice).toMatch(/live input ended/);
  expect(studio.recorder.downloadUrl).toMatch(/^blob:/);
  expect(studio.pause).not.toHaveBeenCalled();
});

it("finishes an interrupted live capture before it can record silence", async () => {
  const studio = mountRecorder("microphone", true);
  await act(() => studio.recorder.start());
  await act(async () => studio.render({ isPlaying: false }));
  expect(studio.recorder.status).toBe("ready");
  expect(studio.recorder.notice).toMatch(/interrupted/);
  expect(studio.play).toHaveBeenCalledOnce();
});

it("retains partial video and reports the actual progress when file playback is interrupted", async () => {
  const studio = mountRecorder("file", true);
  await act(() => studio.recorder.start());
  studio.getPlaybackTime.mockReturnValue(12);
  studio.audio.paused = true;
  await act(async () => { vi.advanceTimersByTime(100); });
  expect(studio.recorder.status).toBe("ready");
  expect(studio.recorder.progress).toBeCloseTo(0.4);
  expect(studio.recorder.notice).toMatch(/partial render/);
});

it("preserves the completed progress when the final media time rounds down", async () => {
  const studio = mountRecorder("file");
  await act(() => studio.recorder.start());
  studio.getPlaybackTime.mockReturnValue(29.99);
  await act(async () => { studio.audio.dispatchEvent(new Event("ended")); });
  expect(studio.recorder.progress).toBe(1);
  expect(studio.recorder.elapsed).toBe(30);
  expect(studio.recorder.notice).toBeNull();
});

it("identifies an unsolicited recorder stop as partial and preserves the flushed download", async () => {
  const studio = mountRecorder("file", true);
  await act(() => studio.recorder.start());
  studio.getPlaybackTime.mockReturnValue(7.5);
  await act(async () => studio.endCapture());
  expect(studio.recorder.status).toBe("ready");
  expect(studio.recorder.progress).toBeCloseTo(0.25);
  expect(studio.recorder.notice).toMatch(/partial render/);
  expect(studio.recorder.downloadUrl).toMatch(/^blob:/);
  expect(studio.source.stop).not.toHaveBeenCalled();
});

it("keeps the final frame complete when the media ends before the DOM ended event", async () => {
  const studio = mountRecorder("file", true);
  await act(() => studio.recorder.start());
  studio.audio.ended = true;
  studio.getPlaybackTime.mockReturnValue(29.99);
  await act(async () => studio.endCapture());
  expect(studio.recorder.status).toBe("ready");
  expect(studio.recorder.progress).toBe(1);
  expect(studio.recorder.notice).toBeNull();
});

it("ignores an obsolete play rejection after returning to a visible tab", async () => {
  const studio = mountRecorder("file");
  const pending = Promise.withResolvers<boolean>();
  studio.play.mockReturnValueOnce(pending.promise);
  act(() => { void studio.recorder.start(); });
  act(() => {
    studio.hide(true);
    vi.advanceTimersByTime(30_000);
    studio.hide(false);
    vi.advanceTimersByTime(16);
  });
  await act(async () => pending.resolve(false));
  expect(studio.play).toHaveBeenCalledTimes(2);
  expect(studio.recorder.status).toBe("recording");
  act(() => vi.advanceTimersByTime(16_000));
  expect(studio.recorder.error).toMatch(/stalled/);
});

it("does not rewind a new recording when a cancelled play request settles late", async () => {
  const studio = mountRecorder("file");
  const pending = Promise.withResolvers<boolean>();
  studio.play.mockReturnValueOnce(pending.promise);
  act(() => { void studio.recorder.start(); });
  act(() => studio.recorder.cancel());
  await act(() => studio.recorder.start());
  studio.pause.mockClear();
  studio.seek.mockClear();
  await act(async () => pending.resolve(true));
  expect(studio.pause).not.toHaveBeenCalled();
  expect(studio.seek).not.toHaveBeenCalled();
  expect(studio.recorder.status).toBe("recording");
});
