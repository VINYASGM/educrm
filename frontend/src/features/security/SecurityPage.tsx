import { useSearchParams } from 'react-router-dom';
import { Activity, Laptop, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { formatAuditTime } from '@/lib/formatters';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

type SecTab = 'audit' | 'devices' | 'dpdp' | 'ueba';

const SEC_TABS: { id: SecTab; label: string; icon: typeof ShieldCheck }[] = [
  { id: 'audit', label: 'Append-Only Audit Log', icon: Activity },
  { id: 'devices', label: 'Devices & IP Gate', icon: Laptop },
  { id: 'dpdp', label: 'DPDP Rule 8(3) Ledger', icon: ShieldCheck },
  { id: 'ueba', label: 'UEBA Velocity Radar', icon: ShieldAlert },
];

export function SecurityPage() {
  const {
    auditLog,
    devices,
    dpdpLedger,
    uebaAlerts,
    posture,
    toggleDeviceStatus,
    freezeUebaSession,
    activateFailover,
    endFailover,
  } = useApp();

  const [params, setParams] = useSearchParams();
  const activeTab = (params.get('tab') as SecTab) || 'audit';

  const setTab = (tab: SecTab) => {
    const copy = new URLSearchParams(params);
    copy.set('tab', tab);
    setParams(copy, { replace: true });
  };

  return (
    <div className="flex h-full flex-col gap-2.5 lg:gap-3 overflow-hidden bg-transparent">
      <div className="glass-pane rounded-[var(--radius-xl)] px-4 lg:px-5 pt-4 pb-2 shrink-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              Security, Containment & DPDP Console
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Live session actions record directly into the read-only audit explorer below.
            </p>
          </div>
          {posture.state === 'verified' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => activateFailover('Security console failover drill')}
            >
              Simulate 4 h Failover Pass
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={endFailover}>
              Restore Office Verified State
            </Button>
          )}
        </div>

        <div role="tablist" aria-label="Security sections" className="flex items-center gap-1 overflow-x-auto">
          {SEC_TABS.map((t) => {
            const Icon = t.icon;
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTab(t.id)}
                className={cn(
                  'glass-btn inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium whitespace-nowrap cursor-pointer',
                  selected
                    ? 'glass-btn-primary text-[var(--ink-on-accent)]'
                    : 'border-transparent text-[var(--ink-secondary)] hover:bg-[var(--glass-fill-pill)] hover:text-[var(--ink-primary)]'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'audit' && (
          <div className="glass-pane overflow-x-auto rounded-[var(--radius-xl)]">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] text-[11px] font-medium text-[var(--ink-secondary)]">
                  <th className="px-3.5 py-2.5">Time (IST)</th>
                  <th className="px-3.5 py-2.5">Actor / Desk</th>
                  <th className="px-3.5 py-2.5">Action</th>
                  <th className="px-3.5 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {auditLog.map((entry) => (
                  <tr key={entry.id} className="transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--glass-fill-pill)]">
                    <td className="px-3.5 py-2.5 font-mono text-[var(--ink-secondary)] tabular-nums whitespace-nowrap">
                      {formatAuditTime(entry.timestamp)}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span className="font-medium text-[var(--ink-primary)]">{entry.actorName}</span>
                      <span className="ml-1.5 font-mono text-[10.5px] text-[var(--ink-muted)]">
                        {entry.workstationId}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <Badge
                        tone={
                          entry.severity === 'critical'
                            ? 'danger'
                            : entry.severity === 'warn'
                              ? 'warn'
                              : 'neutral'
                        }
                      >
                        {entry.action}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-[var(--ink-primary)]">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'devices' && (
          <div className="glass-pane overflow-x-auto rounded-[var(--radius-xl)]">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] text-[11px] font-medium text-[var(--ink-secondary)]">
                  <th className="px-3.5 py-2.5">Workstation</th>
                  <th className="px-3.5 py-2.5">Owner</th>
                  <th className="px-3.5 py-2.5">Passkey</th>
                  <th className="px-3.5 py-2.5">Egress IP</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {devices.map((d) => (
                  <tr key={d.id} className="transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--glass-fill-pill)]">
                    <td className="px-3.5 py-2.5 font-mono font-medium text-[var(--ink-primary)]">
                      {d.label}
                    </td>
                    <td className="px-3.5 py-2.5 text-[var(--ink-primary)]">{d.ownerName}</td>
                    <td className="px-3.5 py-2.5 text-[var(--ink-secondary)]">{d.passkeyType}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[var(--ink-secondary)] tabular-nums">
                      {d.ipMasked}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge tone={d.status === 'active' ? 'ok' : 'danger'}>{d.status}</Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <Button
                        size="xs"
                        variant={d.status === 'active' ? 'danger' : 'secondary'}
                        onClick={() => toggleDeviceStatus(d.id)}
                      >
                        {d.status === 'active' ? 'Revoke' : 'Restore'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'dpdp' && (
          <div className="glass-pane overflow-x-auto rounded-[var(--radius-xl)]">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] text-[11px] font-medium text-[var(--ink-secondary)]">
                  <th className="px-3.5 py-2.5">Data Principal</th>
                  <th className="px-3.5 py-2.5">Rule 8(3) Lifecycle</th>
                  <th className="px-3.5 py-2.5">Request Type</th>
                  <th className="px-3.5 py-2.5">Purge Due</th>
                  <th className="px-3.5 py-2.5">Hashed Suppression</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {dpdpLedger.map((row) => (
                  <tr key={row.id} className="transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--glass-fill-pill)]">
                    <td className="px-3.5 py-2.5 font-medium text-[var(--ink-primary)]">
                      {row.subjectLabel}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge
                        tone={
                          row.state === 'Active'
                            ? 'ok'
                            : row.state === 'Quarantined'
                              ? 'warn'
                              : 'neutral'
                        }
                      >
                        {row.state}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-[var(--ink-secondary)]">{row.requestType}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[var(--ink-secondary)] tabular-nums">
                      {row.purgeDueDate}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[var(--ink-secondary)] tabular-nums">
                      {row.suppressedHashCount} hash(es)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'ueba' && (
          <div className="space-y-3 max-w-3xl">
            {uebaAlerts.map((alert) => (
              <div
                key={alert.id}
                className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-xl)] p-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      {alert.actorName} ({alert.workstationId})
                    </span>
                    <Badge tone={alert.status === 'frozen' ? 'danger' : 'warn'}>
                      {alert.status === 'frozen' ? 'Session Frozen' : alert.viewRate}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">{alert.reason}</p>
                </div>
                <Button
                  size="sm"
                  variant={alert.status === 'frozen' ? 'secondary' : 'danger'}
                  disabled={alert.status === 'frozen'}
                  onClick={() => freezeUebaSession(alert.id)}
                >
                  {alert.status === 'frozen' ? 'Frozen' : 'Freeze Session'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
