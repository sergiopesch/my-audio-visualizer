"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import dynamic from "next/dynamic";
import { DEMO_DURATION_SECONDS, demoPeaks } from "@/lib/audio/demo-track";
import { LIBRARY, renderLibraryTrack } from "@/lib/audio/library";
import type { LibraryId } from "@/lib/audio/library-data";
import { renderDemoTrack } from "@/lib/audio/render-demo";
import { BLUE_HOUR_CUES, sceneAt, sequenceForFile } from "@/lib/visualizer/sequence";
import { activeCue, assignScene, historyFor, revise } from "@/lib/visualizer/arrange";
import { decodeScore, type Score } from "@/lib/visualizer/score";
import secondCut from "../../../docs/Blue-Hour-Second-Cut.json";
import { canRenderOffline } from "@/lib/export/offline";
import { useStudioShortcuts } from "@/hooks/useStudioShortcuts";
import { useScrubPreview } from "@/hooks/useScrubPreview";
import { useOfflineRender } from "@/hooks/useOfflineRender";
import { SequenceEditor } from "./SequenceEditor";
import { StudioDialog } from "./StudioDialog";
import { useAudioEngine } from "@/hooks/useAudioEngine";
import { useCanvasRecorder } from "@/hooks/useCanvasRecorder";
import {
  createReferenceSignalFile,
  findReferenceSignal,
  type ReferenceSignalId,
} from "@/lib/audio/reference-signals";
import {
  findScene,
  DEFAULT_VISUAL_SETTINGS,
  type SceneId,
  type VisualSettings,
} from "@/lib/visualizer/types";
import { ExportDialog } from "./ExportDialog";
import { Icon } from "./Icons";
import { InspectorPanel } from "./InspectorPanel";
import { SceneRail } from "./SceneRail";
import { SourcePicker } from "./SourcePicker";
import { StudioHeader } from "./StudioHeader";
import { StudioStage } from "./StudioStage";
import { TransportBar } from "./TransportBar";
import { VisualizerCanvas, type Telemetry } from "./VisualizerCanvas";

const CompareDialog = dynamic(() => import("./CompareDialog").then((module) => module.CompareDialog));
const DEMO_PEAKS = Array.from(demoPeaks());
type Panel = "settings" | "info" | "tracks" | "link" | "capture" | "compare" | null;

const INITIAL_TELEMETRY: Telemetry = {
  renderer: "canvas2d",
  bandLevels: [0, 0, 0],
  energy: 0,
  peak: 0,
  crestFactor: 0,
  levelDbFs: -100,
  zeroCrossingRate: 0,
  onsetStrength: 0,
  centroidHz: 0,
  rolloffHz: 0,
  highFrequencyCutoffHz: 3_000,
  rolloffPercent: 0.85,
  highFrequencyRatio: 0,
  chromaConcentration: 0,
  dominantChroma: -1,
  periodicityBpm: 0,
  periodicityEvidence: 0,
  pulsePhase: 0,
  rhythmEvidenceSeconds: 0,
  transientCandidateCount: 0,
  recurrence: 0,
  similarityCount: 0,
  analysisRateHz: 50,
  sampleRate: 0,
  fftSize: 0,
  silent: true,
  fps: 0,
  measuredAnalysisHz: 0,
};

const ACCEPTED_AUDIO = "audio/*,.aac,.aif,.aiff,.flac,.m4a,.mp3,.oga,.ogg,.opus,.wav,.wave,.webm";

