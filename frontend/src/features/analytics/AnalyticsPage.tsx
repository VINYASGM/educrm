import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { CPA_FUNNEL_DATA, POD_PULSE } from '@/services/mock/fixtures';
import { formatInr } from '@/lib/formatters';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useLiquidSurface } from '@/hooks/useLiquidSurface';

function PulseCard({ member }: { member: (typeof POD_PULSE)[number] }) {
  const ref = useLiquidSurface<HTMLDivElement>({ maxTiltDeg: 3.2 });
  return (
    <div
      ref={ref}
      className="glass-card glass-specular rounded-[var(--radius-xl)] p-3.5 space-y-2 will-change-transform"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
          {member.name}
        </span>
        <Badge
          tone={
            member.state === 'on_call'
              ? 'ok'
              : member.state === 'on_leave'
                ? 'warn'
                : 'neutral'
          }
        >
          {member.state.replace('_', ' ')}
        </Badge>
      </div>
      <dl className="grid grid-cols-3 gap-2 pt-1 text-center">
        <div>
          <dt className="text-[10.5px] text-[var(--ink-muted)]">Calls</dt>
          <dd className="font-mono text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
            {member.callsToday}
          </dd>
        </div>
        <div>
          <dt className="text-[10.5px] text-[var(--ink-muted)]">SLA</dt>
          <dd
            className={`font-mono text-sm font-semibold tabular-nums ${
              member.slaBreaches > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--ink-primary)]'
            }`}
          >
            {member.slaBreaches}
          </dd>
        </div>
        <div>
          <dt className="text-[10.5px] text-[var(--ink-muted)]">FRT</dt>
          <dd className="font-mono text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
            {member.avgFirstResponseMin > 0 ? `${member.avgFirstResponseMin}m` : '—'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function LivePulseCard({
  name,
  activeLeads,
  slaBreaches,
}: {
  name: string;
  activeLeads: number;
  slaBreaches: number;
}) {
  const ref = useLiquidSurface<HTMLDivElement>({ maxTiltDeg: 3.2 });
  return (
    <div
      ref={ref}
      className="glass-card glass-specular rounded-[var(--radius-xl)] p-3.5 space-y-2 will-change-transform"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
          {name}
        </span>
        <Badge tone={slaBreaches > 0 ? 'warn' : 'ok'}>
          {slaBreaches > 0 ? 'Attention' : 'On track'}
        </Badge>
      </div>
      <dl className="grid grid-cols-2 gap-2 pt-1 text-center">
        <div>
          <dt className="text-[10.5px] text-[var(--ink-muted)]">Active</dt>
          <dd className="font-mono text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
            {activeLeads}
          </dd>
        </div>
        <div>
          <dt className="text-[10.5px] text-[var(--ink-muted)]">SLA</dt>
          <dd
            className={`font-mono text-sm font-semibold tabular-nums ${
              slaBreaches > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--ink-primary)]'
            }`}
          >
            {slaBreaches}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function AnalyticsPage() {
  const {
    leads,
    apiMode,
    analyticsPulse,
    analyticsCpa,
    analyticsStuck,
    reassignLead,
  } = useApp();
  const navigate = useNavigate();

  const isLive = apiMode === 'live';
  const cpaRows = isLive ? analyticsCpa : CPA_FUNNEL_DATA;
  const maxLeads = Math.max(1, ...cpaRows.map((r) => r.leads));
  const stuckLeads = isLive
    ? analyticsStuck
    : leads
        .filter((l) => l.lastTouchHoursAgo >= 24 && l.stage !== 'enrolled' && l.stage !== 'lost')
        .map((l) => ({
          token: l.token,
          displayName: l.displayName,
          stage: l.stage,
          hoursUntouched: Math.round(l.lastTouchHoursAgo),
          ownerName: l.ownerName,
        }));

  return (
    <div className="h-full overflow-y-auto space-y-4">
      <div className="glass-pane flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-xl)] px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">
            Live Floor Pulse & Source Economics
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Exception-first overview for Team Leads & Heads of Admissions.
          </p>
        </div>
        <Badge tone="neutral">{isLive ? 'Live API Data' : 'Sample Demo Data'}</Badge>
      </div>

      {/* Live Floor Pulse */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {isLive ? (
          analyticsPulse.length === 0 ? (
            <div className="glass-pane col-span-full rounded-[var(--radius-xl)] p-5 text-center text-xs text-[var(--ink-secondary)]">
              No counsellor pulse metrics available yet.
            </div>
          ) : (
            analyticsPulse.map((member) => (
              <LivePulseCard
                key={member.id}
                name={member.name}
                activeLeads={member.activeLeads}
                slaBreaches={member.slaBreaches}
              />
            ))
          )
        ) : (
          POD_PULSE.map((member) => <PulseCard key={member.id} member={member} />)
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Source-to-Enrolment CPA Funnel */}
        <section className="glass-pane lg:col-span-3 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
              Source-to-Enrolment & Cost per Admission
            </h3>
            <span className="text-[11px] text-[var(--ink-muted)]">Bar width = lead volume · INR</span>
          </div>

          {cpaRows.length === 0 ? (
            <p className="text-xs text-[var(--ink-secondary)] py-6 text-center">
              No source attribution data recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {cpaRows.map((row) => {
                const widthPct = Math.round((row.leads / maxLeads) * 100);
                const cpa = row.enrolled > 0 ? Math.round(row.spendInr / row.enrolled) : 0;
                return (
                  <div key={row.source} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-[var(--ink-primary)]">{row.source}</span>
                      <span className="font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums">
                        {row.leads} leads · {row.enrolled} enrolled · CPA {formatInr(cpa)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden border border-[var(--border-subtle)]">
                      <div
                        className="h-full rounded-full glass-btn-primary transition-[width] duration-[var(--dur-spring-liquid)] ease-[var(--ease-spring-liquid)]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Stuck-Lead Radar */}
        <section className="glass-pane lg:col-span-2 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[var(--status-warn)]" />
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
              Stuck-Lead Radar (24h+ Untouched)
            </h3>
          </div>
          {stuckLeads.length === 0 ? (
            <p className="text-xs text-[var(--ink-secondary)] py-6 text-center">
              All active leads have been touched recently.
            </p>
          ) : (
            <ul className="space-y-2">
              {stuckLeads.map((lead) => (
                <li
                  key={lead.token}
                  className="glass-card rounded-[var(--radius-md)] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/queue?lead=${lead.token}`)}
                        className="text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate block cursor-pointer"
                      >
                        {lead.displayName}
                      </button>
                      <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                        {lead.ownerName} · {lead.stage.replace('_', ' ')}
                      </p>
                    </div>
                    <Badge tone="danger">
                      <Clock className="h-3 w-3" /> {Math.round(lead.hoursUntouched)}h
                    </Badge>
                  </div>
                  {!isLive && (
                    <div className="flex justify-end">
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => reassignLead(lead.token as never, 'Riya Sharma')}
                      >
                        Reassign to Riya
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
