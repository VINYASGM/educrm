import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Kanban, Lock, Phone, Table2 } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { STAGE_LABELS, STAGE_ORDER, type AdmissionStage } from '@/types/domain';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { hasContactConsent } from '@/lib/dpdp';

export function PipelinePage() {
  const { leads, posture, updateLeadStage, startCall, emitAudit, addToast } = useApp();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [stageFilter, setStageFilter] = useState<'all' | AdmissionStage>('all');

  const view = params.get('view') === 'kanban' ? 'kanban' : 'table';

  const setView = (next: 'table' | 'kanban') => {
    const copy = new URLSearchParams(params);
    copy.set('view', next);
    setParams(copy, { replace: true });
  };

  const scopedLeads = useMemo(() => {
    const base =
      posture.role === 'counsellor'
        ? leads.filter((l) => l.ownerId === posture.actorId)
        : leads;
    if (stageFilter === 'all') return base;
    return base.filter((l) => l.stage === stageFilter);
  }, [leads, posture.actorId, posture.role, stageFilter]);

  return (
    <div className="flex h-full w-full min-w-0 max-w-full flex-col gap-2.5 lg:gap-3 overflow-hidden bg-transparent">
      {/* Floating Toolbar Capsule */}
      <div className="glass-pane flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-full shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
            {posture.role === 'counsellor' ? 'My Assigned Pipeline' : 'Admissions Pipeline'}
          </h2>
          <Badge tone="neutral">{scopedLeads.length} leads</Badge>
          {posture.role === 'counsellor' && (
            <button
              type="button"
              onClick={() => {
                emitAudit('EXPORT_DENIED', 'Blocked bulk CSV export click on Pipeline table.', {
                  severity: 'warn',
                });
                addToast({
                  message: 'CSV export is blocked for Counsellor scope (logged to audit trail).',
                });
              }}
              className="glass-pill hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-secondary)] cursor-pointer"
            >
              <Lock className="h-3 w-3" /> Export Locked
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <GlassSelect<'all' | AdmissionStage>
            id="pipeline-stage-filter"
            ariaLabel="Filter by stage"
            size="sm"
            value={stageFilter}
            onChange={setStageFilter}
            options={[
              { value: 'all', label: 'All stages' },
              ...STAGE_ORDER.map((s) => ({ value: s, label: STAGE_LABELS[s] })),
            ]}
          />

          <div className="glass-recessed inline-flex rounded-full border border-[var(--border-default)] p-0.5">
            <button
              type="button"
              onClick={() => setView('table')}
              aria-pressed={view === 'table'}
              className={cn(
                'glass-btn inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium cursor-pointer',
                view === 'table'
                  ? 'glass-card glass-card-selected text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              )}
            >
              <Table2 className="h-3.5 w-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setView('kanban')}
              aria-pressed={view === 'kanban'}
              className={cn(
                'glass-btn inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium cursor-pointer',
                view === 'kanban'
                  ? 'glass-card glass-card-selected text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              )}
            >
              <Kanban className="h-3.5 w-3.5" /> Kanban
            </button>
          </div>
        </div>
      </div>

      {view === 'table' ? (
        <div className="flex-1 overflow-auto">
          <div className="glass-pane overflow-x-auto rounded-[var(--radius-xl)]">
            <table className="w-full min-w-[780px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] text-[11.5px] font-medium text-[var(--ink-secondary)]">
                  <th className="px-3.5 py-2.5">Student</th>
                  <th className="px-3.5 py-2.5">Masked Contact</th>
                  <th className="px-3.5 py-2.5">Programme</th>
                  <th className="px-3.5 py-2.5">Stage</th>
                  <th className="px-3.5 py-2.5">Source</th>
                  <th className="px-3.5 py-2.5">Owner</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {scopedLeads.map((lead) => (
                  <tr key={lead.token} className="transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--glass-fill-pill)]">
                    <td className="px-3.5 py-2.5 font-medium text-[var(--ink-primary)]">
                      <button
                        type="button"
                        onClick={() => navigate(`/queue?lead=${lead.token}`)}
                        className="hover:text-[var(--accent-primary)] hover:underline text-left cursor-pointer"
                      >
                        {lead.displayName}
                      </button>
                    </td>
                    <td className="pii-protected px-3.5 py-2.5 font-mono text-xs text-[var(--ink-secondary)] tabular-nums">
                      {lead.maskedPhone}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] max-w-[220px] truncate">
                      {lead.programme}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <GlassSelect<AdmissionStage>
                        id={`tbl-st-${lead.token}`}
                        ariaLabel={`Stage for ${lead.displayName}`}
                        size="xs"
                        value={lead.stage}
                        onChange={(next) =>
                          updateLeadStage(lead.token, next, {
                            undoable: true,
                          })
                        }
                        options={STAGE_ORDER.map((s) => ({ value: s, label: STAGE_LABELS[s] }))}
                      />
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
                      {lead.source}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
                      {lead.ownerName}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <Button
                        size="xs"
                        variant="secondary"
                        aria-disabled={!hasContactConsent(lead.consent)}
                        className={cn(!hasContactConsent(lead.consent) && 'opacity-60')}
                        onClick={() => startCall(lead)}
                      >
                        <Phone className="h-3 w-3" aria-hidden="true" /> Call
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-w-0 w-full overflow-x-auto overflow-y-hidden pb-1">
          <div className="inline-flex h-full gap-3">
            {STAGE_ORDER.slice(0, 7).map((stage) => {
              const items = scopedLeads.filter((l) => l.stage === stage);
              return (
                <div
                  key={stage}
                  className="glass-recessed flex h-full w-64 shrink-0 flex-col rounded-[var(--radius-xl)] overflow-hidden"
                >
                  <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle)]">
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      {STAGE_LABELS[stage]}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {items.length}
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {items.map((lead) => (
                      <div
                        key={lead.token}
                        className="glass-card glass-card-interactive rounded-[var(--radius-lg)] p-2.5 space-y-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/queue?lead=${lead.token}`)}
                          className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] text-left block truncate w-full cursor-pointer"
                        >
                          {lead.displayName}
                        </button>
                        <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                          {lead.programme}
                        </p>
                        <div className="space-y-1.5 pt-1">
                          <span className="pii-protected block font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
                            {lead.maskedPhone}
                          </span>
                          <GlassSelect<AdmissionStage>
                            id={`kb-st-${lead.token}`}
                            ariaLabel={`Move ${lead.displayName}`}
                            size="xs"
                            fullWidth
                            value={lead.stage}
                            onChange={(next) =>
                              updateLeadStage(lead.token, next, {
                                undoable: true,
                              })
                            }
                            options={STAGE_ORDER.map((st) => ({ value: st, label: STAGE_LABELS[st] }))}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
