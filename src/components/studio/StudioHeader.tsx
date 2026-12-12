import { Icon, SignalMark } from "./Icons";

interface StudioHeaderProps {
  busy: boolean;
  editing: boolean;
  hasSequence: boolean;
  canSequence: boolean;
  onSequence: () => void;
  onTracks: () => void;
  onLink: () => void;
  onChooseFile: () => void;
  onSystemCapture: () => void;
  onMicrophone: () => void;
  onCompare: () => void;
}

export function StudioHeader({
  busy,
  editing,
  hasSequence,
  canSequence,
  onSequence,
  onTracks,
  onLink,
  onChooseFile,
  onSystemCapture,
  onMicrophone,
  onCompare,
}: StudioHeaderProps) {
  return (
    <header className="studio-header">
      <div className="studio-brand">
        <SignalMark />
        <strong>AV/01</strong>
        <span>Audio Visualizer</span>
      </div>
      <div className="studio-actions">
        <button type="button" aria-label="Tracks" title="Track library" aria-haspopup="dialog" disabled={busy} onClick={onTracks}>
          <Icon name="tracks" size={22} />
          <span>Tracks</span>
        </button>
        <div className="divider" />
        <button
          type="button"
          className={hasSequence ? "sequence-link is-enabled" : "sequence-link"}
          aria-label="Sequence"
          aria-expanded={editing}
          title={canSequence ? "Edit scene sequence (Q)" : "Open a track to edit a sequence"}
          disabled={busy || !canSequence}
          onClick={onSequence}
        >
          <Icon name="sequence" size={21} />
          <span>Sequence</span>
        </button>
        <div className="divider" />
        <button
          type="button"
          onClick={onCompare}
          aria-label="Compare signals"
          title="Compare signals"
          disabled={busy}
        >
          <Icon name="compare" size={21} />
          <span>Compare</span>
        </button>
        <div className="divider" />
        <button
          type="button"
          onClick={onSystemCapture}
          aria-label="Share system audio"
          title="Share system audio"
          disabled={busy}
        >
          <Icon name="screen" size={23} />
          <span>System</span>
        </button>
        <button
          type="button"
          onClick={onMicrophone}
          aria-label="Use microphone"
          title="Use microphone"
          disabled={busy}
        >
          <Icon name="mic" size={22} />
          <span>Mic</span>
        </button>
        <div className="divider" />
        <button type="button" aria-label="Paste link" title="Paste a direct audio link" aria-haspopup="dialog" disabled={busy} onClick={onLink}>
          <Icon name="link" size={21} />
          <span>Paste link</span>
        </button>
        <button type="button" className="source-primary" aria-label="Open audio" title="Open audio" onClick={onChooseFile} disabled={busy}>
          <Icon name="folder" size={21} />
          <span>Open audio</span>
        </button>
      </div>
    </header>
  );
}
