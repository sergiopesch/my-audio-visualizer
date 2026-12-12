"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ExperimentCheck, ExperimentResult } from "@/lib/audio/experiments";
import { SCENES, type SceneId } from "@/lib/visualizer/types";
import { Icon } from "./Icons";
import styles from "./CompareDialog.module.css";

interface CompareDialogProps {
  initialScene: SceneId;
  volume: number;
  onClose: () => void;
}

type Readout = ExperimentResult | "failed";

/** Each pair is measured once per dialog. Closing it also drops the WAV files. */
function useExperiment(scene: SceneId) {
  const [cache, setCache] = useState<Partial<Record<SceneId, Readout>>>({});
  const result = cache[scene];

  useEffect(() => {
    if (result) return;
    let active = true;
    let worker: Worker | undefined;
    const finish = (value: Readout) => {
      if (active) setCache((current) => ({ ...current, [scene]: value }));
    };
    const fallback = async () => {
      try {
        const { runExperiment } = await import("@/lib/audio/experiments");
        if (active) finish(runExperiment(scene));
      } catch {
        finish("failed");
      }
    };
    try {
      worker = new Worker(new URL("../../lib/audio/experiment.worker.ts", import.meta.url));
      worker.onmessage = (event: MessageEvent<ExperimentResult>) => finish(event.data);
      worker.onerror = (event) => {
        event.preventDefault();
        worker?.terminate();
        void fallback();
      };
      worker.postMessage(scene);
    } catch {
      void fallback();
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [scene, result]);
  return result;
}

// X coordinates use bin centres for discrete measures, elapsed time otherwise.
const TICKS: Record<SceneId, readonly [number, string][]> = {
  field: [1, 6, 12, 18, 24].map((band) => [(band - 0.5) / 24, String(band)]),
  orbit: [
    [0.5 / 12, "C"],
    [2.5 / 12, "D"],
    [4.5 / 12, "E"],
    [5.5 / 12, "F"],
    [7.5 / 12, "G"],
    [9.5 / 12, "A"],
    [11.5 / 12, "B"],
  ],
  trace: [
    [0, "0"],
    [0.5, "5.33"],
    [1, "10.67"],
  ],
  lattice: [
    [0, "0"],
    [0.25, "2"],
    [0.5, "4"],
    [0.75, "6"],
    [1, "8"],
  ],
  contour: [
    [0, "0"],
    [0.25, "2"],
    [0.5, "4"],
    [0.75, "6"],
    [1, "8"],
  ],
};

function Plot({
  series,
  scene,
  type,
}: {
  series: readonly number[];
  scene: SceneId;
  type: ExperimentResult["plotType"];
}) {
  const step = 320 / series.length;
  const trace = type === "line";
  const points = trace
    ? series.map((y, i) => `${(320 * i) / (series.length - 1)},${100 * (1 - y)}`).join(" ")
    : "";
  return (
    <div className={styles.plot} aria-hidden="true">
      <div className={styles.scale} style={{ insetBlock: 0 }}>
        <span>{trace ? "+0.5" : "1"}</span>
        <span>{trace ? "0" : "0.5"}</span>
        <span>{trace ? "−0.5" : "0"}</span>
      </div>
      <svg viewBox="0 0 320 100" preserveAspectRatio="none" className={styles.graph}>
        <path d="M0 50 H320" stroke="currentColor" opacity=".25" vectorEffect="non-scaling-stroke" />
        {trace ? (
          <polyline
            points={points}
            fill="none"
            stroke="var(--electric-blue)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          series.map((value, i) => (
            <rect
              key={i}
              x={(i + 0.12) * step}
              y={100 * (1 - value)}
              width={step * 0.76}
              height={100 * value}
              fill="var(--electric-blue)"
            />
          ))
        )}
      </svg>
      {(scene === "lattice" || scene === "contour") && <span className={styles.cursor} />}
      {TICKS[scene].map(([position, label]) => (
        <span key={label} className={styles.tick} style={{ left: `${position * 100}%` }}>
          {label}
        </span>
      ))}
    </div>
  );
}

