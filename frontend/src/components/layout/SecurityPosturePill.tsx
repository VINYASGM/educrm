import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, ShieldCheck, ShieldOff, Laptop, Globe, Clock } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useLiveTimer } from '@/hooks/useLiveTimer';
import { getCountdown } from '@/lib/timers';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

export function SecurityPosturePill() {
  const { posture, activateFailover, endFailover } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('Primary ISP fiber cut — backup hotspot verified');
  const wrapRef = useRef<HTMLDivElement>(null);
  const now = useLiveTimer(1000);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const failoverLeft = getCountdown(posture.failoverExpiresAt, now);

  const toneClass =
    posture.state === 'verified'
      ? 'bg-[var(--status-ok-tint)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
      : posture.state === 'failover'
        ? 'bg-[var(--status-warn-tint)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
        : 'bg-[var(--status-danger-tint)] text-[var(--status-danger)] border-[var(--status-danger-border)]';

  const Icon =
    posture.state === 'verified'
      ? ShieldCheck
      : posture.state === 'failover'
        ? ShieldAlert
        : ShieldOff;

  const shortLabel =
    posture.state === 'verified'
      ? 'Verified · Audit On'
      : posture.state === 'failover'
        ? `Failover · ${failoverLeft.label}`
        : 'Access Paused';

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          'glass-btn inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap cursor-pointer shadow-[var(--glass-inset-glow)]',
          toneClass
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="tabular-nums">{shortLabel}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Session security posture"
          className="glass-lens glass-lens-refract liquid-enter-popover absolute right-0 top-10 z-40 w-80 rounded-[var(--radius-xl)] p-4"
        >
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                {posture.state === 'verified'
                  ? 'Office Network Verified'
                  : 'Emergency Failover Pass Active'}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                View & action logging active (1-yr India WORM).
              </p>
            </div>
          </div>

          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Laptop className="h-3.5 w-3.5" /> Device
              </dt>
              <dd className="font-mono text-[var(--ink-primary)]">{posture.workstationId}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Globe className="h-3.5 w-3.5" /> Egress IP
              </dt>
              <dd className="font-mono text-[var(--ink-primary)]">{posture.egressIpMasked}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Clock className="h-3.5 w-3.5" /> Passkey
              </dt>
              <dd className="text-[var(--status-ok)] font-medium">WebAuthn Bound</dd>
            </div>
          </dl>

          <div className="mt-3.5 pt-3 border-t border-[var(--border-subtle)]">
            {posture.state === 'verified' ? (
              <div className="space-y-2">
                <label
                  htmlFor="failover-reason"
                  className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                >
                  Simulate 4 h Emergency Failover Pass
                </label>
                <input
                  id="failover-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="glass-input w-full h-8 rounded-full border border-[var(--border-default)] px-3.5 text-xs text-[var(--ink-primary)]"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    activateFailover(reason.trim() || 'ISP outage failover');
                    setOpen(false);
                  }}
                >
                  Activate 4 h Failover Pass
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="primary"
                className="w-full"
                onClick={() => {
                  endFailover();
                  setOpen(false);
                }}
              >
                Restore Verified Office Posture
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
