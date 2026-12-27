import { Headphones, Mic, MicOff, Pause, PhoneOff, WifiOff } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useLiveTimer } from '@/hooks/useLiveTimer';
import { formatDuration } from '@/lib/formatters';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';

export function SoftphoneStrip() {
  const { callState, updateCall, endCall } = useApp();
  const now = useLiveTimer(1000);

  if (!callState.active) return null;

  const elapsed = callState.startedAt
    ? Math.max(0, Math.floor((now - callState.startedAt) / 1000))
    : 0;

  return (
    <div
      role="region"
      aria-label="Active WebRTC softphone"
      className="glass-inverse glass-pill-refract flex flex-wrap items-center justify-between gap-3 rounded-full text-[var(--ink-inverse)] px-4 py-1.5 shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          aria-hidden="true"
          className={cn(
            'h-2 w-2 rounded-full shrink-0 shadow-[0_0_8px_currentColor]',
            callState.status === 'hold'
              ? 'bg-[var(--status-warn)] text-[var(--status-warn)]'
              : 'bg-[var(--status-ok)] text-[var(--status-ok)]'
          )}
        />
        <span className="text-[13px] font-medium truncate max-w-[160px]">
          {callState.leadName}
        </span>
        <span className="pii-protected hidden sm:inline font-mono text-[11px] text-[var(--ink-inverse-muted)] tabular-nums">
          {callState.maskedPhone}
        </span>
        <span className="font-mono text-xs text-[var(--ink-inverse)] tabular-nums">
          {callState.status === 'hold' ? 'HOLD · ' : ''}
          {formatDuration(elapsed)}
        </span>
      </div>

      {callState.supervisorMode === 'listening' && (
        <Badge tone="warn">
          <Headphones className="h-3 w-3" /> TL Monitor
        </Badge>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => updateCall({ muted: !callState.muted })}
          aria-pressed={callState.muted}
          aria-label={callState.muted ? 'Unmute microphone' : 'Mute microphone'}
          className={cn(
            'glass-btn inline-flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer',
            callState.muted
              ? 'bg-[var(--status-danger)] border-[var(--status-danger-border)] text-white'
              : 'bg-[oklch(1_0_0_/_0.14)] border-[oklch(1_0_0_/_0.2)] text-[var(--ink-inverse)] hover:bg-[oklch(1_0_0_/_0.24)]'
          )}
        >
          {callState.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() =>
            updateCall({ status: callState.status === 'hold' ? 'connected' : 'hold' })
          }
          aria-pressed={callState.status === 'hold'}
          aria-label={callState.status === 'hold' ? 'Resume call' : 'Put call on hold'}
          className={cn(
            'glass-btn inline-flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer',
            callState.status === 'hold'
              ? 'bg-[var(--status-warn)] border-[var(--status-warn-border)] text-[var(--ink-on-accent)]'
              : 'bg-[oklch(1_0_0_/_0.14)] border-[oklch(1_0_0_/_0.2)] text-[var(--ink-inverse)] hover:bg-[oklch(1_0_0_/_0.24)]'
          )}
        >
          <Pause className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() =>
            updateCall({ audioOnlyFallback: !callState.audioOnlyFallback })
          }
          aria-pressed={callState.audioOnlyFallback}
          aria-label="Toggle low-bandwidth audio-only fallback"
          title="Audio-only fallback for weak broadband"
          className={cn(
            'glass-btn inline-flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer',
            callState.audioOnlyFallback
              ? 'bg-[var(--accent-glass)] border-[var(--accent-ring)] text-[var(--ink-on-accent)]'
              : 'bg-[oklch(1_0_0_/_0.14)] border-[oklch(1_0_0_/_0.2)] text-[var(--ink-inverse)] hover:bg-[oklch(1_0_0_/_0.24)]'
          )}
        >
          <WifiOff className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={endCall}
          aria-label="End call"
          className="glass-btn inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[oklch(0.50_0.18_25_/_0.9)] px-3 text-xs font-semibold text-white hover:bg-[oklch(0.45_0.18_25)] cursor-pointer shadow-[inset_0_1px_0_oklch(1_0_0_/_0.35)]"
        >
          <PhoneOff className="h-3.5 w-3.5" />
          End
        </button>
      </div>
    </div>
  );
}
