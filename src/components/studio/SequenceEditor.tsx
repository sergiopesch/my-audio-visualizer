import { useEffect, useRef, useState, type PointerEvent } from "react";
import { activeCue, limits, moveCue, splitCue, type Action, type History } from "@/lib/visualizer/arrange";
import { decodeScore, encodeScore, MAX_SCORE_BYTES, type Score } from "@/lib/visualizer/score";
import type { Cue } from "@/lib/visualizer/sequence";
import { findScene, type VisualSettings } from "@/lib/visualizer/types";
import { Icon } from "./Icons";

interface Props {
  history: History;
  cues: readonly Cue[];
  enabled: boolean;
  playing: boolean;
  time: number;
  duration: number;
  settings: VisualSettings;
  onEdit: (action: Action) => void;
  onToggle: () => void;
  onSeek: (time: number) => void;
  onClose: () => void;
  onLoad: (score: Score) => void;
  onError: (message: string) => void;
}

function clock(time: number) {
  const ticks = Math.round(time * 100);
  const fraction = ticks % 100;
  return Math.floor(ticks / 6000) + ":" + String(Math.floor(ticks / 100) % 60).padStart(2, "0")
    + (fraction ? "." + String(fraction).padStart(2, "0") : "");
}

const FADES = [0, 0.25, 0.5, 0.75, 1, 1.5, 2];