function saveCanvasSnapshot(canvas: HTMLCanvasElement, fileName: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const stem = fileName.replace(/\.[^/.]+$/, "") || "audio-visualizer";
    anchor.href = url;
    anchor.download = `${stem}-frame.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }, "image/png");
}

export function AudioVisualizerStudio() {
  const {
    audioRef,
    analyserRef,
    sourceMode,
    status: audioStatus,
    hasSource,
    fileName,
    duration,
    currentTime,
    isPlaying,
    waveformPeaks,
    soundMap,
    error: audioError,
    isLive,
    captureSettings,
    sourceDetails,
    loadFile,
    startSystemCapture: beginSystemCapture,
    startMicrophone: beginMicrophone,
    play,
    pause,
    togglePlayback,
    volume,
    stop,
    setVolume,
    dismissError,
    primeAudio,
    seek,
    reset: resetAudio,
    getPlaybackTime,
    getCaptureStream,
    getSourceFile,
  } = useAudioEngine();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const outputModeSignalRef = useRef<"preview" | "export">("preview");
  const renderNowRef = useRef<(() => void) | null>(null);
  const resetAnalysisRef = useRef<(() => void) | null>(null);

  const [settings, setSettings] = useState<VisualSettings>(DEFAULT_VISUAL_SETTINGS);
  const [telemetry, setTelemetry] = useState<Telemetry>(INITIAL_TELEMETRY);
  const [panel, setPanel] = useState<Panel>(null);
  const [loop, setLoop] = useState(false);
  const [demoTrack, setDemoTrack] = useState(false);
  const [trackOrigin, setTrackOrigin] = useState<LibraryId | "link" | null>(null);
  const [startingLink, setStartingLink] = useState("");
  const [preparingTrack, setPreparingTrack] = useState(false);
  const [autoSequence, setAutoSequence] = useState(false);
  const [editing, setEditing] = useState(false);
  const [history, dispatch] = useReducer(revise, {
    cues: [], fade: DEFAULT_VISUAL_SETTINGS.transitionSeconds,
  }, historyFor);
  const clearSequence = useCallback(() => {
    setAutoSequence(false);
    setEditing(false);
    dispatch({ type: "load", value: { cues: [], fade: DEFAULT_VISUAL_SETTINGS.transitionSeconds } });
  }, []);
  const { reset: resetFilm, start: startFilm, ...film } = useOfflineRender();
  const [preferFilm, setPreferFilm] = useState(true);
  const [frameEncoder, setFrameEncoder] = useState(false);
  useEffect(() => setFrameEncoder(canRenderOffline()), []);
  const [demoPosition, setDemoPosition] = useState(0);
  const [sourceRevision, setSourceRevision] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [outputPrimed, setOutputPrimed] = useState(false);
  const [demoPaused, setDemoPaused] = useState(false);
  const [loadingReference, setLoadingReference] = useState<ReferenceSignalId | null>(null);
  const [activeReferenceId, setActiveReferenceId] = useState<ReferenceSignalId | null>(null);
  const [uiError, setUiError] = useState<string | null>(null);

  const seekWithAnalysisReset = useCallback(
    (timeSeconds: number) => {
      resetAnalysisRef.current?.();
      seek(timeSeconds);
    },
    [seek],
  );

  const {
    status: recorderStatus,
    progress: recorderProgress,
    elapsed: recorderElapsed,
    error: recorderError,
    notice: recorderNotice,
    downloadUrl,
    mimeType: recorderMimeType,
    extension,
    start: startRecording,
    stop: stopRecording,
    cancel: cancelRecording,
    reset: resetRecording,
  } = useCanvasRecorder({
    canvasRef,
    audioRef,
    sourceMode,
    isPlaying,
    duration,
    getPlaybackTime,
    getCaptureStream,
    play,
    pause,
    seek: seekWithAnalysisReset,
  });

  const updateSettings = useCallback((patch: Partial<VisualSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  const busy = audioStatus === "loading" || loadingReference !== null || preparingTrack;
  const finishSourceChange = useCallback(
    (referenceId: ReferenceSignalId | null = null, demo = false) => {
      resetRecording();
      setDemoTrack(demo);
      setTrackOrigin(null);
      resetFilm();
      if (!demo) clearSequence();
      setDemoPosition(0);
      setPanel(null);
      setTelemetry(INITIAL_TELEMETRY);
      setSourceRevision((revision) => revision + 1);
      setActiveReferenceId(referenceId);
      setUiError(null);
    },
    [clearSequence, resetFilm, resetRecording],
  );

  const loadDemo = useCallback(
    async (action: "play" | "export") => {
      setUiError(null);
      setPreparingTrack(true);
      try {
        const [ready, track] = await Promise.all([primeAudio(), renderDemoTrack()]);
        if (!ready || !(await loadFile(track))) return;
        finishSourceChange(null, true);
        if (action === "play") {
          if (demoPosition) seek(demoPosition);
          await play();
        } else {
          setExportOpen(true);
        }
      } catch {
        setUiError("Blue Hour could not be generated. Try opening an audio file.");
      } finally {
        setPreparingTrack(false);
      }
    },
    [demoPosition, finishSourceChange, loadFile, play, primeAudio, seek],
  );

  // Prepare the replacement before releasing the current source. A track's
  // identity comes from its entry point, never from a file name or URL.
  const playFromLibrary = async (source: LibraryId | "blueHour" | File) => {
    const linked = typeof source !== "string";
    const track = LIBRARY.find(({ id }) => id === source);
    setPreparingTrack(true);
    setPanel(null);
    setUiError(null);
    try {
      const [ready, file] = await Promise.all([
        linked ? true : primeAudio(),
        linked ? source : source === "blueHour" ? renderDemoTrack() : renderLibraryTrack(source),
      ]);
      if (!ready || !(await loadFile(file))) return;
      finishSourceChange(null, source === "blueHour");
      if (source === "blueHour") clearSequence();
      setTrackOrigin(linked ? "link" : track?.id ?? null);
      setAutoSequence(linked);
      updateSettings({
        scene: track?.scene ?? "field",
        presentation: "performance",
        prism: source !== "blueHour",
      });
      await play();
    } catch {
      setUiError("This track could not be prepared. Choose another track or open an audio file.");
    } finally {
      setPreparingTrack(false);
    }
  };

  const importFile = useCallback(
    async (file: File, referenceId: ReferenceSignalId | null = null) => {
      const loaded = await loadFile(file);
      if (loaded) finishSourceChange(referenceId);
      return loaded;
    },
    [finishSourceChange, loadFile],
  );

  const openReferenceSignal = useCallback(
    async (id: ReferenceSignalId) => {
      const reference = findReferenceSignal(id);
      setLoadingReference(id);
      setUiError(null);
      try {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const loaded = await importFile(createReferenceSignalFile(id), id);
        if (loaded) updateSettings({ scene: reference.scene, presentation: "analysis" });
      } catch {
        setUiError("The reference signal could not be generated in this browser.");
      } finally {
        setLoadingReference(null);
      }
    },
    [importFile, updateSettings],
  );

  const startSystemCapture = useCallback(async (withPrism = false) => {
    const started = await beginSystemCapture();
    if (started) {
      finishSourceChange();
      if (withPrism) updateSettings({ scene: "field", presentation: "performance", prism: true });
    }
  }, [beginSystemCapture, finishSourceChange, updateSettings]);

  const startMicrophone = useCallback(async () => {
    const started = await beginMicrophone();
    if (started) finishSourceChange();
  }, [beginMicrophone, finishSourceChange]);

  const acceptLocalFile = useCallback((file: File | undefined) => {
    if (!file || busy || exportOpen || (panel && panel !== "tracks" && panel !== "link")) return;
    setPanel(null);
    void importFile(file);
  }, [busy, exportOpen, importFile, panel]);

  const handleFileInput = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      acceptLocalFile(file);
    },
    [acceptLocalFile],
  );

  const exitStudio = useCallback(() => {
    setPanel(null);
    setDemoPosition(0);
    setDemoTrack(false);
    setTrackOrigin(null);
    clearSequence();
    resetFilm();
    updateSettings({ presentation: "performance", prism: false });
    cancelRecording();
    resetAnalysisRef.current?.();
    outputModeSignalRef.current = "preview";
    setOutputPrimed(false);
    setExportOpen(false);
    setLoadingReference(null);
    setActiveReferenceId(null);
    resetAudio();
    setSourceRevision((revision) => revision + 1);
    setTelemetry(INITIAL_TELEMETRY);
    setUiError(null);
  }, [cancelRecording, clearSequence, resetAudio, resetFilm, updateSettings]);

  const beginRecording = useCallback(() => {
    outputModeSignalRef.current = "export";
    setOutputPrimed(true);
    renderNowRef.current?.();
    void startRecording({ fps: 30, fromStart: true });
  }, [startRecording]);

  useEffect(() => {
    if (sourceMode === "none" && recorderStatus === "idle" && film.status === "idle") {
      setExportOpen(false);
    }
    if (sourceMode === "none" || recorderStatus === "ready" || recorderStatus === "error") {
      outputModeSignalRef.current = "preview";
      setOutputPrimed(false);
      renderNowRef.current?.();
    }
  }, [recorderStatus, sourceMode, film.status]);

  const requestFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (!stage.requestFullscreen) {
      setUiError("Fullscreen is unavailable in this browser.");
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    void stage.requestFullscreen().catch(() => {
      setUiError("Fullscreen could not be opened in this browser.");
    });
  }, []);

  const takeSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    outputModeSignalRef.current = "export";
    renderNowRef.current?.();
    saveCanvasSnapshot(canvas, fileName ?? "AV01");
    outputModeSignalRef.current = "preview";
    renderNowRef.current?.();
    setPanel(null);
  }, [fileName]);

  const openExport = useCallback(() => {
    setUiError(null);
    if (busy) return;
    setPanel(null);
    if (hasSource) setExportOpen(true);
    else void loadDemo("export");
  }, [busy, hasSource, loadDemo]);

  const demo = !hasSource || demoTrack;
  const trackTime = hasSource ? currentTime : demoPosition;
  const trackDuration = hasSource ? duration : DEMO_DURATION_SECONDS;
  const seekTrack = hasSource ? seekWithAnalysisReset : setDemoPosition;
  const cues = useMemo(() => {
    if (history.present.cues.length) return history.present.cues;
    return demo ? BLUE_HOUR_CUES : soundMap?.cues ?? sequenceForFile(waveformPeaks, duration);
  }, [demo, duration, history.present.cues, soundMap, waveformPeaks]);
  const sequence = autoSequence && !isLive ? cues : undefined;
  const scene = sequence ? sceneAt(sequence, trackTime, settings.scene) : settings.scene;
  const visibleSettings = useMemo(
    () => ({ ...settings, scene, transitionSeconds: history.present.fade }),
    [settings, scene, history.present.fade],
  );

  const scrubPreview = useScrubPreview({
    enabled: editing && !isLive && !exportOpen && trackDuration <= 600 &&
      settings.presentation === "performance",
    time: isPlaying || busy ? null : trackTime,
    revision: sourceRevision,
    getSourceFile,
  });

  const applyScore = (score: Score) => {
    dispatch({ type: "load", value: { cues: score.cues, fade: score.settings.transitionSeconds } });
    setAutoSequence(score.cues.length > 0);
    setSettings(score.settings);
    setUiError(null);
  };

  const openSecondCut = () => {
    // Reuse the downloadable score so the studio and command-line film stay in sync.
    const score = decodeScore(JSON.stringify(secondCut), DEMO_DURATION_SECONDS);
    exitStudio();
    applyScore(score);
    setEditing(true);
  };

  const toggleSequence = () => {
    if (autoSequence) updateSettings({ scene });
    setAutoSequence(!autoSequence);
  };

  const toggleEditor = useCallback(() => {
    if (busy || isLive || !trackDuration) return;
    if (!editing) setAutoSequence(true);
    setEditing(!editing);
  }, [busy, editing, isLive, trackDuration]);

  const selectScene = useCallback(
    (id: SceneId) => {
      if (editing && sequence) {
        const revised = assignScene(sequence, activeCue(sequence, trackTime), id);
        if (revised !== sequence) {
          dispatch({ type: "edit", value: { cues: revised, fade: history.present.fade } });
        }
        return;
      }
      setAutoSequence(false);
      updateSettings({ scene: id });
    },
    [editing, history.present.fade, sequence, trackTime, updateSettings],
  );

  const filmAvailable = frameEncoder && sourceMode === "file" &&
    settings.presentation === "performance" && duration > 0 && duration <= 600;
  const offline = film.status !== "idle" ||
    (preferFilm && filmAvailable && recorderStatus === "idle");
  const beginFilm = () => {
    if (isPlaying) pause();
    void startFilm(getSourceFile(), visibleSettings, sequence ?? []);
  };

  const togglePrimaryPlayback = useCallback(() => {
    if (busy) return;
    if (!hasSource) {
      void loadDemo("play");
      return;
    }
    if (sourceMode === "file" && !isPlaying) {
      const audioElement = audioRef.current;
      const playbackPosition = audioElement?.currentTime ?? currentTime;
      const replayingFromEnd =
        Boolean(audioElement?.ended) || (duration > 0 && playbackPosition >= duration - 0.05);
      if (replayingFromEnd) resetAnalysisRef.current?.();
    }
    return togglePlayback();
  }, [
    audioRef,
    busy,
    currentTime,
    duration,
    hasSource,
    isPlaying,
    loadDemo,
    sourceMode,
    togglePlayback,
  ]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pauseForReducedMotion = () => {
      if (mediaQuery.matches) setDemoPaused(true);
    };
    pauseForReducedMotion();
    mediaQuery.addEventListener("change", pauseForReducedMotion);
    return () => mediaQuery.removeEventListener("change", pauseForReducedMotion);
  }, []);

  useStudioShortcuts({
    enabled: !busy && !exportOpen && !panel,
    editing,
    canUndoEdit: editing && autoSequence,
    onHistory: type => dispatch({ type }),
    onToggleEditor: toggleEditor,
    onPlayback: togglePrimaryPlayback,
    onFullscreen: requestFullscreen,
    onSnapshot: takeSnapshot,
    onExport: openExport,
    onScene: selectScene,
    onPaste: text => {
      setStartingLink(text);
      setPanel("link");
    },
  });

  const handleDragEnter = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current += 1;
    if (event.dataTransfer.types.includes("Files")) setDragging(true);
  }, []);

  const handleDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);
      acceptLocalFile(event.dataTransfer.files?.[0]);
    },
    [acceptLocalFile],
  );

  const sequenceControl = !isLive && (
    <div className="sequence-control">
      <div>
        <strong>Sequence scenes</strong>
        <p>
          {editing
            ? "Choose a scene below the timeline to change the current cue."
            : "Use Sequence in the header to edit scene timing and fades."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label="Sequence scenes"
        aria-checked={autoSequence}
        className={`switch-control${autoSequence ? " is-on" : ""}`}
        onClick={toggleSequence}
      >
        <span />
      </button>
    </div>
  );

  const libraryTrack = LIBRARY.find(({ id }) => id === trackOrigin);
  const linked = trackOrigin === "link";

  const visualizer = (
    <VisualizerCanvas
      canvasRef={canvasRef}
      analyserRef={analyserRef}
      settings={visibleSettings}
      sequence={hasSource && (!editing || isPlaying) ? sequence : undefined}
      mode={hasSource ? "live" : "demo"}
      sourceProvenance={
        activeReferenceId ? "built-in-reference" : demoTrack ? "demo-track"
          : libraryTrack ? "library-track" : linked ? "linked-track" : "user-source"
      }
      active={hasSource ? isPlaying : !busy && !scrubPreview && !demoPaused && (!panel || panel === "info" || panel === "settings")}
      scrubPreview={scrubPreview}
      sourceRevision={sourceRevision}
      getPlaybackTime={getPlaybackTime}
      onTelemetry={setTelemetry}
      className="stage-canvas"
      outputModeSignal={outputModeSignalRef}
      renderNowRef={renderNowRef}
      resetAnalysisRef={resetAnalysisRef}
      outputMode={
        (outputPrimed && recorderStatus !== "ready" && recorderStatus !== "error") ||
        recorderStatus === "preparing" ||
        recorderStatus === "recording"
          ? "export"
          : "preview"
      }
    />
  );

  const error = uiError ?? audioError;
  useEffect(() => {
    if (error) setPanel(null);
  }, [error]);
  useEffect(() => {
    if (panel !== "link") setStartingLink("");
  }, [panel]);
  const reference = activeReferenceId ? findReferenceSignal(activeReferenceId) : null;
  const title = demo
    ? "Blue Hour"
    : (libraryTrack?.title ?? reference?.name ?? fileName ?? (sourceMode === "microphone" ? "Microphone" : "System audio"));
  const subtitle = demo
    ? "Demo track"
    : libraryTrack?.focus ?? (linked ? "Audio link" : reference
      ? "Built-in reference"
      : isLive
        ? "Live input"
        : "Local file");
  const closePanel = () => setPanel(null);
  const openTracks = () => {
    setStartingLink("");
    setPanel("tracks");
  };
  const chooseFile = () => {
    setPanel(null);
    fileInputRef.current?.click();
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      <main className={editing ? "studio-shell is-editing" : "studio-shell"}>
        <StudioHeader
          busy={busy}
          editing={editing}
          hasSequence={Boolean(sequence)}
          canSequence={!isLive && trackDuration > 0}
          onSequence={toggleEditor}
          onTracks={openTracks}
          onLink={() => { setStartingLink(""); setPanel("link"); }}
          onChooseFile={chooseFile}
          onSystemCapture={() => void startSystemCapture()}
          onMicrophone={() => void startMicrophone()}
          onCompare={() => {
            if (isPlaying) pause();
            setPanel("compare");
          }}
        />
        <StudioStage
          containerRef={stageRef}
          visualizer={visualizer}
          settings={visibleSettings}
          demo={!hasSource && !scrubPreview}
          editing={editing}
          paused={hasSource || scrubPreview ? !isPlaying : demoPaused}
          onToggle={() =>
            hasSource || scrubPreview ? void togglePrimaryPlayback() : setDemoPaused((paused) => !paused)
          }
          levels={hasSource || scrubPreview ? telemetry.bandLevels : null}
          onPrism={() => updateSettings({ prism: !settings.prism })}
          onInfo={() => setPanel("info")}
          onSettings={() => setPanel("settings")}
          onCapture={() => setPanel("capture")}
          onFullscreen={requestFullscreen}
        />
        <TransportBar
          title={title}
          subtitle={subtitle}
          busy={busy}
          live={isLive}
          isPlaying={isPlaying}
          currentTime={trackTime}
          duration={trackDuration}
          sequence={sequence}
          peaks={demo ? DEMO_PEAKS : waveformPeaks}
          volume={volume}
          loop={loop}
          onLoop={() => setLoop(!loop)}
          onVolume={setVolume}
          onChoose={openTracks}
          onPlayPause={() => void togglePrimaryPlayback()}
          onStop={exitStudio}
          onSeek={seekTrack}
        />
        {editing && (
          <SequenceEditor
            history={history}
            cues={cues}
            settings={visibleSettings}
            time={trackTime}
            duration={trackDuration}
            playing={isPlaying}
            enabled={autoSequence}
            onEdit={dispatch}
            onClose={toggleEditor}
            onToggle={toggleSequence}
            onSeek={seekTrack}
            onError={setUiError}
            onLoad={(score) => {
              if (isPlaying) pause();
              seekTrack(0);
              applyScore(score);
            }}
          />
        )}
        <SceneRail value={visibleSettings.scene} onChange={selectScene} />
        {error && (
          <div className="studio-error-banner" role="alert">
            {error}
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => {
                if (uiError) setUiError(null);
                else dismissError();
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      </main>

      {panel === "compare" && (
        <CompareDialog onClose={closePanel} initialScene={visibleSettings.scene} volume={volume} />
      )}
      {(panel === "settings" || panel === "info") && (
        <StudioDialog
          title={panel === "settings" ? "Visual settings" : findScene(visibleSettings.scene).name}
          drawer
          onClose={closePanel}
        >
          {panel === "settings" && sequenceControl}
          <InspectorPanel
            section={panel}
            settings={visibleSettings}
            telemetry={telemetry}
            previewingCue={Boolean(scrubPreview)}
            sourceMode={sourceMode}
            captureSettings={captureSettings}
            sourceDetails={sourceDetails}
            referenceSignal={reference}
            trackDescription={libraryTrack?.description}
            soundMap={demo || reference ? null : soundMap}
            onChange={updateSettings}
            onReset={() => {
              setSettings({ ...DEFAULT_VISUAL_SETTINGS, scene: visibleSettings.scene });
            }}
          />
        </StudioDialog>
      )}
      {(panel === "tracks" || panel === "link") && (
        <StudioDialog title="Track library" focusLink={panel === "link"} onClose={closePanel}>
          <SourcePicker
            startingLink={startingLink}
            primeAudio={primeAudio}
            onChooseTrack={playFromLibrary}
            onChooseLink={playFromLibrary}
            onSystem={() => { setPanel(null); void startSystemCapture(true); }}
            onStop={
              hasSource
                ? () => {
                    if (isLive) exitStudio();
                    else {
                      stop();
                      resetAnalysisRef.current?.();
                      setPanel(null);
                    }
                  }
                : undefined
            }
            onChooseSecondCut={openSecondCut}
            onChooseFile={chooseFile}
            onChooseReference={(id) => {
              setPanel(null);
              void openReferenceSignal(id);
            }}
          />
        </StudioDialog>
      )}
      {panel === "capture" && (
        <StudioDialog title="Capture" onClose={closePanel}>
          {sequenceControl}
          <div className="track-picker">
            <button type="button" onClick={takeSnapshot}>
              <Icon name="camera" />
              <strong>Save a PNG snapshot</strong>
              <small>S</small>
            </button>
            <button type="button" onClick={openExport} disabled={busy}>
              <Icon name="video" />
              <strong>Render video with audio</strong>
              <small>E</small>
            </button>
            <p>
              {hasSource
                ? "Snapshots save only the artwork. Videos include the original audio."
                : "Save the synthetic preview or render a video from the Blue Hour demo track."}
            </p>
          </div>
        </StudioDialog>
      )}

      <input
        ref={fileInputRef}
        className="sr-only"
        type="file"
        accept={ACCEPTED_AUDIO}
        onChange={handleFileInput}
      />
      <audio
        ref={audioRef}
        className="sr-only"
        preload="metadata"
        loop={loop && !exportOpen}
        onSeeked={(event) => {
          if (event.currentTarget.loop && event.currentTarget.currentTime < 0.15)
            resetAnalysisRef.current?.();
        }}
      />

      {dragging ? (
        <div className="drop-overlay" role="presentation">
          <div className="drop-overlay-inner">
            <Icon name="upload" size={42} />
            <strong>Drop signal to open</strong>
            <small>The file stays in this browser.</small>
          </div>
        </div>
      ) : null}

      {exportOpen && (
        <ExportDialog
          sourceMode={sourceMode}
          canRenderFilm={filmAvailable}
          offline={offline}
          onModeChange={(selected) => {
            resetFilm();
            resetRecording();
            setPreferFilm(selected);
          }}
          status={offline ? film.status : recorderStatus}
          progress={offline ? film.progress : recorderProgress}
          elapsed={offline ? film.progress * duration : recorderElapsed}
          error={offline ? film.error : recorderError}
          notice={offline ? null : recorderNotice}
          downloadUrl={offline ? film.downloadUrl : downloadUrl}
          mimeType={offline ? "video/webm" : recorderMimeType}
          extension={offline ? "webm" : extension}
          fileName={fileName ?? "live-signal"}
          aspect={settings.aspect}
          onAspectChange={(aspect) => updateSettings({ aspect })}
          onStart={offline ? beginFilm : beginRecording}
          onStop={stopRecording}
          onCancel={() => {
            if (offline) return resetFilm();
            outputModeSignalRef.current = "preview";
            setOutputPrimed(false);
            cancelRecording();
          }}
          onReset={() => {
            if (offline) return resetFilm();
            outputModeSignalRef.current = "preview";
            setOutputPrimed(false);
            resetRecording();
          }}
          onClose={() => {
            if (sourceMode === "none") {
              resetRecording();
              resetFilm();
            }
            setExportOpen(false);
          }}
        />
      )}
    </div>
  );
}
