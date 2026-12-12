import type { ReactNode, RefObject } from "react";
import { findScene, type SceneId, type VisualSettings } from "@/lib/visualizer/types";
import type { BandLevels } from "@/lib/visualizer/prism";
import { Icon } from "./Icons";

const CAPTIONS: Record<SceneId, string> = {
  field: "24 ERB bands",
  orbit: "12 chroma bins",
  trace: "Mono amplitude",
  lattice: "Onset envelope",
  contour: "8 s history",
};

interface StudioStageProps {
  containerRef: RefObject<HTMLDivElement | null>;
  visualizer: ReactNode;
  settings: VisualSettings;
  demo: boolean;
  paused: boolean;
  editing: boolean;
  onToggle: () => void;
  onPrism: () => void;
  levels: BandLevels | null;
  onInfo: () => void;
  onSettings: () => void;
  onCapture: () => void;
  onFullscreen: () => void;
}

export function StudioStage({
  containerRef,
  visualizer,
  settings,
  demo,
  paused,
  editing,
  onToggle,
  onPrism,
  levels,
  onInfo,
  onSettings,
  onCapture,
  onFullscreen,
}: StudioStageProps) {
  const scene = findScene(settings.scene);
  const analysis = settings.presentation === "analysis";
  const toggleLabel = demo
    ? paused
      ? "Play demo visualization"
      : "Pause demo visualization"
    : paused
      ? "Resume visualization"
      : "Pause visualization";
  return (
    <section
      className={`studio-stage aspect-${settings.aspect} ${analysis ? "is-analysis" : ""}`}
      ref={containerRef}
      aria-label="Visualizer stage"
    >
      <div className="stage-canvas-wrap">{visualizer}</div>
      <button type="button" className="stage-toggle" aria-label={toggleLabel} onClick={onToggle}>
        {demo && (
          <span>
            <Icon name={paused ? "play" : "pause"} size={16} />
            Synthetic preview
          </span>
        )}
      </button>
      <div className="stage-overlay">
        <div className="stage-heading">
          <h1>
            {scene.name}
            <button
              type="button"
              onClick={onInfo}
              aria-label="About this scene"
              title="About this scene"
            >
              <Icon name="info" size={21} />
            </button>
          </h1>
          {editing && <p className="editing-label">Scene sequence editing</p>}
          <p>
            {scene.shortName}
            <span>/</span>
            {CAPTIONS[scene.id]}
          </p>
        </div>
        <div className="stage-actions">
          {!analysis && (
            <button
              type="button" className="prism-toggle" aria-label="Prism"
              aria-pressed={Boolean(settings.prism)}
              title="Prism · Turn spectral color and resonance on or off"
              onClick={onPrism}
            >
              <Icon name="prism" /><span>Prism</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSettings}
            aria-label="Visual settings"
            title="Visual settings"
          >
            <Icon name="settings" />
          </button>
          <button
            type="button"
            onClick={onCapture}
            aria-label="Capture image or video"
            title="Capture image or video"
          >
            <Icon name="camera" size={23} />
          </button>
          <button
            type="button"
            onClick={onFullscreen}
            aria-label="Open visualizer fullscreen"
            title="Fullscreen (F)"
          >
            <Icon name="expand" size={23} />
          </button>
        </div>
      </div>
      {levels && !analysis && (
        <div className="band-monitor" aria-label="Live spectrum">
          {["Low", "Mid", "High"].map((label, i) =>
            <label key={label}>{label}<meter min="0" max="1" value={levels[i]} /></label>
          )}
        </div>
      )}
      <button
        type="button"
        className="leave-fullscreen"
        onClick={onFullscreen}
        aria-label="Exit fullscreen"
      >
        <Icon name="close" />
      </button>
    </section>
  );
}
