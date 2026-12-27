import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Globe,
  KeyRound,
  Laptop,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ROLE_ACTORS, useApp } from '@/app/AppContext';
import { AvatarMonogram } from '@/components/ui/AvatarMonogram';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { UserRole } from '@/types/identity';

const ROLE_ORDER: UserRole[] = ['counsellor', 'team_lead', 'manager', 'dpo'];

export function UserMenu() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { posture, apiMode, switchRole, signOut } = useApp();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const currentActor = ROLE_ACTORS[posture.role];
  const canViewSecurity = posture.role === 'manager' || posture.role === 'dpo';

  const handleSelectRole = (nextRole: UserRole) => {
    if (nextRole !== posture.role) {
      switchRole(nextRole);
      if (nextRole === 'counsellor' && (pathname === '/analytics' || pathname === '/security')) {
        navigate('/queue');
      } else if (nextRole === 'team_lead' && pathname === '/security') {
        navigate('/analytics');
      }
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Account menu for ${posture.actorName} (${currentActor.label})`}
        title={`${posture.actorName} · ${currentActor.label}`}
        className={cn(
          'glass-pill inline-flex h-8 items-center gap-1.5 rounded-full pl-1 pr-2 text-xs font-medium text-[var(--ink-primary)] cursor-pointer',
          open && 'bg-[var(--glass-fill-active)] border-[var(--glass-edge-bright)]'
        )}
      >
        <AvatarMonogram name={posture.actorName} size="sm" />
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'h-3.5 w-3.5 text-[var(--ink-secondary)] transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
            open && 'rotate-180'
          )}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Account and session details"
          className="glass-lens glass-lens-refract liquid-enter-popover absolute right-0 top-10 z-40 w-[308px] rounded-[var(--radius-xl)] p-4 space-y-3.5"
        >
          {/* User Identity Header */}
          <div className="flex items-start gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <AvatarMonogram name={posture.actorName} size="lg" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                  {posture.actorName}
                </p>
                <Badge tone="neutral">{currentActor.label}</Badge>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] truncate">{currentActor.email}</p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)] truncate">
                ID: {posture.actorId}
              </p>
            </div>
          </div>

          {/* Session Metadata */}
          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Laptop className="h-3.5 w-3.5" aria-hidden="true" /> Workstation
              </dt>
              <dd className="font-mono text-[var(--ink-primary)]">{posture.workstationId}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" /> Egress IP
              </dt>
              <dd className="font-mono text-[var(--ink-primary)]">{posture.egressIpMasked}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Passkey
              </dt>
              <dd className="font-medium text-[var(--status-ok)]">
                {posture.passkeyVerified ? 'WebAuthn Bound' : 'Password Session'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Audit Log
              </dt>
              <dd className="text-[var(--ink-primary)] font-medium">
                {posture.auditActive ? 'Active (1-yr WORM)' : 'Paused'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Session Mode
              </dt>
              <dd className="text-[var(--ink-primary)] font-medium">
                {apiMode === 'live' ? 'Live API' : 'Demo / Mock'}
              </dd>
            </div>
          </dl>

          {/* Switch Account (demo/mock only) */}
          {apiMode !== 'live' && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
              <p className="text-[11px] font-medium text-[var(--ink-secondary)] px-1">
                Switch account
              </p>
              <div className="space-y-0.5">
                {ROLE_ORDER.map((r) => {
                  const actor = ROLE_ACTORS[r];
                  const active = r === posture.role;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleSelectRole(r)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-full px-3 py-1.5 text-left text-xs cursor-pointer',
                        'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                        active
                          ? 'bg-[var(--accent-glass)] text-[var(--ink-on-accent)] font-medium'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--glass-fill-hover)]'
                      )}
                    >
                      <span className="truncate">
                        {actor.name}{' '}
                        <span className={active ? 'opacity-90' : 'text-[var(--ink-muted)]'}>
                          · {actor.label}
                        </span>
                      </span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
            {canViewSecurity && (
              <Link
                to="/security"
                onClick={() => setOpen(false)}
                className="glass-btn glass-btn-secondary inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--ink-primary)]"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Audit & Access
              </Link>
            )}
            <Button
              size="sm"
              variant="danger"
              className={canViewSecurity ? 'shrink-0' : 'w-full'}
              onClick={() => {
                setOpen(false);
                signOut();
              }}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