function ResultRow({ title, check }: { title: string; check: ExperimentCheck }) {
  return (
    <div className={styles.row}>
      <strong>{title}</strong>
      <span className={styles.expected}>
        {check.label} · {check.expected}
      </span>
      <span className={styles.observed}>{check.observed}</span>
      <span className={check.passed ? styles.passed : styles.failed}>
        <Icon name={check.passed ? "check" : "close"} size={16} />
        <span className="sr-only">{check.passed ? "Within tolerance" : "Outside tolerance"}</span>
      </span>
    </div>
  );
}

/** Both clips run on one clock, including while one is inaudible. Switching
 * changes only the monitor gains, never the point being compared. */
function createAudition(result: ExperimentResult, onEnd: () => void) {
  const context = new AudioContext();
  const gains = result.samples.map(() => {
    const node = context.createGain();
    node.gain.value = 0;
    node.connect(context.destination);
    return node;
  });
  const clips = Promise.all(
    result.samples.map(async ({ file }) => context.decodeAudioData(await file.arrayBuffer())),
  );
  let sources: AudioBufferSourceNode[] = [];
  let start = 0;
  let repeat = false;
  let revision = 0;

  return {
    async play(index: number, volume: number) {
      const request = ++revision;
      const [buffers] = await Promise.all([clips, context.resume()]);
      if (request !== revision) return;

      if (!sources.length) {
        start = context.currentTime + 0.015;
        sources = buffers.map((buffer, i) => {
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = repeat;
          source.connect(gains[i]);
          gains[i].gain.cancelScheduledValues(context.currentTime);
          gains[i].gain.value = i === index ? volume : 0;
          source.start(start);
          return source;
        });
        sources[0].onended = () => {
          sources = [];
          onEnd();
        };
      } else {
        const now = context.currentTime;
        // A few milliseconds of crossfade avoid an abrupt discontinuity,
        // especially when switching between opposite polarities.
        gains.forEach(({ gain }, i) => gain.setTargetAtTime(i === index ? volume : 0, now, 0.002));
      }
    },
    pause() {
      revision++;
      return context.suspend();
    },
    setLoop(enabled: boolean) {
      repeat = enabled;
      for (const source of sources) source.loop = repeat;
    },
    position() {
      if (!sources.length) return 0;
      return Math.max(0, context.currentTime - start) % result.samples[0].duration;
    },
    dispose() {
      revision++;
      for (const source of sources) source.onended = null;
      void context.close();
    },
  };
}