export function SequenceEditor({
  history, cues, enabled, time, duration, settings, playing,
  onEdit, onToggle, onSeek, onClose, onLoad, onError,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLButtonElement>(null);
  const readRevisionRef = useRef(0);
  const dragRef = useRef<{ index: number; x: number; scale: number } | null>(null);
  const [draft, setDraft] = useState<readonly Cue[] | null>(null);
  const timeline = draft ?? cues;
  const selected = activeCue(timeline, time);
  const next = splitCue(cues, time, duration);
  const { fade } = history.present;
  const performance = settings.presentation === "performance";

  useEffect(() => () => { readRevisionRef.current++; }, []);

  useEffect(() => {
    const button = markerRef.current;
    const parent = stripRef.current;
    if (!button || !parent || dragRef.current || !enabled) return;
    const box = button.getBoundingClientRect();
    const viewport = parent.getBoundingClientRect();
    if (box.right > viewport.right || box.left < viewport.left) {
      parent.scrollLeft += box.left - viewport.left - (viewport.width - box.width) / 2;
    }
  }, [selected, enabled, playing]);

  const change = (updated: readonly Cue[], seek?: number) => {
    if (updated === cues) return;
    onEdit({ type: "edit", value: { cues: updated, fade } });
    if (seek !== undefined) onSeek(seek);
  };

  const move = (index: number, at: number) => {
    const updated = moveCue(cues, index, at, duration);
    change(updated, updated[index].at);
  };

  const dragTime = (event: PointerEvent, index: number) => {
    const start = dragRef.current;
    if (!start || index !== start.index) return cues[index].at;
    return cues[index].at + (event.clientX - start.x) * start.scale;
  };

  const load = async (file: File) => {
    const revision = ++readRevisionRef.current;
    try {
      if (file.size > MAX_SCORE_BYTES) throw new Error("Choose an AV/01 score no larger than 64 KB.");
      const score = decodeScore(await file.text(), duration);
      if (readRevisionRef.current === revision) onLoad(score);
    } catch (error) {
      if (readRevisionRef.current === revision) {
        onError(error instanceof Error ? error.message : "The score could not be opened.");
      }
    }
  };

  const save = () => {
    try {
      const json = encodeScore({ duration, settings, cues: enabled ? [...cues] : [] });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      link.download = "AV01-score.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      onError(error instanceof Error ? error.message : "The score could not be saved.");
    }
  };

  return (
    <section className="sequence-editor" aria-label="Scene sequence editor">
      <div className="sequence-tools">
        <div className="sequence-title">
          <h2>Sequence</h2>
          <button type="button" role="switch" aria-label="Play sequence" aria-checked={enabled}
            onClick={onToggle} className={enabled ? "switch-control is-on" : "switch-control"}><span /></button>
        </div>
        <span className="divider" />
        <div className="history-buttons">
          <button type="button" aria-label="Undo" title="Undo" disabled={!enabled || !history.past.length}
            onClick={() => onEdit({ type: "undo" })}><Icon name="undo" /></button>
          <button type="button" aria-label="Redo" title="Redo" disabled={!enabled || !history.future.length}
            onClick={() => onEdit({ type: "redo" })}><Icon name="redo" /></button>
        </div>
        <span className="divider" />
        <button type="button" className="insert-cue" disabled={!enabled || !next}
          title="Split at the playhead or in the middle of the current scene"
          onClick={() => {
            if (next) change([...cues.slice(0, selected + 1), next, ...cues.slice(selected + 1)], next.at);
          }}>
          <Icon name="add" />Add cue
        </button>
        <button type="button" disabled={!enabled || selected === 0} aria-label="Remove cue" title="Remove current cue"
          onClick={() => change(cues.filter((_, index) => index !== selected))}>
          <Icon name="trash" /><span>Remove</span>
        </button>
        <span className="divider tool-break" />
        <label className="fade-time">
          Fade
          <select value={performance ? fade : 0} disabled={!enabled || !performance}
            title="Analysis uses cuts. Performance can dissolve between scenes."
            onChange={(event) => onEdit({ type: "edit", value: { cues, fade: Number(event.target.value) } })}>
            {(FADES.includes(fade) ? FADES : [...FADES, fade].sort((a, b) => a - b)).map(value =>
              <option value={value} key={value}>{value === 0 ? "Cut" : value + " s"}</option>)}
          </select>
        </label>
        <span className="divider" />
        <button type="button" onClick={() => inputRef.current?.click()} aria-label="Open score" title="Open a saved score for this track">
          <Icon name="book" /><span>Open score</span>
        </button>
        <input hidden ref={inputRef} type="file" accept=".json,application/json" aria-label="Score file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void load(file);
          }} />
        <button type="button" onClick={save} disabled={!performance} aria-label="Save score"
          title={performance ? "Save scene timing and visual settings without audio" : "Choose Performance to save a score"}>
          <Icon name="download" /><span>Save score</span>
        </button>
        <span className="divider" />
        <button className="close-editor" type="button" aria-label="Close sequence editor" onClick={onClose}>
          <Icon name="close" size={24} />
        </button>
      </div>
      <div className="cue-strip" ref={stripRef} data-enabled={enabled}>
        {timeline.map(({ scene, at }, index) => {
          const span = (timeline[index + 1]?.at ?? duration) - at;
          const isCurrent = index === selected;
          const name = findScene(scene).name;
          const bounds = index ? limits(cues, index, duration) : null;
          return (
            <div className="cue-segment" key={index} data-current={enabled && isCurrent}
              style={{ flexGrow: span / duration }}>
              {bounds && <div className="cue-handle" role="slider"
                tabIndex={enabled ? 0 : -1} aria-disabled={!enabled}
                aria-label={`Start of cue ${index + 1}`}
                aria-valuetext={clock(at)} aria-valuenow={at} aria-valuemin={bounds.min} aria-valuemax={bounds.max}
                title="Drag to move the cut. Use the arrow keys to fine-tune."
                onKeyDown={(event) => {
                  if (!enabled) return;
                  const step = event.shiftKey ? 1 : 0.1;
                  const times: Record<string, number> = {
                    ArrowLeft: at - step, ArrowRight: at + step, ArrowUp: at + step, ArrowDown: at - step,
                    Home: bounds.min, End: bounds.max,
                  };
                  if (Object.hasOwn(times, event.key)) {
                    event.preventDefault();
                    move(index, times[event.key]);
                  }
                }}
                onPointerDown={(event) => {
                  if (!enabled || !event.isPrimary || event.button !== 0 || !stripRef.current) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  dragRef.current = { index, x: event.clientX, scale: duration / stripRef.current.scrollWidth };
                }}
                onPointerMove={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    setDraft(moveCue(cues, index, dragTime(event, index), duration));
                  }
                }}
                onPointerUp={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    move(index, dragTime(event, index));
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  }
                }}
                onLostPointerCapture={() => { dragRef.current = null; setDraft(null); }}
              />}
              <button type="button" className="cue-button" disabled={!enabled}
                ref={isCurrent ? markerRef : null}
                aria-current={enabled && isCurrent ? "step" : undefined}
                aria-label={`Cue ${index + 1}, ${name}, ${clock(at)}`}
                title={`${clock(at)} · ${name}. Select a scene below to change this cue.`}
                onClick={() => onSeek(at)}>
                <time>{clock(at)}</time>
                <strong>{name}</strong>
              </button>
              {enabled && isCurrent && <i className="cue-playhead"
                style={{ left: `${Math.min(100, (time - at) / span * 100)}%` }} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}
