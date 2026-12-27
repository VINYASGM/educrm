import { Pause, Play, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDuration } from '@/lib/formatters';

export function InlineAudioPlayer({
  durationSec,
  onFirstPlay,
}: {
  durationSec: number;
  onFirstPlay?: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.5>(1);
  const [audited, setAudited] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setElapsed((prev) => {
        if (prev + speed >= durationSec) {
          setPlaying(false);
          return durationSec;
        }
        return prev + speed;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [durationSec, playing, speed]);

  const toggle = () => {
    if (!playing && !audited) {
      setAudited(true);
      onFirstPlay?.();
    }
    if (elapsed >= durationSec) setElapsed(0);
    setPlaying((v) => !v);
  };

  const pct = durationSec > 0 ? Math.min(100, (elapsed / durationSec) * 100) : 0;

  return (
    <div className="glass-recessed mt-2.5 flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-2.5 py-2">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause call recording' : 'Play call recording'}
        className="glass-btn glass-btn-primary inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-on-accent)] cursor-pointer"
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
          <div
            className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <span className="font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums shrink-0">
        {formatDuration(Math.floor(elapsed))} / {formatDuration(durationSec)}
      </span>

      <button
        type="button"
        onClick={() => setSpeed((s) => (s === 1 ? 1.5 : 1))}
        className="glass-pill rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
        aria-label={`Playback speed ${speed}x`}
      >
        {speed}×
      </button>

      <span
        className="hidden sm:inline-flex items-center gap-1 text-[10.5px] text-[var(--ink-muted)]"
        title="Inline stream only — recording downloads disabled"
      >
        <Lock className="h-3 w-3" /> Stream only
      </span>
    </div>
  );
}
