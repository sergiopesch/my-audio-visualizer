"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";

import {
  createAudioFeatureBus,
  createDemoFeatureBus,
  type FeatureBus,
  type FeatureFrame,
} from "@/lib/audio";
import {
  createSpectralRenderer,
  type RendererKind,
  type SpectralRenderer,
} from "@/lib/visualizer/renderer";
import {
  findAspect,
  type VisualSettings,
} from "@/lib/visualizer/types";

import { bandLevels, type BandLevels } from "@/lib/visualizer/prism";
import { settingsAt, type Cue } from "@/lib/visualizer/sequence";

const TELEMETRY_INTERVAL_MS = 150;
const ANALYSIS_INTERVAL_MS = 1_000 / 50;
const MAX_ANALYSIS_STEP_MS = 100;

export interface Telemetry {
  renderer: RendererKind;
  bandLevels: BandLevels;
  /** Root-mean-square digital amplitude in the normalized 0..1 range. */
  energy: number;
  peak: number;
  crestFactor: number;
  levelDbFs: number;
  zeroCrossingRate: number;
  onsetStrength: number;
  centroidHz: number;
  rolloffHz: number;
  highFrequencyCutoffHz: number;
  rolloffPercent: number;
  highFrequencyRatio: number;
  chromaConcentration: number;
  dominantChroma: number;
  periodicityBpm: number;
  periodicityEvidence: number;
  pulsePhase: number;
  rhythmEvidenceSeconds: number;
  transientCandidateCount: number;
  recurrence: number;
  similarityCount: number;
  analysisRateHz: number;
  sampleRate: number;
  fftSize: number;
  silent: boolean;
  fps: number;
  measuredAnalysisHz: number;
}

export interface VisualizerCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  analyserRef: RefObject<AnalyserNode | null>;
  settings: VisualSettings;
  sequence?: readonly Cue[];
  scrubPreview?: { frame: FeatureFrame; time: number } | null;
  mode: "demo" | "live";
  sourceProvenance?: "user-source" | "built-in-reference" | "demo-track" | "linked-track" | "library-track";
  active: boolean;
  sourceRevision: number;
  getPlaybackTime: () => number;
  onTelemetry?: (telemetry: Telemetry) => void;
  className?: string;
  outputMode?: "preview" | "export";
  outputModeSignal?: RefObject<"preview" | "export">;
  renderNowRef?: RefObject<(() => void) | null>;
  resetAnalysisRef?: RefObject<(() => void) | null>;
}

interface CanvasRuntime {
  renderStill: () => void;
  resetAnalysis: () => void;
  setActive: (active: boolean) => void;
}

interface PreviewDimensions {
  cssWidth: number;
  cssHeight: number;
  pixelRatio: number;
}

