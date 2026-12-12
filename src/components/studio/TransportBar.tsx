import { useRef, type CSSProperties } from "react";
import type { Cue } from "@/lib/visualizer/sequence";
import { Icon } from "./Icons";
import { WaveformTimeline } from "./WaveformTimeline";

interface TransportBarProps {
  title: string;
  subtitle: string;
  busy: boolean;
  live: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  peaks: number[];
  sequence?: readonly Cue[];
  volume: number;
  loop: boolean;
  onVolume: (volume: number) => void;
  onLoop: () => void;
  onChoose: () => void;
  onPlayPause: () => void;
  onStop: () => void;
  onSeek: (time: number) => void;
}

export function TransportBar({
  title,
  subtitle,
  busy,
  live,
  isPlaying,
  currentTime,
  duration,
  peaks,
  sequence,
  volume,
  loop,
  onVolume,
  onLoop,
  onChoose,
  onPlayPause,
  onStop,
  onSeek,
}: TransportBarProps) {
  const priorVolumeRef = useRef(0.7);
  const toggleMute = () => {
    if (volume > 0) priorVolumeRef.current = volume;
    onVolume(volume ? 0 : priorVolumeRef.current);
  };
  return (
    <section className="transport-bar" aria-label="Playback">
      <div className="transport-controls">
        <button
          type="button"
          className="transport-play"
          onClick={onPlayPause}
          disabled={busy}
          aria-label={isPlaying ? "Pause audio" : "Play audio"}
          title="Play or pause (Space)"
        >
          <Icon name={isPlaying ? "pause" : "play"} size={26} />
        </button>
        <button
          type="button"
          className="track-button"
          onClick={onChoose}
          disabled={busy}
          aria-label={`Change audio source, ${title}`}
          aria-haspopup="dialog"
        >
          <span>
            <strong title={title}>{title}</strong>
            <Icon name="chevron" size={18} />
          </span>
          <small>{busy ? "Preparing…" : subtitle}</small>
        </button>
      </div>
      {live ? (
        <div className="live-transport">
          <span>{isPlaying ? "Listening" : "Paused"}</span>
          <button type="button" onClick={onStop}>
            <Icon name="stop" />
            End capture
          </button>
        </div>
      ) : (
        <>
          <WaveformTimeline
            sequence={sequence}
            peaks={peaks}
            currentTime={currentTime}
            duration={duration}
            onSeek={onSeek}
            disabled={busy}
          />
          <div className="monitor">
            <button
              type="button"
              aria-label="Loop track"
              title="Loop track"
              aria-pressed={loop}
              onClick={onLoop}
            >
              <Icon name="loop" size={22} />
            </button>
            <div className="divider" />
            <button
              type="button"
              aria-label={volume ? "Mute" : "Unmute"}
              onClick={toggleMute}
              title={volume ? "Mute" : "Unmute"}
            >
              <Icon name={volume ? "volume" : "mute"} size={23} />
            </button>
            <input
              type="range"
              aria-label="Playback volume"
              min={0}
              max={1}
              step={0.01}
              style={{ "--volume": `${volume * 100}%` } as CSSProperties}
              value={volume}
              onChange={(event) => onVolume(event.currentTarget.valueAsNumber)}
            />
          </div>
        </>
      )}
    </section>
  );
}
