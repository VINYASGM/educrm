import { Link, useNavigate } from 'react-router-dom';
import { Calendar as CalIcon, Phone, QrCode, Users, Video } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { POD_PULSE } from '@/services/mock/fixtures';
import { formatTimeShort } from '@/lib/formatters';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export function CalendarPage() {
  const { calendarSlots, leads, startCall, posture, apiMode } = useApp();
  const navigate = useNavigate();

  return (
    <div className="h-full overflow-y-auto space-y-4">
      <div className="glass-pane flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">
            Scheduled Callbacks & Campus Walk-Ins
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            One-click WebRTC launch and Desk QR kiosk access.
          </p>
        </div>
        <Link
          to="/walk-in"
          className="glass-btn glass-btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-[var(--ink-on-accent)]"
        >
          <QrCode className="h-4 w-4" />
          Open Walk-In Desk QR
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-pane lg:col-span-2 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] flex items-center gap-2">
            <CalIcon className="h-4 w-4 text-[var(--ink-secondary)]" />
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">Upcoming Slots</h3>
          </div>
          {calendarSlots.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[var(--ink-secondary)]">
              No scheduled callbacks or campus walk-ins yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {calendarSlots.map((slot) => {
                const lead = leads.find((l) => l.token === slot.leadToken);
                const Icon = slot.type === 'video_demo' ? Video : slot.type === 'walk_in' ? QrCode : Phone;
                return (
                  <li key={slot.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--glass-fill-pill)]">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--ink-secondary)]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => navigate(`/queue?lead=${slot.leadToken}`)}
                          className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] cursor-pointer truncate block"
                        >
                          {slot.leadName}
                        </button>
                        <p className="text-xs text-[var(--ink-secondary)] truncate">{slot.programme}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-xs text-[var(--ink-secondary)] tabular-nums">
                        {formatTimeShort(slot.scheduledFor)}
                      </span>
                      {lead && (
                        <Button size="xs" variant="secondary" onClick={() => startCall(lead)}>
                          Call
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="glass-pane rounded-[var(--radius-xl)] border border-[var(--border-subtle)] p-4 space-y-3 h-fit">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--ink-secondary)]" />
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
              Leave Buddy Coverage
            </h3>
          </div>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            Active leads automatically route to designated pod buddies during approved leave.
          </p>
          {apiMode === 'live' ? (
            <p className="text-xs text-[var(--ink-muted)]">
              No counsellors currently flagged on leave.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {POD_PULSE.filter((p) => p.state === 'on_leave').map((p) => (
                <li
                  key={p.id}
                  className="glass-card flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2"
                >
                  <span className="font-medium text-[var(--ink-primary)]">{p.name}</span>
                  <Badge tone="warn">Covered by {p.buddyName}</Badge>
                </li>
              ))}
            </ul>
          )}
          {posture.role === 'counsellor' && (
            <p className="text-[11px] text-[var(--ink-muted)]">
              Switch to Team Lead or Manager to edit shift rosters.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
