import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useAudioEngine, type UseAudioEngineResult } from "./useAudioEngine";

class Track extends EventTarget {
  readyState = "live";
  enabled = true;
  getSettings() { return { sampleRate: 48_000 }; }
  stop() { this.readyState = "ended"; }
}

class Stream {
  constructor(private tracks = [new Track()]) {}
  getTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks; }
  getVideoTracks() { return []; }
}

class Player extends EventTarget {
  src = "";
  duration = 1;
  currentTime = 0;
  paused = true;
  removeAttribute() { this.src = ""; }
  load() {}
  async play() { this.paused = false; }
  pause() { this.paused = true; }
}

let root: Root;
function mountEngine() {
  const document = new EventTarget();
  const microphone = new Stream();
  const request = vi.fn(async () => microphone);
  const capture = vi.fn(() => ({ stream: new Stream() }));
  const decode = vi.fn(async () => {
    const channel = new Float32Array(48_000);
    return {
      sampleRate: 48_000, numberOfChannels: 1, duration: 1,
      length: channel.length, getChannelData: () => channel,
    };
  });
  const node = { connect() {}, disconnect() {} };
  class Context extends EventTarget {
    state = "running";
    createAnalyser() { return { ...node }; }
    createGain() {
      return { ...node, gain: { cancelScheduledValues() {}, setValueAtTime() {} } };
    }
    createMediaStreamDestination = capture;
    createMediaStreamSource() { return node; }
    createMediaElementSource() { return { ...node, context: this }; }
    decodeAudioData = decode;
    async close() { this.state = "closed"; }
  }

  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { document, HTMLIFrameElement: class {}, AudioContext: Context });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: request } });
  vi.stubGlobal("MediaStream", Stream);
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fragment = Object.assign(new EventTarget(), { nodeType: 11, ownerDocument: document });
  root = createRoot(fragment as unknown as DocumentFragment);
  let engine: UseAudioEngineResult;
  function Probe() {
    engine = useAudioEngine();
    return null;
  }
  act(() => root.render(createElement(Probe)));
  engine!.audioRef.current = new Player() as unknown as HTMLAudioElement;
  return { get engine() { return engine; }, request, microphone, capture, decode };
}

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("allows listening and live input even if the recording output cannot be created", async () => {
  const studio = mountEngine();
  studio.capture.mockImplementation(() => { throw new Error("Recording unavailable"); });
  await act(() => studio.engine.loadFile(new File(["audio"], "source.wav")));
  await act(() => studio.engine.play());
  expect(studio.engine.isPlaying).toBe(true);
  expect(studio.capture).not.toHaveBeenCalled();
  act(() => { expect(studio.engine.getCaptureStream()).toBeNull(); });
  expect(studio.engine.isPlaying).toBe(true);
  await act(() => studio.engine.startMicrophone());
  expect(studio.engine.sourceMode).toBe("microphone");
  expect(studio.engine.getSourceFile()).toBeNull();
  expect(studio.engine.soundMap).toBeNull();
});

it("releases each recording output on replacement and preserves it on a cancelled switch", async () => {
  const studio = mountEngine();
  const file = new File(["audio"], "linked.wav");
  await act(() => studio.engine.loadFile(file));
  act(() => { studio.engine.getCaptureStream(); });
  const first = studio.engine.captureStream!.getAudioTracks()[0];
  studio.request.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
  await act(() => studio.engine.startMicrophone());
  expect(studio.engine.getSourceFile()).toBe(file);
  expect(first.readyState).toBe("live");
  await act(() => studio.engine.startMicrophone());
  expect(first.readyState).toBe("ended");
  act(() => { studio.engine.getCaptureStream(); });
  const second = studio.engine.captureStream!.getAudioTracks()[0];
  await act(() => studio.engine.loadFile(file));
  expect(second.readyState).toBe("ended");
  expect(studio.microphone.getTracks()[0].readyState).toBe("ended");
});

it("cleans up a failed recording connection and allows a fresh attempt", async () => {
  const studio = mountEngine();
  await act(() => studio.engine.startMicrophone());
  const broken = new Stream();
  studio.capture.mockReturnValueOnce({ stream: broken });
  vi.spyOn(studio.engine.analyserRef.current!, "connect").mockImplementationOnce(() => {
    throw new Error("Cannot connect");
  });
  act(() => { expect(studio.engine.getCaptureStream()).toBeNull(); });
  expect(broken.getTracks()[0].readyState).toBe("ended");
  expect(studio.microphone.getTracks()[0].readyState).toBe("live");
  act(() => { studio.engine.getCaptureStream(); });
  const stream = studio.engine.captureStream!;
  expect(studio.engine.getCaptureStream()).toBe(stream);
  act(() => { stream.getTracks()[0].dispatchEvent(new Event("ended")); });
  expect(studio.engine.captureStream).toBeNull();
});

it("releases failed replacement URLs and leaves a working file and its analysis in place", async () => {
  const studio = mountEngine();
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const first = new File(["audio"], "original.wav");
  await act(() => studio.engine.loadFile(first));
  await act(() => studio.engine.play());
  const { soundMap, audioRef } = studio.engine;
  const url = audioRef.current!.src;
  studio.decode.mockRejectedValueOnce(new Error("Unsupported codec"));
  await act(() => studio.engine.loadFile(new File(["bad"], "broken.mp3")));
  expect(revoke).toHaveBeenCalledTimes(1);
  expect(revoke).not.toHaveBeenCalledWith(url);
  expect(studio.engine.getSourceFile()).toBe(first);
  expect(studio.engine.soundMap).toBe(soundMap);
  expect(studio.engine.isPlaying).toBe(true);
  expect(studio.engine.error).toMatch(/decode/);
  act(() => studio.engine.reset());
  expect(revoke).toHaveBeenCalledWith(url);
  revoke.mockRestore();
});

it("disposes of a stalled metadata probe without making a replacement wait for its timeout", async () => {
  const studio = mountEngine();
  vi.useFakeTimers();
  const probes: Player[] = [];
  vi.stubGlobal("Audio", class extends Player {
    constructor() { super(); probes.push(this); }
    load() {
      if (this.src && probes.length === 2) this.dispatchEvent(new Event("loadedmetadata"));
    }
  });
  const replacement = new File(["new"], "next.wav");
  await act(async () => {
    void studio.engine.loadFile(new File(["old"], "stalled.wav"));
    await vi.advanceTimersByTimeAsync(1);
    expect(probes[0].src).toMatch(/^blob:/);
    void studio.engine.loadFile(replacement);
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(probes[0].src).toBe("");
  expect(studio.engine.getSourceFile()).toBe(replacement);
  expect(vi.getTimerCount()).toBe(0);
});

it("stops a microphone permission grant that arrives after cancellation", async () => {
  const studio = mountEngine();
  const prompt = Promise.withResolvers<Stream>();
  studio.request.mockReturnValueOnce(prompt.promise);
  await act(async () => {
    const pending = studio.engine.startMicrophone();
    studio.engine.reset();
    prompt.resolve(studio.microphone);
    expect(await pending).toBe(false);
  });
  expect(studio.microphone.getTracks()[0].readyState).toBe("ended");
  expect(studio.engine.status).toBe("idle");
});
