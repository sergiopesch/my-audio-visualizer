import type { CSSProperties, KeyboardEvent } from "react";
import type { SoundMap } from "@/lib/audio/sound-map";
import type { AudioCaptureSettings, AudioSourceDetails, SourceMode } from "@/hooks/useAudioEngine";
import type { ReferenceSignalDefinition } from "@/lib/audio/reference-signals";
import { PITCH_CLASS_NAMES } from "@/lib/audio/scientific-analysis";
import { ASPECTS, findScene, type VisualSettings } from "@/lib/visualizer/types";
import type { Telemetry } from "./VisualizerCanvas";

interface InspectorPanelProps {
  settings: VisualSettings;
  telemetry: Telemetry;
  previewingCue: boolean;
  sourceMode: SourceMode;
  captureSettings: AudioCaptureSettings | null;
  sourceDetails: AudioSourceDetails | null;
  referenceSignal: ReferenceSignalDefinition | null;
  trackDescription?: string;
  soundMap: SoundMap | null;
  onChange: (patch: Partial<VisualSettings>) => void;
  onReset: () => void;
  section: "settings" | "info";
}

interface ParameterSliderProps {
  id: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  display: string;
  onChange: (value: number) => void;
}

function ParameterSlider({
  id,
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  display,
  onChange,
}: ParameterSliderProps) {
  const progress = ((value - min) / (max - min)) * 100;
  return (
    <div className="parameter-row">
      <div className="parameter-label">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{display}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--range-progress": `${progress}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

function percentage(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function indexValue(value: number): string {
  return Math.max(0, Math.min(1, value)).toFixed(2);
}

function moveRadioFocus(
  event: KeyboardEvent<HTMLButtonElement>,
  currentIndex: number,
  count: number,
  select: (index: number) => void,
): void {
  let nextIndex: number | null = null;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    nextIndex = (currentIndex + 1) % count;
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    nextIndex = (currentIndex - 1 + count) % count;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = count - 1;
  }
  if (nextIndex === null) return;
  event.preventDefault();
  select(nextIndex);
  const radios = event.currentTarget
    .closest('[role="radiogroup"]')
    ?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
  radios?.[nextIndex]?.focus();
}

function sceneReadouts(
  sceneId: VisualSettings["scene"],
  telemetry: Telemetry,
): readonly [string, string][] {
  if (sceneId === "field") {
    return [
      ["Centroid", `${Math.round(telemetry.centroidHz)} Hz`],
      [
        `${Math.round(telemetry.rolloffPercent * 100)}% rolloff`,
        `${Math.round(telemetry.rolloffHz)} Hz`,
      ],
      [
        `>${Math.round(telemetry.highFrequencyCutoffHz / 1_000)} kHz power`,
        percentage(telemetry.highFrequencyRatio),
      ],
    ];
  }
  if (sceneId === "orbit") {
    return [
      [
        "Strongest class",
        telemetry.dominantChroma >= 0 ? (PITCH_CLASS_NAMES[telemetry.dominantChroma] ?? "—") : "—",
      ],
      ["Concentration", indexValue(telemetry.chromaConcentration)],
    ];
  }
  if (sceneId === "trace") {
    return [
      ["RMS level", `${telemetry.levelDbFs.toFixed(1)} dBFS`],
      ["Crest factor", `${telemetry.crestFactor.toFixed(2)}×`],
      ["Zero crossings", percentage(telemetry.zeroCrossingRate)],
    ];
  }
  if (sceneId === "lattice") {
    return [
      ["Onset index", indexValue(telemetry.onsetStrength)],
      [
        "Period candidate",
        telemetry.periodicityBpm > 0 ? `${telemetry.periodicityBpm.toFixed(1)} BPM-eq.` : "Gathering…",
      ],
      [
        "Evidence / events",
        `${indexValue(telemetry.periodicityEvidence)} / ${telemetry.transientCandidateCount}`,
      ],
    ];
  }
  return [
    ["Recurrence", indexValue(telemetry.recurrence)],
    ["History", `${(telemetry.similarityCount / 8).toFixed(1)} s`],
    ["Matrix", `${telemetry.similarityCount} / 64`],
  ];
}

function settingState(value: boolean | undefined): string {
  if (value === undefined) return "not reported";
  return value ? "on" : "off";
}

export function InspectorPanel({
  settings,
  telemetry,
  previewingCue,
  sourceMode,
  captureSettings,
  sourceDetails,
  referenceSignal,
  soundMap,
  trackDescription,
  onChange,
  onReset,
  section,
}: InspectorPanelProps) {
  const scene = findScene(settings.scene);
  const readouts = sceneReadouts(scene.id, telemetry);
  const windowMilliseconds =
    telemetry.sampleRate > 0 ? (telemetry.fftSize / telemetry.sampleRate) * 1_000 : 0;

  return (
    <aside className="inspector-panel" aria-label="View details and controls">
      {section === "settings" ? (
        <>
          <div className="presentation">
            {(["performance", "analysis"] as const).map((mode) => (
              <button
                type="button"
                key={mode}
                aria-pressed={settings.presentation === mode}
                onClick={() => onChange({ presentation: mode })}
              >
                {mode === "analysis" ? "Analysis" : "Performance"}
              </button>
            ))}
          </div>
          <p className="panel-caption">
            {settings.presentation === "performance"
              ? "Particles follow the sound and playback clock."
              : "See the original signal plots with fixed reference marks."}
          </p>
          <details className="inspector-details" open>
            <summary>
              Appearance <span>04 controls</span>
            </summary>
            <div className="parameter-stack">
              <ParameterSlider
                id="sensitivity-control"
                label="Sensitivity"
                value={settings.sensitivity}
                min={0.45}
                max={2.2}
                step={0.05}
                display={`${settings.sensitivity.toFixed(2)}×`}
                onChange={(sensitivity) => onChange({ sensitivity })}
              />
              <ParameterSlider
                id="intensity-control"
                label="Intensity"
                value={settings.intensity}
                display={`${Math.round(settings.intensity * 100)}`}
                onChange={(intensity) => onChange({ intensity })}
              />
              <ParameterSlider
                id="bloom-control"
                label="Glow"
                value={settings.bloom}
                display={`${Math.round(settings.bloom * 100)}`}
                onChange={(bloom) => onChange({ bloom })}
              />
              <ParameterSlider
                id="detail-control"
                label="Detail"
                value={settings.detail}
                display={`${Math.round(settings.detail * 100)}`}
                onChange={(detail) => onChange({ detail })}
              />
            </div>
          </details>

          <details className="inspector-details" open>
            <summary>
              Frame &amp; comfort <span>{settings.aspect}</span>
            </summary>
            <div className="aspect-grid" role="radiogroup" aria-label="Canvas aspect ratio">
              {ASPECTS.map((aspect, index) => (
                <button
                  key={aspect.id}
                  type="button"
                  role="radio"
                  aria-label={aspect.ratio}
                  aria-checked={settings.aspect === aspect.id}
                  tabIndex={settings.aspect === aspect.id ? 0 : -1}
                  className={settings.aspect === aspect.id ? "is-active" : ""}
                  onClick={() => onChange({ aspect: aspect.id })}
                  onKeyDown={(event) =>
                    moveRadioFocus(event, index, ASPECTS.length, (nextIndex) =>
                      onChange({ aspect: ASPECTS[nextIndex].id }),
                    )
                  }
                >
                  <i className={`aspect-icon aspect-${aspect.id}`} aria-hidden="true" />
                  <span>{aspect.ratio}</span>
                </button>
              ))}
            </div>
            <div className="safety-row">
              <div>
                <strong>Visual comfort</strong>
                <small>Reduce glow and highlight contrast</small>
              </div>
              <button
                type="button"
                className={`switch-control${settings.highlightCompression ? " is-on" : ""}`}
                role="switch"
                aria-checked={settings.highlightCompression}
                aria-label="Visual comfort mode"
                onClick={() =>
                  onChange({
                    highlightCompression: !settings.highlightCompression,
                  })
                }
              >
                <span />
              </button>
            </div>
          </details>

          <button type="button" onClick={onReset} className="text-button">
            Reset settings
          </button>
        </>
      ) : (
        <>
          <section className="inspector-scene-note" aria-live="polite">
            <p className="eyebrow">{previewingCue ? "PAUSED CUE PREVIEW" : sourceMode === "none" ? "SYNTHETIC PREVIEW" : scene.claimId}</p>
            {previewingCue && (
              <p>Measured from the audio at the playhead using up to eight seconds of preceding sound. Live playback can differ.</p>
            )}
            {!previewingCue && sourceMode === "none" && (
              <p>
                The opening movement uses simulated features. Press Play to analyze the demo track or
                open your own audio.
              </p>
            )}
            <p>
              {settings.presentation === "analysis"
                ? scene.mapping
                : "Performance mode interprets the signal as moving particles. Select Analysis in visual settings for the measurement plot."}
            </p>
            {trackDescription && <p>{trackDescription}</p>}
            {settings.presentation === "performance" && settings.prism && (
              <p>
                Prism maps brighter spectra to warmer colors. Bass swells the Auditory Field shell,
                mids deepen its folds and treble adds ripples. These are artistic choices.
              </p>
            )}
            <p>{scene.description}</p>
            <div className="scene-question">
              <span>ASKS</span>
              <strong>{scene.question}</strong>
            </div>
          </section>

          <dl
            className="science-readouts"
            aria-label={previewingCue ? "Cue measurements" : sourceMode === "none" ? "Synthetic preview values" : "Live measurements"}
          >
            {readouts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          {soundMap && (
            <section className="reference-experiment">
              <h3>Track profile</h3>
              <p>Estimated share of power across the track, sampled with smooth crossovers at 250 Hz and 3 kHz.</p>
              <dl>
                <div><dt>LOW</dt><dd>{percentage(soundMap.low)}</dd></div>
                <div><dt>MID</dt><dd>{percentage(soundMap.mid)}</dd></div>
                <div><dt>HIGH</dt><dd>{percentage(soundMap.high)}</dd></div>
              </dl>
              <p>Sequence uses changes in these bands, level and attacks to suggest editable scenes.
                The stage meters show the strongest live ERB band in each range on a compressed scale.</p>
            </section>
          )}
          {referenceSignal ? (
            <section className="reference-experiment" aria-labelledby="reference-experiment-title">
              <p className="eyebrow">BUILT-IN REFERENCE</p>
              <h3 id="reference-experiment-title">{referenceSignal.name}</h3>
              <p>{referenceSignal.signal}</p>
              <dl>
                <div>
                  <dt>LISTEN</dt>
                  <dd>{referenceSignal.listenFor}</dd>
                </div>
                <div>
                  <dt>WATCH</dt>
                  <dd>{referenceSignal.watchFor}</dd>
                </div>
                <div>
                  <dt>CONTROL</dt>
                  <dd>{referenceSignal.controlledVariable}</dd>
                </div>
              </dl>
            </section>
          ) : null}

          <section className="evidence-boundary" aria-labelledby="evidence-title">
            <h3 id="evidence-title">EVIDENCE BOUNDARY</h3>
            <p className="science-representation">{scene.representation}</p>
            <p className="science-limitation">
              <strong>Does not infer</strong>
              {scene.limitation}
            </p>
            <a
              className="science-link"
              href="https://github.com/sergiopesch/my-audio-visualizer/blob/main/docs/SCIENCE.md"
              target="_blank"
              rel="noreferrer"
            >
              METHOD &amp; PRIMARY SOURCES ↗
            </a>
          </section>

          <details className="inspector-details">
            <summary>Keyboard shortcuts</summary>
            <dl className="shortcut-list">
              {[
                ["Play or pause", "Space"], ["Choose scene", "1–5"], ["Edit sequence", "Q"],
                ["Undo cue edit", "Ctrl / ⌘ Z"], ["Redo cue edit", "Ctrl / ⌘ Shift Z"],
                ["Fullscreen", "F"], ["Save a snapshot", "S"], ["Render a video", "E"],
                ["Switch comparison", "A / B"],
              ].map(([action, key]) => (
                <div key={action}><dt>{action}</dt><dd><kbd>{key}</kbd></dd></div>
              ))}
            </dl>
          </details>
          {sourceMode !== "none" && (
            <details className="inspector-details">
              <summary>
                Signal provenance <span>{telemetry.sampleRate || "—"} Hz</span>
              </summary>
              <div className="provenance-copy">
                <p>
                  {telemetry.fftSize || 4_096}-sample{" "}
                  {scene.id === "trace"
                    ? "peak-preserving time-domain reduction"
                    : previewingCue ? "offline Blackman spectrum" : "browser Blackman spectrum"}
                  {windowMilliseconds > 0 ? ` · ${windowMilliseconds.toFixed(1)} ms` : ""}
                  {` · nominal ${telemetry.analysisRateHz} Hz · mono graph`}
                </p>
                {!previewingCue && telemetry.fps > 0 && (
                  <p>
                    Last second · {telemetry.measuredAnalysisHz.toFixed(1)} analyses/s ·{" "}
                    {telemetry.fps.toFixed(1)} frames/s · {telemetry.renderer === "webgl2" ? "WebGL 2" : "Canvas 2D"}
                  </p>
                )}
                {sourceMode === "file" && sourceDetails ? (
                  <p>
                    Decoded overview: {sourceDetails.sampleRate} Hz · {sourceDetails.channelCount ?? "?"}{" "}
                    ch
                    {(sourceDetails.channelCount ?? 0) > 1 ? " · analyser downmixes to mono" : ""}
                    {" · browser decode may resample"}
                  </p>
                ) : null}
                {sourceMode !== "file" && captureSettings ? (
                  <p>
                    Reported capture: {captureSettings.sampleRate ?? "?"} Hz ·{" "}
                    {captureSettings.channelCount ?? "?"} ch
                    {` · echo cancellation ${settingState(captureSettings.echoCancellation)}`}
                    {` · noise suppression ${settingState(captureSettings.noiseSuppression)}`}
                    {` · auto gain ${settingState(captureSettings.autoGainControl)}`}
                  </p>
                ) : null}
                {sourceMode !== "file" && !captureSettings && sourceDetails ? (
                  <p>
                    Analysis graph fallback: {sourceDetails.sampleRate} Hz · channel count not reported.
                  </p>
                ) : null}
              </div>
            </details>
          )}
        </>
      )}
    </aside>
  );
}
