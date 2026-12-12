"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Cue } from "@/lib/visualizer/sequence";
import type { VisualSettings } from "@/lib/visualizer/types";
import { renderOffline } from "@/lib/export/offline";
import { decodeStereo } from "@/lib/audio/decode-file";
import type { RecorderStatus } from "./useCanvasRecorder";

interface Film {
  status: RecorderStatus;
  progress: number;
  downloadUrl: string | null;
  error: string | null;
}

const INITIAL: Film = { status: "idle", progress: 0, downloadUrl: null, error: null };

export function useOfflineRender() {
  const [film, setFilm] = useState(INITIAL);
  const activeRef = useRef<AbortController | null>(null);
  const outputRef = useRef<string | null>(null);

  const release = useCallback(() => {
    activeRef.current?.abort();
    activeRef.current = null;
    if (outputRef.current) URL.revokeObjectURL(outputRef.current);
    outputRef.current = null;
  }, []);
  useEffect(() => release, [release]);

  const reset = useCallback(() => {
    release();
    setFilm(INITIAL);
  }, [release]);

  const start = useCallback(async (file: File | null, settings: VisualSettings, cues: readonly Cue[]) => {
    if (activeRef.current) return;
    release();
    const controller = new AbortController();
    const { signal } = controller;
    activeRef.current = controller;
    setFilm({ ...INITIAL, status: "preparing" });
    try {
      if (!file) throw new Error("Reopen your track before rendering.");
      // Decoding is not abortable. Never hand a cancelled request to the encoder.
      const channels = await decodeStereo(file);
      if (signal.aborted) return;
      setFilm({ ...INITIAL, status: "recording" });
      const blob = await renderOffline({
        channels, settings, cues, signal,
        onProgress: (progress) => {
          if (!signal.aborted) setFilm({ ...INITIAL, status: "recording", progress });
        },
      });
      if (signal.aborted) return;
      outputRef.current = URL.createObjectURL(blob);
      setFilm({ status: "ready", progress: 1, downloadUrl: outputRef.current, error: null });
    } catch (error) {
      if (!signal.aborted) {
        const detail = error instanceof Error ? error.message : "The film could not be encoded.";
        setFilm({ ...INITIAL, status: "error", error: detail + " You can also try real-time recording." });
      }
    } finally {
      if (activeRef.current === controller) activeRef.current = null;
    }
  }, [release]);

  return { ...film, start, reset };
}
