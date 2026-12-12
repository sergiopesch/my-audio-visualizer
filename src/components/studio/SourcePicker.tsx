import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { REFERENCE_SIGNALS, type ReferenceSignalId } from "@/lib/audio/reference-signals";
import { LIBRARY, type LibraryId } from "@/lib/audio/library-data";
import { fetchAudioLink } from "@/lib/audio/link";
import { findScene } from "@/lib/visualizer/types";
import { Icon } from "./Icons";
import { TrackCover } from "./TrackCover";

interface SourcePickerProps {
  startingLink: string;
  primeAudio: () => Promise<boolean>;
  onChooseFile: () => void;
  onChooseTrack: (id: LibraryId | "blueHour") => void;
  onChooseSecondCut: () => void;
  onChooseLink: (file: File) => void;
  onSystem: () => void;
  onStop?: () => void;
  onChooseReference: (id: ReferenceSignalId) => void;
}

const TRACKS = [
  { id: "blueHour", title: "Blue Hour", bpm: 96, duration: 50, energy: 3,
    focus: "Full spectrum", description: "Twenty bars of bass, percussion and glassy keys." },
  ...LIBRARY,
] as const;

function progressLabel(loaded: number, total: number | null) {
  if (total) return Math.round(loaded / total * 100) + "%";
  return (loaded / 1048576).toFixed(1) + " MiB";
}

export function SourcePicker({
  startingLink, primeAudio, onChooseFile, onChooseTrack, onChooseSecondCut,
  onChooseLink, onChooseReference, onStop, onSystem,
}: SourcePickerProps) {
  const [showReferences, setShowReferences] = useState(false);
  const [link, setLink] = useState(startingLink);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const linkRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const previousViewRef = useRef(showReferences);
  const requestRef = useRef<AbortController | null>(null);
  const downloading = Boolean(progress);
  useEffect(() => () => requestRef.current?.abort(), []);

  // The reference list replaces the track list inside the same native dialog.
  useLayoutEffect(() => {
    if (previousViewRef.current !== showReferences) toggleRef.current?.focus();
    previousViewRef.current = showReferences;
  }, [showReferences]);

  // Wait until the download lock is lifted and the error text is associated.
  useLayoutEffect(() => {
    if (error) linkRef.current?.focus();
  }, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const { signal } = controller;
    setError("");
    setProgress("Connecting…");
    try {
      const [ready, file] = await Promise.all([
        primeAudio(),
        fetchAudioLink(link, {
          signal,
          onProgress: (loaded, total) => {
            if (!signal.aborted) setProgress(progressLabel(loaded, total));
          },
        }),
      ]);
      if (ready && !signal.aborted) onChooseLink(file);
    } catch (reason) {
      if (!signal.aborted) {
        setError(reason instanceof Error ? reason.message : "Could not open the link.");
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setProgress("");
      }
    }
  }

  function cancel() {
    requestRef.current?.abort();
    requestRef.current = null;
    setProgress("");
  }

  if (showReferences) {
    return (
      <div className="track-picker reference-picker">
        <button type="button" ref={toggleRef} onClick={() => setShowReferences(false)}>
          <Icon name="arrow-left" /><strong>Back to tracks</strong>
        </button>
        <h3>Reference signals</h3>
        {REFERENCE_SIGNALS.map((signal) => {
          const scene = findScene(signal.scene);
          return (
            <button
              key={signal.id}
              type="button"
              onClick={() => onChooseReference(signal.id)}
              aria-label={`Open ${signal.name} in ${scene.name}`}
            >
              <span>0{signal.index + 1}</span>
              <strong>{signal.name}</strong>
              <small>{scene.shortName}</small>
            </button>
          );
        })}
        <p>These short tests open in Analysis. Press Play to hear each change.</p>
      </div>
    );
  }

  return (
    <div className="track-library">
      <form noValidate onSubmit={submit}>
        <div className="link-row">
          <label>
            <Icon name="link" size={23} />
            <input
              ref={linkRef} type="url" aria-label="Audio link" placeholder="Paste a direct audio link"
              enterKeyHint="go"
              spellCheck={false} autoComplete="off" autoCapitalize="none"
              readOnly={downloading} value={link} aria-invalid={Boolean(error)}
              aria-describedby={error ? "link-error" : "link-hint"}
              onChange={(event) => { setLink(event.target.value); setError(""); }}
            />
          </label>
          <button
            type={downloading ? "button" : "submit"}
            onClick={downloading ? (event) => { event.preventDefault(); cancel(); } : undefined}
          >
            {downloading ? "Cancel" : <>Visualize <Icon name="arrow-right" size={24} /></>}
          </button>
        </div>
        <div className="link-hint">
          <span id="link-hint">
            {downloading ? (
              <><span role="status">Downloading</span> · {progress}</>
            ) : "MP3, WAV, FLAC or another direct audio file."}
          </span>
          <button type="button" onClick={onChooseFile} disabled={downloading}>
            <Icon name="folder" />Open audio
          </button>
        </div>
        {error && <div role="alert" id="link-error">
          <span>{error}</span>
          {error.includes("System") && <button type="button" onClick={onSystem}>
            <Icon name="screen" size={18} />System
          </button>}
        </div>}
      </form>
      <div className="library-grid library-head" aria-hidden="true">
        <span>Track</span><span>Frequency focus</span><span>Energy</span><span>Time</span>
      </div>
      <div className="library-list" role="group" aria-label="Built-in tracks">
        {TRACKS.map((track) => {
          const seconds = Math.round(track.duration);
          return (
            <button key={track.id} type="button" disabled={downloading}
              className="library-grid library-row"
              onClick={() => onChooseTrack(track.id)}
              aria-label={"Play " + track.title}
              aria-describedby={`description-${track.id}`}
              title={track.description}>
              <span className="sr-only" id={`description-${track.id}`}>
                {track.focus}. {track.bpm} BPM. Energy {track.energy} of 5. {seconds} seconds. {track.description}
              </span>
              <span className="library-play"><Icon name="play" size={19} /></span>
              <TrackCover id={track.id} />
              <span className="library-name"><strong>{track.title}</strong>
                <small>{track.bpm} BPM<span>{track.focus}</span></small>
              </span>
              <span className="library-focus">{track.focus}</span>
              <span className="library-energy" title={"Musical energy " + track.energy + " of 5"}>
                {[1, 2, 3, 4, 5].map(step => <i key={step} data-active={step <= track.energy} />)}
              </span>
              <time>0:{String(seconds).padStart(2, "0")}</time>
            </button>
          );
        })}
      </div>
      <div className="library-foot">
        <button type="button" disabled={downloading} onClick={onChooseSecondCut}>
          <Icon name="sequence" /><span>Blue Hour · Second Cut</span>
        </button>
        {onStop && <button type="button" disabled={downloading} onClick={onStop}>
          <Icon name="stop" size={17} /> Stop audio
        </button>}
        <button type="button" ref={toggleRef} disabled={downloading} onClick={() => setShowReferences(true)}>
          Reference signals <Icon name="chevron" size={16} />
        </button>
      </div>
    </div>
  );
}