function ExperimentView({
  result,
  scene,
  volume,
}: {
  result: ExperimentResult;
  scene: SceneId;
  volume: number;
}) {
  const playerRef = useRef<ReturnType<typeof createAudition> | null>(null);
  const pairRef = useRef<HTMLDivElement>(null);
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [loop, setLoop] = useState(false);
  const [error, setError] = useState(false);
  const duration = result.samples[0].duration;

  useEffect(() => {
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    function tick() {
      const time = playerRef.current?.position() ?? 0;
      pairRef.current?.style.setProperty("--playhead", `${(100 * time) / duration}%`);
      pairRef.current?.toggleAttribute("data-progress", time > 0);
      const label = time.toFixed(1);
      if (elapsedRef.current && elapsedRef.current.textContent !== label) {
        elapsedRef.current.textContent = label;
      }
      if (playing !== null) raf = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(raf);
  }, [duration, playing]);

  async function audition(index: number) {
    setError(false);
    try {
      const player = (playerRef.current ??= createAudition(result, () => setPlaying(null)));
      player.setLoop(loop);
      if (playing === index) {
        setPlaying(null);
        await player.pause();
      } else {
        setPlaying(index);
        await player.play(index, volume);
      }
    } catch {
      playerRef.current?.dispose();
      playerRef.current = null;
      setPlaying(null);
      setError(true);
    }
  }

  return (
    <>
      <div className={styles.experimentHeader}>
        <h3>{result.title}</h3>
        <span className={styles.clock}>
          <span ref={elapsedRef}>0.0</span> / {duration.toFixed(1)} s
        </span>
        <button
          className={styles.loop}
          type="button"
          aria-label="Loop comparison"
          title="Loop comparison"
          aria-pressed={loop}
          onClick={() => {
            playerRef.current?.setLoop(!loop);
            setLoop(!loop);
          }}
        >
          <Icon name="loop" />
        </button>
      </div>
      <p className={styles.description}>{result.description}</p>
      <div className={styles.pair} ref={pairRef}>
        {result.samples.map((sample, index) => {
          const name = index === 0 ? "A" : "B";
          const active = playing === index;
          return (
            <figure className={styles.sample} key={name}>
              <button
                type="button"
                onClick={() => void audition(index)}
                aria-keyshortcuts={name}
                aria-label={`${active ? "Pause" : "Play"} ${name} · ${sample.label}`}
              >
                <span className={`${styles.listen} ${active ? styles.playing : ""}`}>
                  <Icon name={active ? "pause" : "play"} size={20} />
                </span>
                <kbd>{name}</kbd>
                <strong>{sample.label}</strong>
              </button>
              <Plot scene={scene} type={result.plotType} series={sample.series} />
              <figcaption>{result.plotLabel}</figcaption>
            </figure>
          );
        })}
      </div>
      {error ? <p role="alert">The browser could not play this sample.</p> : null}
      {volume === 0 ? (
        <p role="status">Audio is muted. Raise the player volume to hear the clips.</p>
      ) : null}
      <ResultRow title="Changes" check={result.change} />
      <ResultRow title="Stays constant" check={result.invariant} />
      <p className={styles.note}>
        Press A or B to switch without losing your place. Results are calculated locally from the
        original 48 kHz samples before playback.
      </p>
    </>
  );
}

export function CompareDialog({ initialScene, onClose, volume }: CompareDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [scene, setScene] = useState(initialScene);
  const result = useExperiment(scene);

  useEffect(() => {
    const modal = dialogRef.current;
    modal?.showModal();
    modal?.querySelector('[aria-selected="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
    return () => modal?.close();
  }, []);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "Home":
        next = 0;
        break;
      case "End":
        next = SCENES.length - 1;
        break;
      case "ArrowRight":
        next = (index + 1) % SCENES.length;
        break;
      case "ArrowLeft":
        next = (index + SCENES.length - 1) % SCENES.length;
        break;
      default:
        return;
    }
    event.preventDefault();
    setScene(SCENES[next].id);
    dialogRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="compare-heading"
      className={styles.dialog}
      onCancel={onClose}
      onKeyDown={(event) => {
        if (
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.repeat ||
          event.nativeEvent.isComposing ||
          event.defaultPrevented
        ) {
          return;
        }
        const key = event.key.toUpperCase();
        if (key !== "A" && key !== "B") return;
        event.preventDefault();
        event.currentTarget.querySelector<HTMLButtonElement>(`[aria-keyshortcuts="${key}"]`)?.click();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.body}>
        <header className={styles.header}>
          <h2 id="compare-heading">Compare signals</h2>
          <button className={styles.close} aria-label="Close comparison" type="button" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div role="tablist" className={styles.tabs} aria-label="Signal comparisons">
          {SCENES.map(({ id, shortName }, index) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`compare-${id}`}
              aria-controls="comparison"
              aria-selected={scene === id}
              tabIndex={scene === id ? 0 : -1}
              onClick={() => setScene(id)}
              onKeyDown={(event) => navigate(event, index)}
            >
              {shortName}
            </button>
          ))}
        </div>
        <section id="comparison" role="tabpanel" aria-labelledby={`compare-${scene}`}>
          {!result ? (
            <p role="status" className={styles.pending}>
              Measuring both signals…
            </p>
          ) : result === "failed" ? (
            <p role="alert" className={styles.pending}>
              This comparison could not run in this browser.
            </p>
          ) : (
            <ExperimentView key={scene} result={result} scene={scene} volume={volume} />
          )}
        </section>
      </div>
    </dialog>
  );
}
