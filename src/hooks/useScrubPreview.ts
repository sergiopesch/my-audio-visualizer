"use client";

import { useEffect, useRef, useState } from "react";
import type { FeatureFrame } from "@/lib/audio";
import { decodeStereo } from "@/lib/audio/decode-file";
import { renderDemoTrack } from "@/lib/audio/render-demo";

interface ScrubOptions {
  enabled: boolean;
  time: number | null;
  revision: number;
  getSourceFile: () => File | null;
}

type Snapshot = { frame: FeatureFrame; time: number };
const SEEK_DELAY_MS = 90;

/** One decode per source, with at most one analysis in flight and one pending seek. */
function createSession(getFile: ScrubOptions["getSourceFile"], publish: (frame: Snapshot) => void) {
  let worker: Worker | null = null;
  let stopped = false;
  let busy = false;
  let requested: number | null = null;

  function close() {
    stopped = true;
    worker?.terminate();
    worker = null;
  }

  async function dispatch() {
    if (stopped || busy || requested === null) return;
    busy = true;
    try {
      if (!worker) {
        worker = new Worker(new URL("../lib/audio/scrub.worker.ts", import.meta.url), { type: "module" });
        worker.onerror = (event) => {
          event.preventDefault();
          close();
        };
        worker.onmessageerror = close;
        worker.onmessage = ({ data }: MessageEvent<Snapshot>) => {
          if (stopped) return;
          busy = false;
          if (data.time === requested) publish(data);
          else void dispatch();
        };

        const file = getFile() ?? await renderDemoTrack();
        if (stopped) return;
        const channels = await decodeStereo(file);
        if (stopped) return;
        worker.postMessage(channels, channels.map((channel) => channel.buffer));
      }
      // Playback can start, or the user can seek elsewhere, during decoding.
      if (requested === null) busy = false;
      else worker.postMessage(requested);
    } catch {
      // Paused preview is optional. Preserve the live player on unsupported devices.
      close();
    }
  }

  function seek(time: number | null) {
    requested = time;
    void dispatch();
  }

  return { seek, close };
}

export function useScrubPreview({ enabled, time, revision, getSourceFile }: ScrubOptions): Snapshot | null {
  const sessionRef = useRef<ReturnType<typeof createSession> | null>(null);
  const [result, setResult] = useState<{ revision: number; snapshot: Snapshot } | null>(null);

  useEffect(() => {
    if (!enabled || typeof Worker === "undefined") return;
    const source = createSession(getSourceFile, (snapshot) => setResult({ revision, snapshot }));
    sessionRef.current = source;
    return () => {
      source.close();
      sessionRef.current = null;
    };
  }, [enabled, getSourceFile, revision]);

  useEffect(() => {
    setResult(null);
    const source = sessionRef.current;
    if (!source || time === null || !Number.isFinite(time) || time <= 0) return;
    const timer = window.setTimeout(() => source.seek(time), SEEK_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      source.seek(null);
    };
  }, [enabled, getSourceFile, revision, time]);

  // Guard at render time, before old effect subscriptions have been torn down.
  return enabled && result?.revision === revision && result.snapshot.time === time
    ? result.snapshot
    : null;
}