function nowMilliseconds(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function effectiveSettings(
  settings: VisualSettings,
  reduceMotion: boolean,
): VisualSettings {
  if (!reduceMotion) return settings;

  return {
    ...settings,
    intensity: Math.min(settings.intensity, 0.68),
    bloom: Math.min(settings.bloom, 0.3),
    highlightCompression: true,
  };
}

function syncBackingDimensions(
  canvas: HTMLCanvasElement,
  settings: VisualSettings,
  outputMode: "preview" | "export",
  previewDimensions: PreviewDimensions,
): void {
  const aspect = findAspect(settings.aspect);
  let width = aspect.width;
  let height = aspect.height;

  if (outputMode === "preview") {
    const cssWidth = previewDimensions.cssWidth || aspect.width;
    const cssHeight = previewDimensions.cssHeight || aspect.height;
    if (settings.presentation === "performance" && settings.aspect === "landscape") {
      const ratio = Math.min(previewDimensions.pixelRatio, Math.sqrt(2_400_000 / (cssWidth * cssHeight)));
      const targetWidth = Math.max(2, Math.round(cssWidth * ratio));
      const targetHeight = Math.max(2, Math.round(cssHeight * ratio));
      if (canvas.width !== targetWidth) canvas.width = targetWidth;
      if (canvas.height !== targetHeight) canvas.height = targetHeight;
      return;
    }
    const fitScale = settings.aspect === "landscape"
      ? cssWidth / aspect.width
      : Math.min(cssWidth / aspect.width, cssHeight / aspect.height);
    const scale = Math.min(
      1,
      Math.max(0.25, fitScale * previewDimensions.pixelRatio),
    );
    width = Math.max(2, Math.round(aspect.width * scale));
    height = Math.max(2, Math.round(aspect.height * scale));
  }

  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

function createFeatureBus(
  mode: "demo" | "live",
  analyser: AnalyserNode | null,
): FeatureBus | null {
  if (mode === "demo") {
    return createDemoFeatureBus({ mode: "demo" });
  }

  return analyser
    ? createAudioFeatureBus(analyser, { mode: "live" })
    : null;
}

export function VisualizerCanvas({
  canvasRef,
  analyserRef,
  settings,
  sequence,
  scrubPreview,
  mode,
  sourceProvenance = "user-source",
  active,
  sourceRevision,
  getPlaybackTime,
  onTelemetry,
  className,
  outputMode = "preview",
  outputModeSignal,
  renderNowRef,
  resetAnalysisRef,
}: VisualizerCanvasProps) {
  const settingsRef = useRef(settings);
  const sequenceRef = useRef(sequence);
  const scrubPreviewRef = useRef(scrubPreview);
  const effectiveSettingsRef = useRef(settings);
  const reducedMotionRef = useRef(false);
  const activeRef = useRef(active);
  const playbackTimeRef = useRef(getPlaybackTime);
  const telemetryCallbackRef = useRef(onTelemetry);
  const outputModeRef = useRef(outputMode);
  const runtimeRef = useRef<CanvasRuntime | null>(null);
  // Shaders and buffers belong to the canvas. A source change only needs
  // a fresh feature bus and cleared history, not a new WebGL context.
  const rendererRef = useRef<SpectralRenderer | null>(null);
  useEffect(() => () => {
    rendererRef.current?.dispose();
    rendererRef.current = null;
  }, [canvasRef]);

  useEffect(() => {
    playbackTimeRef.current = getPlaybackTime;
  }, [getPlaybackTime]);

  useEffect(() => {
    telemetryCallbackRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    outputModeRef.current = outputMode;
    runtimeRef.current?.renderStill();
  }, [outputMode]);

  useEffect(() => {
    sequenceRef.current = sequence;
    scrubPreviewRef.current = scrubPreview;
    settingsRef.current = settings;
    effectiveSettingsRef.current = effectiveSettings(
      settings,
      reducedMotionRef.current,
    );
    runtimeRef.current?.renderStill();
  }, [settings, sequence, scrubPreview]);

  useEffect(() => {
    activeRef.current = active;
    runtimeRef.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotionPreference = () => {
      reducedMotionRef.current = mediaQuery.matches;
      effectiveSettingsRef.current = effectiveSettings(
        settingsRef.current,
        mediaQuery.matches,
      );
      runtimeRef.current?.renderStill();
    };

    syncMotionPreference();
    mediaQuery.addEventListener("change", syncMotionPreference);
    return () => {
      mediaQuery.removeEventListener("change", syncMotionPreference);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialAspect = findAspect(effectiveSettingsRef.current.aspect);
    const initialBounds = canvas.getBoundingClientRect();
    let previewDimensions: PreviewDimensions = {
      cssWidth: initialBounds.width || initialAspect.width,
      cssHeight: initialBounds.height || initialAspect.height,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    };
    let previewDimensionRevision = 0;
    let lastPresentation: VisualSettings["presentation"] | null = null;
    let lastBackingAspect: VisualSettings["aspect"] | null = null;
    let lastBackingOutputMode: "preview" | "export" | null = null;
    let lastBackingPreviewRevision = -1;

    const syncBackingDimensionsIfNeeded = (
      currentSettings: VisualSettings,
      currentOutputMode: "preview" | "export",
    ) => {
      if (
        currentSettings.presentation === lastPresentation &&
        currentSettings.aspect === lastBackingAspect &&
        currentOutputMode === lastBackingOutputMode &&
        previewDimensionRevision === lastBackingPreviewRevision
      ) {
        return;
      }

      syncBackingDimensions(
        canvas,
        currentSettings,
        currentOutputMode,
        previewDimensions,
      );
      lastPresentation = currentSettings.presentation;
      lastBackingAspect = currentSettings.aspect;
      lastBackingOutputMode = currentOutputMode;
      lastBackingPreviewRevision = previewDimensionRevision;
    };

    const updatePreviewDimensions = (
      cssWidth: number,
      cssHeight: number,
      pixelRatio: number,
    ): boolean => {
      if (
        previewDimensions.cssWidth === cssWidth &&
        previewDimensions.cssHeight === cssHeight &&
        previewDimensions.pixelRatio === pixelRatio
      ) {
        return false;
      }

      previewDimensions = { cssWidth, cssHeight, pixelRatio };
      previewDimensionRevision += 1;
      return true;
    };

    syncBackingDimensionsIfNeeded(
      effectiveSettingsRef.current,
      outputModeSignal?.current ?? outputModeRef.current,
    );

    let renderer: SpectralRenderer;
    try {
      if (rendererRef.current) {
        renderer = rendererRef.current;
        renderer.reset();
      } else {
        renderer = createSpectralRenderer(canvas);
        rendererRef.current = renderer;
      }
    } catch (error) {
      canvas.dataset.visualizerState = "unavailable";
      console.error("Unable to initialize the visualizer renderer.", error);
      return;
    }

    let bus: FeatureBus | null;
    try {
      bus = createFeatureBus(mode, analyserRef.current);
    } catch (error) {
      canvas.dataset.visualizerState = "unavailable";
      console.error("Unable to initialize audio analysis.", error);
      return;
    }

    let disposed = false;
    let failed = false;
    let animationFrameId: number | null = null;
    let analysisTimerId: number | null = null;
    let lastAnalysisWallTimestampMs: number | null = null;
    let analysisClockMs = 0;
    let lastPlaybackTimeSeconds = 0;
    let playbackTimeErrorReported = false;
    let lastTelemetryTimestampMs = Number.NEGATIVE_INFINITY;
    let telemetryWindowStartedMs = nowMilliseconds();
    let telemetryWindowFrames = 0;
    let measuredFps = 0;
    let analysedFrames = 0;
    let measuredAnalysisHz = 0;
    const resetCadence = () => {
      telemetryWindowStartedMs = nowMilliseconds();
      telemetryWindowFrames = analysedFrames = 0;
      measuredFps = measuredAnalysisHz = 0;
    };
    let lastDrawTimestampMs = Number.NEGATIVE_INFINITY;
    let contextLost = false;

    canvas.dataset.renderer = renderer.kind;
    canvas.dataset.visualizerState = bus ? "ready" : "waiting-for-audio";

    const readShaderTime = (frame: FeatureFrame): number => {
      if (mode === "demo") return frame.timeSeconds;

      try {
        const playbackTime = playbackTimeRef.current();
        if (Number.isFinite(playbackTime) && playbackTime >= 0) {
          lastPlaybackTimeSeconds = playbackTime;
        }
      } catch (error) {
        if (!playbackTimeErrorReported) {
          playbackTimeErrorReported = true;
          console.error("Unable to read the audio playback time.", error);
        }
      }
      return lastPlaybackTimeSeconds;
    };

    const publishFrameData = (
      frame: FeatureFrame,
      currentSettings: VisualSettings,
      currentOutputMode: "preview" | "export",
    ) => {
      canvas.dataset.outputMode = currentOutputMode;
      canvas.dataset.analysisSource = scrubPreviewRef.current ? "cue-preview"
        : mode === "demo" ? "synthetic-preview" : "measured";
      canvas.dataset.analysisSequence = String(frame.sequence);
      canvas.dataset.scene = currentSettings.scene;
      canvas.dataset.presentation = currentSettings.presentation;
      canvas.dataset.levelDbFs = frame.levelDbFs.toFixed(3);
      canvas.dataset.peakLinear = frame.peak.toFixed(4);
      canvas.dataset.crestFactor = frame.crestFactor.toFixed(4);
      canvas.dataset.zeroCrossingRate = frame.zeroCrossingRate.toFixed(4);
      canvas.dataset.centroidHz = frame.spectralCentroidHz.toFixed(2);
      canvas.dataset.rolloffHz = frame.spectralRolloffHz.toFixed(2);
      canvas.dataset.highFrequencyRatio = frame.highFrequencyRatio.toFixed(4);
      canvas.dataset.onsetStrength = frame.onsetStrength.toFixed(4);
      canvas.dataset.periodicityBpm = frame.periodicityBpm.toFixed(2);
      canvas.dataset.periodicityEvidence = frame.periodicityEvidence.toFixed(4);
      canvas.dataset.transientCandidateCount = String(frame.transientCandidateCount);
      canvas.dataset.chromaConcentration = frame.chromaConcentration.toFixed(4);
      canvas.dataset.dominantChroma = String(frame.dominantChroma);
      canvas.dataset.recurrence = frame.recurrence.toFixed(4);
      canvas.dataset.similarityCount = String(frame.selfSimilarityCount);
    };

    const emitTelemetry = (frame: FeatureFrame) => {
      const callback = telemetryCallbackRef.current;
      if (!callback) return;

      const energy = frame.rms;
      try {
        callback({
          renderer: renderer.kind,
          energy,
          bandLevels: bandLevels(frame),
          peak: frame.peak,
          crestFactor: frame.crestFactor,
          levelDbFs: frame.levelDbFs,
          zeroCrossingRate: frame.zeroCrossingRate,
          onsetStrength: frame.onsetStrength,
          centroidHz: frame.spectralCentroidHz,
          rolloffHz: frame.spectralRolloffHz,
          highFrequencyCutoffHz: frame.highFrequencyCutoffHz,
          rolloffPercent: frame.spectralRolloffPercent,
          highFrequencyRatio: frame.highFrequencyRatio,
          chromaConcentration: frame.chromaConcentration,
          dominantChroma: frame.dominantChroma,
          periodicityBpm: frame.periodicityBpm,
          periodicityEvidence: frame.periodicityEvidence,
          pulsePhase: frame.pulsePhase,
          rhythmEvidenceSeconds: frame.rhythmEvidenceSeconds,
          transientCandidateCount: frame.transientCandidateCount,
          recurrence: frame.recurrence,
          similarityCount: frame.selfSimilarityCount,
          analysisRateHz: frame.analysisRateHz,
          sampleRate: frame.sampleRate,
          fftSize: frame.fftSize,
          silent: frame.isSilent,
          fps: measuredFps,
          measuredAnalysisHz,
        });
      } catch (error) {
        console.error("The visualizer telemetry callback failed.", error);
      }
    };

    const reportAnimatedFrame = (
      frame: FeatureFrame,
      currentSettings: VisualSettings,
      currentOutputMode: "preview" | "export",
      timestampMs: number,
    ) => {
      telemetryWindowFrames += 1;
      if (timestampMs - lastTelemetryTimestampMs < TELEMETRY_INTERVAL_MS) return;

      // Use the same wall clock for both rates. RAF timestamps can predate
      // the previous draw on a busy GPU and a single frame is very noisy.
      const now = nowMilliseconds();
      const elapsedMs = now - telemetryWindowStartedMs;
      if (elapsedMs >= 1_000) {
        measuredFps = telemetryWindowFrames * 1000 / elapsedMs;
        measuredAnalysisHz = analysedFrames * 1000 / elapsedMs;
        telemetryWindowStartedMs = now;
        telemetryWindowFrames = analysedFrames = 0;
      }
      publishFrameData(frame, currentSettings, currentOutputMode);
      lastTelemetryTimestampMs = timestampMs;
      emitTelemetry(frame);
    };

    const reportStillFrame = (
      frame: FeatureFrame,
      currentSettings: VisualSettings,
      currentOutputMode: "preview" | "export",
      timestampMs: number,
    ) => {
      // Explicit still renders are event-driven, so keep scene/reset/export
      // observability synchronous even when callback telemetry is throttled.
      publishFrameData(frame, currentSettings, currentOutputMode);
      if (timestampMs - lastTelemetryTimestampMs < TELEMETRY_INTERVAL_MS) return;
      lastTelemetryTimestampMs = timestampMs;
      emitTelemetry(frame);
    };

    const renderFrame = (animated: boolean, timestampMs: number) => {
      if (!bus) return;

      const preview = scrubPreviewRef.current;
      const frame = preview?.frame ?? bus.frame;
      // Sample cues against media time on the frame being drawn. React's
      // timeupdate used by the transport can lag behind by several frames.
      const time = preview?.time ?? readShaderTime(frame);
      const cues = sequenceRef.current;
      const base = effectiveSettingsRef.current;
      const currentSettings = cues ? settingsAt(cues, time, base) : base;
      const currentOutputMode = outputModeSignal?.current ?? outputModeRef.current;
      syncBackingDimensionsIfNeeded(currentSettings, currentOutputMode);
      renderer.render(frame, currentSettings, time);

      if (preview) {
        publishFrameData(frame, currentSettings, currentOutputMode);
        emitTelemetry(frame);
      } else if (animated) {
        reportAnimatedFrame(frame, currentSettings, currentOutputMode, timestampMs);
      } else {
        reportStillFrame(frame, currentSettings, currentOutputMode, timestampMs);
      }
    };

    const stopAnimation = () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };

    const stopAnalysis = () => {
      if (analysisTimerId !== null) {
        window.clearInterval(analysisTimerId);
        analysisTimerId = null;
      }
      lastAnalysisWallTimestampMs = null;
    };

    const failRuntime = (error: unknown) => {
      if (failed) return;
      failed = true;
      stopAnimation();
      stopAnalysis();
      canvas.dataset.visualizerState = "error";
      console.error("The visualizer render loop stopped after an error.", error);
    };

    const runAnalysis = (wallTimestampMs = nowMilliseconds()) => {
      if (!bus || disposed || failed) return;

      if (bus.frame.sequence === 0) {
        lastAnalysisWallTimestampMs = wallTimestampMs;
        bus.update(analysisClockMs);
        analysedFrames++;
        return;
      }

      if (lastAnalysisWallTimestampMs === null) {
        lastAnalysisWallTimestampMs = wallTimestampMs;
        return;
      }

      // A throttled interval may fire just after a draw refreshed stale data.
      // Keep one reading and retain the real elapsed time for the next step.
      const elapsed = wallTimestampMs - lastAnalysisWallTimestampMs;
      if (elapsed < ANALYSIS_INTERVAL_MS / 2) return;
      const elapsedMs = Math.min(MAX_ANALYSIS_STEP_MS, elapsed);
      lastAnalysisWallTimestampMs = wallTimestampMs;
      analysisClockMs += elapsedMs;
      bus.update(analysisClockMs);
      analysedFrames++;
    };

    const scheduleAnalysis = () => {
      if (
        disposed ||
        failed ||
        !bus ||
        analysisTimerId !== null ||
        !activeRef.current ||
        contextLost ||
        document.hidden
      ) {
        return;
      }

      runAnalysis();
      analysisTimerId = window.setInterval(() => {
        try {
          runAnalysis();
        } catch (error) {
          failRuntime(error);
        }
      }, ANALYSIS_INTERVAL_MS);
    };

    const renderStill = () => {
      if (disposed || failed || !bus || contextLost) return;
      try {
        renderFrame(false, nowMilliseconds());
      } catch (error) {
        failRuntime(error);
      }
    };

    const scheduleAnimation = () => {
      if (
        disposed ||
        failed ||
        !bus ||
        animationFrameId !== null ||
        !activeRef.current ||
        contextLost ||
        document.hidden
      ) {
        return;
      }
      animationFrameId = requestAnimationFrame(animate);
    };

    function animate(timestampMs: number): void {
      animationFrameId = null;
      if (disposed || failed || !activeRef.current || document.hidden) {
        return;
      }

      // CPU rasterization shares the main thread with the 50 Hz analyser.
      // Reserve time for samples between frames on the software path.
      const software = renderer.kind === "canvas2d" &&
        effectiveSettingsRef.current.presentation === "performance";
      const preview = (outputModeSignal?.current ?? outputModeRef.current) === "preview";
      const limitRate = software || (preview && mode === "demo");
      const minInterval = reducedMotionRef.current ? 100 : limitRate ? 1000 / 30 - 1 : 0;
      if (timestampMs - lastDrawTimestampMs < minInterval) {
        animationFrameId = requestAnimationFrame(animate);
        return;
      }
      try {
        if (preview && renderer.previewPending?.()) {
          scheduleAnimation();
          return;
        }
        // Browsers can prioritise painting over interval tasks on a busy GPU.
        // Refresh once if overdue, never replay fabricated intermediate samples.
        const now = nowMilliseconds();
        if (lastAnalysisWallTimestampMs !== null &&
          now - lastAnalysisWallTimestampMs > ANALYSIS_INTERVAL_MS * 1.5) runAnalysis(now);
        lastDrawTimestampMs = timestampMs;
        renderFrame(true, timestampMs);
        if (preview) renderer.markPreview?.();
      } catch (error) {
        failRuntime(error);
        return;
      }

      animationFrameId = requestAnimationFrame(animate);
    }

    const runtime: CanvasRuntime = {
      renderStill,
      resetAnalysis() {
        if (!bus) return;
        bus.reset();
        renderer.reset();
        analysisClockMs = 0;
        lastAnalysisWallTimestampMs = null;
        lastPlaybackTimeSeconds = 0;
        resetCadence();
        renderStill();
      },
      setActive(nextActive) {
        if (nextActive) {
          resetCadence();
          scheduleAnalysis();
          scheduleAnimation();
        } else {
          stopAnimation();
          stopAnalysis();
          resetCadence();
          lastTelemetryTimestampMs = Number.NEGATIVE_INFINITY;
          renderStill();
        }
      },
    };
    runtimeRef.current = runtime;
    if (renderNowRef) renderNowRef.current = renderStill;
    if (resetAnalysisRef) resetAnalysisRef.current = runtime.resetAnalysis;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopAnimation();
        stopAnalysis();
      } else if (activeRef.current) {
        resetCadence();
        scheduleAnalysis();
        scheduleAnimation();
      } else {
        renderStill();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      stopAnimation();
      stopAnalysis();
      canvas.dataset.visualizerState = "recovering";
    };
    const handleContextRestored = () => {
      if (disposed) return;
      try {
        renderer.dispose();
        rendererRef.current = null;
        renderer = createSpectralRenderer(canvas);
        rendererRef.current = renderer;
        canvas.dataset.renderer = renderer.kind;
        canvas.dataset.visualizerState = bus ? "ready" : "waiting-for-audio";
        contextLost = false;
        resetCadence();
        failed = false;
        renderStill();
        scheduleAnalysis();
        scheduleAnimation();
      } catch (error) {
        failRuntime(error);
      }
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);

    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
        if (
          updatePreviewDimensions(
            entry.contentRect.width,
            entry.contentRect.height,
            nextPixelRatio,
          )
        ) {
          renderStill();
        }
      });
    const handleWindowResize = () => {
      const nextPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      if (resizeObserver) {
        if (
          updatePreviewDimensions(
            previewDimensions.cssWidth,
            previewDimensions.cssHeight,
            nextPixelRatio,
          )
        ) {
          renderStill();
        }
        return;
      }

      const bounds = canvas.getBoundingClientRect();
      if (updatePreviewDimensions(bounds.width, bounds.height, nextPixelRatio)) {
        renderStill();
      }
    };
    if (resizeObserver) resizeObserver.observe(canvas);
    window.addEventListener("resize", handleWindowResize, { passive: true });

    renderStill();
    if (activeRef.current) {
      scheduleAnalysis();
      scheduleAnimation();
    }

    return () => {
      disposed = true;
      stopAnimation();
      stopAnalysis();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener("resize", handleWindowResize);
      if (runtimeRef.current === runtime) runtimeRef.current = null;
      if (renderNowRef?.current === renderStill) renderNowRef.current = null;
      if (resetAnalysisRef?.current === runtime.resetAnalysis) {
        resetAnalysisRef.current = null;
      }
      bus?.dispose();
      delete canvas.dataset.renderer;
      delete canvas.dataset.visualizerState;
      delete canvas.dataset.outputMode;
      delete canvas.dataset.analysisSource;
      delete canvas.dataset.analysisSequence;
      delete canvas.dataset.scene;
      delete canvas.dataset.levelDbFs;
      delete canvas.dataset.peakLinear;
      delete canvas.dataset.crestFactor;
      delete canvas.dataset.zeroCrossingRate;
      delete canvas.dataset.centroidHz;
      delete canvas.dataset.rolloffHz;
      delete canvas.dataset.highFrequencyRatio;
      delete canvas.dataset.onsetStrength;
      delete canvas.dataset.periodicityBpm;
      delete canvas.dataset.periodicityEvidence;
      delete canvas.dataset.transientCandidateCount;
      delete canvas.dataset.chromaConcentration;
      delete canvas.dataset.dominantChroma;
      delete canvas.dataset.recurrence;
      delete canvas.dataset.similarityCount;
    };
  }, [
    analyserRef,
    canvasRef,
    mode,
    outputModeSignal,
    renderNowRef,
    resetAnalysisRef,
    sourceRevision,
  ]);

  const aspect = findAspect(settings.aspect);
  const stateLabel = active ? "active" : "paused";
  const contentLabel = scrubPreview
    ? "Paused visualization measured at the selected cue"
    : mode === "demo"
    ? `Synthetic feature preview, not measured audio, ${stateLabel}`
    : sourceProvenance === "built-in-reference"
      ? `Built-in reference signal visualization, measured through the audio analysis path, ${stateLabel}`
      : `Measured audio visualization, ${stateLabel}`;

  return (
    <canvas
      ref={canvasRef}
      className={className}
      width={aspect.width}
      height={aspect.height}
      style={{ aspectRatio: `${aspect.width} / ${aspect.height}` }}
      role="img"
      aria-label={contentLabel}
      data-prism={Boolean(settings.prism && settings.presentation === "performance")}
      data-source-provenance={mode === "demo" ? scrubPreview ? "demo-track" : "synthetic-preview" : sourceProvenance}
    >
      Audio visualization. Your browser does not support the canvas element.
    </canvas>
  );
}
