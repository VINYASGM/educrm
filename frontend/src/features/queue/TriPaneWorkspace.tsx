import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Phone,
  Search,
  Video,
} from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useLiveTimer } from '@/hooks/useLiveTimer';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { filterQueueLeads, rankFocusQueue, type QueueFilter } from '@/lib/queueRanking';
import {
  buildInboxThreads,
  filterFocusQueueActive,
  INBOX_CHANNEL_FILTERS,
  type InboxChannelFilter,
} from '@/lib/inboxThreads';
import { formatDayHeading } from '@/lib/formatters';
import { STAGE_LABELS, STAGE_ORDER, type AdmissionStage } from '@/types/domain';
import { cn } from '@/lib/cn';
import { QueueCard, QUEUE_FILTERS } from '@/features/queue/QueueCard';
import { InboxThreadRow } from '@/features/queue/InboxThreadRow';
import { TimelineItem } from '@/features/timeline/TimelineItem';
import { ComposerShell, type ComposerChannel } from '@/features/composer/ComposerShell';
import { ContextInspectorPane } from '@/features/inspector/ContextInspectorPane';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/States';
import { hasContactConsent } from '@/lib/dpdp';

export function TriPaneWorkspace({ inboxMode = false }: { inboxMode?: boolean }) {
  const {
    leads,
    events,
    posture,
    apiMode,
    dataLoading,
    dataError,
    refreshLiveData,
    loadLeadDetails,
    simulateLoading,
    simulateError,
    setSimulateError,
    emitAudit,
    sendMessage,
    updateLeadStage,
    addAlternateContact,
    toggleOptOut,
    startCall,
    openDpdpBlock,
    addToast,
  } = useApp();

  const [params, setParams] = useSearchParams();
  const nowMs = useLiveTimer(1000);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [composerChannel, setComposerChannel] = useState<ComposerChannel>('whatsapp');
  const [injectedDraft, setInjectedDraft] = useState('');
  const [inboxQuery, setInboxQuery] = useState('');

  const filter = (params.get('filter') as QueueFilter) || 'all';
  const channelFilter = (params.get('channel') as InboxChannelFilter) || 'all';
  const selectedToken = params.get('lead');

  const activeQueueLeads = useMemo(() => filterFocusQueueActive(leads), [leads]);
  const rankedLeads = useMemo(
    () => rankFocusQueue(activeQueueLeads, nowMs),
    [activeQueueLeads, nowMs]
  );
  const visibleLeads = useMemo(
    () => filterQueueLeads(rankedLeads, filter, nowMs),
    [rankedLeads, filter, nowMs]
  );
  const inboxThreads = useMemo(
    () =>
      inboxMode
        ? buildInboxThreads(leads, events, { channel: channelFilter, query: inboxQuery })
        : [],
    [channelFilter, events, inboxMode, inboxQuery, leads]
  );
  const listLeads = useMemo(
    () => (inboxMode ? inboxThreads.map((t) => t.lead) : visibleLeads),
    [inboxMode, inboxThreads, visibleLeads]
  );

  const activeLead = useMemo(() => {
    if (selectedToken) {
      const found = leads.find((l) => l.token === selectedToken);
      if (found) return found;
    }
    return listLeads[0] ?? leads[0];
  }, [leads, listLeads, selectedToken]);

  const setFilter = useCallback(
    (next: QueueFilter) => {
      const copy = new URLSearchParams(params);
      copy.set('filter', next);
      setParams(copy, { replace: true });
    },
    [params, setParams]
  );

  const setChannelFilter = useCallback(
    (next: InboxChannelFilter) => {
      const copy = new URLSearchParams(params);
      copy.set('channel', next);
      setParams(copy, { replace: true });
    },
    [params, setParams]
  );

  const selectLead = useCallback(
    (token: string) => {
      const copy = new URLSearchParams(params);
      copy.set('lead', token);
      setParams(copy, { replace: true });
      emitAudit('LEAD_OPENED', `Opened masked profile & timeline (${token}).`, {
        leadToken: token as never,
      });
    },
    [emitAudit, params, setParams]
  );

  const leadEvents = useMemo(() => {
    if (!activeLead) return [];
    return events
      .filter((e) => e.leadToken === activeLead.token)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }, [activeLead, events]);

  // Group events by calendar day
  const groupedEvents = useMemo(() => {
    const groups: { day: string; items: typeof leadEvents }[] = [];
    for (const ev of leadEvents) {
      const day = formatDayHeading(ev.timestamp);
      const existing = groups.find((g) => g.day === day);
      if (existing) existing.items.push(ev);
      else groups.push({ day, items: [ev] });
    }
    return groups;
  }, [leadEvents]);

  // Fetch live lead details & timeline events when active lead changes.
  useEffect(() => {
    if (apiMode === 'live' && activeLead) {
      loadLeadDetails(activeLead.token);
    }
  }, [activeLead, apiMode, loadLeadDetails]);

  // Auto-collapse right rail below 1366px to give center composer clean single-row width
  useEffect(() => {
    const checkWidth = () => {
      if (window.innerWidth < 1366) setRightOpen(false);
    };
    checkWidth();
    window.addEventListener('resize', checkWidth);
    return () => window.removeEventListener('resize', checkWidth);
  }, []);

  // Keyboard navigation
  useKeyboardShortcuts([
    {
      key: 'j',
      handler: () => {
        if (listLeads.length === 0) return;
        const idx = listLeads.findIndex((l) => l.token === activeLead?.token);
        const next = listLeads[(idx + 1) % listLeads.length];
        selectLead(next.token);
      },
    },
    {
      key: 'k',
      handler: () => {
        if (listLeads.length === 0) return;
        const idx = listLeads.findIndex((l) => l.token === activeLead?.token);
        const prev = listLeads[(idx - 1 + listLeads.length) % listLeads.length];
        selectLead(prev.token);
      },
    },
    { key: '[', handler: () => setLeftOpen((v) => !v) },
    { key: ']', handler: () => setRightOpen((v) => !v) },
    { key: 'n', handler: () => setComposerChannel('internal_note') },
    {
      key: 'c',
      handler: () => {
        document.getElementById('composer-input')?.focus();
      },
    },
  ]);

  if (simulateError || (apiMode === 'live' && dataError)) {
    return (
      <div className="flex h-full items-center justify-center">
        <ErrorState
          message={
            apiMode === 'live' && dataError
              ? dataError
              : 'Simulated office network interruption — drafts are preserved locally.'
          }
          onRetry={() => {
            if (apiMode === 'live' && dataError) {
              refreshLiveData();
            } else {
              setSimulateError(false);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full gap-2.5 lg:gap-3 overflow-hidden">
      {/* Pane 1: Floating Rounded Focus Queue / Inbox Sheet */}
      {leftOpen && (
        <section
          aria-label={inboxMode ? 'Active inbox threads' : 'Ranked focus queue'}
          className="glass-pane flex h-full w-[280px] xl:w-[298px] shrink-0 flex-col rounded-[var(--radius-xl)] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--border-subtle)]">
            <div className="min-w-0">
              <span className="block text-xs font-semibold text-[var(--ink-primary)] truncate">
                {inboxMode ? 'Unified Inbox' : 'Focus Queue'}
                <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--ink-muted)] tabular-nums">
                  {listLeads.length}
                </span>
              </span>
              <span className="block text-[10.5px] text-[var(--ink-muted)]">
                {inboxMode ? 'Newest first' : 'By SLA urgency'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLeftOpen(false)}
              aria-label={inboxMode ? 'Hide inbox threads' : 'Hide focus queue'}
              title={inboxMode ? 'Hide inbox threads' : 'Hide focus queue'}
              className="glass-pill inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>

          {inboxMode ? (
            <>
              <div className="px-2.5 pt-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
                  <input
                    id="inbox-search"
                    name="inbox-search"
                    type="search"
                    value={inboxQuery}
                    onChange={(e) => setInboxQuery(e.target.value)}
                    placeholder="Search name, course, last 4…"
                    aria-label="Search inbox threads"
                    className="glass-input h-8 w-full rounded-full border border-[var(--border-subtle)] pl-8 pr-2.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-ring)] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1 px-2.5 py-2 border-b border-[var(--border-subtle)]">
                {INBOX_CHANNEL_FILTERS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setChannelFilter(ch.id)}
                    className={cn(
                      'glass-btn h-6 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer',
                      channelFilter === ch.id
                        ? 'glass-btn-primary text-[var(--ink-on-accent)]'
                        : 'glass-pill text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    )}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-1 px-2.5 py-2 border-b border-[var(--border-subtle)] overflow-x-auto">
              {QUEUE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'glass-btn h-6 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer',
                    filter === f.id
                      ? 'glass-btn-primary text-[var(--ink-on-accent)]'
                      : 'glass-pill text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {simulateLoading || (apiMode === 'live' && dataLoading && leads.length === 0) ? (
              <SkeletonRows count={6} />
            ) : inboxMode ? (
              inboxThreads.length === 0 ? (
                <EmptyState
                  title="No threads match"
                  description="Clear search or channel filters to see all student conversations."
                  actionLabel="Reset filters"
                  onAction={() => {
                    setChannelFilter('all');
                    setInboxQuery('');
                  }}
                />
              ) : (
                inboxThreads.map((thread) => (
                  <InboxThreadRow
                    key={thread.lead.token}
                    thread={thread}
                    selected={thread.lead.token === activeLead?.token}
                    onSelect={() => selectLead(thread.lead.token)}
                  />
                ))
              )
            ) : visibleLeads.length === 0 ? (
              <EmptyState
                title="No leads match this filter"
                description="Reset filters to view your full ranked admissions queue."
                actionLabel="Reset filters"
                onAction={() => setFilter('all')}
              />
            ) : (
              visibleLeads.map((lead) => (
                <QueueCard
                  key={lead.token}
                  lead={lead}
                  selected={lead.token === activeLead?.token}
                  nowMs={nowMs}
                  onSelect={() => selectLead(lead.token)}
                />
              ))
            )}
          </div>
        </section>
      )}

      {/* Pane 2: Floating Rounded Unified Timeline & Docked Glass Composer */}
      <section
        aria-label="Unified student timeline and composer"
        className="flex flex-1 min-w-0 flex-col gap-2.5 h-full bg-transparent"
      >
        {!activeLead ? (
          <div className="glass-pane flex flex-1 items-center justify-center rounded-[var(--radius-xl)]">
            <EmptyState
              title="Select a lead"
              description="Choose a student from the Focus Queue or press J to step to the next priority lead."
            />
          </div>
        ) : (
          <>
            <div className="glass-pane flex flex-1 min-h-0 flex-col rounded-[var(--radius-xl)] overflow-hidden">
            {/* Sticky Lead Action Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {!leftOpen && (
                  <button
                    type="button"
                    onClick={() => setLeftOpen(true)}
                    aria-label={inboxMode ? 'Show inbox threads' : 'Show focus queue'}
                    title={inboxMode ? 'Show inbox threads' : 'Show focus queue'}
                    className="glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                  </button>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                      {activeLead.displayName}
                    </h2>
                    <span className="pii-protected hidden sm:inline font-mono text-[11.5px] text-[var(--ink-secondary)] tabular-nums shrink-0">
                      {activeLead.maskedPhone}
                    </span>
                    {activeLead.consent.isMinor && <Badge tone="warn">&lt;18</Badge>}
                  </div>
                  <p className="text-[11.5px] text-[var(--ink-secondary)] truncate">
                    {activeLead.programme} · {activeLead.campus}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <GlassSelect<AdmissionStage>
                  id="header-stage-select"
                  ariaLabel="Admission stage"
                  size="sm"
                  align="right"
                  value={activeLead.stage}
                  onChange={(next) =>
                    updateLeadStage(activeLead.token, next, {
                      undoable: true,
                    })
                  }
                  options={STAGE_ORDER.map((st) => ({ value: st, label: STAGE_LABELS[st] }))}
                />

                <Button
                  size="sm"
                  variant="primary"
                  aria-disabled={!hasContactConsent(activeLead.consent)}
                  className={cn(!hasContactConsent(activeLead.consent) && 'opacity-60')}
                  onClick={() => startCall(activeLead)}
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Call
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  aria-disabled={!hasContactConsent(activeLead.consent)}
                  className={cn(
                    'hidden sm:inline-flex',
                    !hasContactConsent(activeLead.consent) && 'opacity-60'
                  )}
                  onClick={() => {
                    if (!hasContactConsent(activeLead.consent)) {
                      openDpdpBlock(activeLead);
                      return;
                    }
                    sendMessage(
                      activeLead.token,
                      'video',
                      'Issued sandboxed browser video room link (zero app download, audio-only fallback enabled).'
                    );
                    addToast({ message: 'Browser video link logged on timeline.' });
                  }}
                >
                  <Video className="h-3.5 w-3.5" aria-hidden="true" />
                  Video
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  aria-disabled={!hasContactConsent(activeLead.consent)}
                  className={cn(
                    'hidden xl:inline-flex',
                    !hasContactConsent(activeLead.consent) && 'opacity-60'
                  )}
                  onClick={() => {
                    if (!hasContactConsent(activeLead.consent)) {
                      openDpdpBlock(activeLead);
                      return;
                    }
                    setInjectedDraft(activeLead.snippets[0].body);
                    setComposerChannel('whatsapp');
                  }}
                  title="Insert approved fee brochure snippet"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Brochure
                </Button>

                {!rightOpen && (
                  <button
                    type="button"
                    onClick={() => setRightOpen(true)}
                    aria-label="Show context inspector"
                    title="Show context inspector"
                    className="glass-pill hidden md:inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <PanelRightOpen className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Chronological 7-Channel Timeline */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
              {groupedEvents.length === 0 ? (
                <EmptyState
                  title="No timeline events yet"
                  description="Place a masked call or send an approved WhatsApp template to start this conversation."
                />
              ) : (
                groupedEvents.map((group) => (
                  <div key={group.day} className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                      <span className="text-[11px] font-medium text-[var(--ink-muted)] shrink-0">
                        {group.day}
                      </span>
                      <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                    </div>
                    <div className="space-y-2.5">
                      {group.items.map((ev) => (
                        <TimelineItem
                          key={ev.id}
                          event={ev}
                          onAudioPlay={(evId) =>
                            emitAudit(
                              'AUDIO_PLAYED',
                              `Streamed call recording (${evId}) inline on ${activeLead.token}.`,
                              { leadToken: activeLead.token }
                            )
                          }
                        />
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
            </div>

            {/* Floating Docked Contextual Composer Capsule */}
            <ComposerShell
              lead={activeLead}
              nowMs={nowMs}
              activeChannel={composerChannel}
              onChannelChange={setComposerChannel}
              injectedDraft={injectedDraft}
              onConsumeInjectedDraft={() => setInjectedDraft('')}
              onSend={(channel, body, opts) => {
                sendMessage(activeLead.token, channel, body, opts);
                if (apiMode !== 'live') {
                  addToast({
                    message:
                      channel === 'internal_note'
                        ? 'Internal note saved (not sent to student).'
                        : `Sent via ${channel === 'whatsapp' ? 'WhatsApp' : channel.toUpperCase()}.`,
                  });
                }
              }}
            />
          </>
        )}
      </section>

      {/* Pane 3: Collapsible Context Inspector */}
      {rightOpen && activeLead && (
        <div className="hidden md:block h-full w-[296px] xl:w-[312px] shrink-0">
          <ContextInspectorPane
            lead={activeLead}
            actorId={posture.actorId}
            workstationId={posture.workstationId}
            onClose={() => setRightOpen(false)}
            onAddAltContact={(last4, rawPhone) =>
              addAlternateContact(activeLead.token, last4, rawPhone)
            }
            onToggleOptOut={() => toggleOptOut(activeLead.token)}
            onInsertSnippet={(text) => {
              setInjectedDraft(text);
              setComposerChannel('whatsapp');
            }}
            onSelectHouseholdMember={(token) => {
              const match = leads.find((l) => l.token === token);
              if (match) selectLead(match.token);
              else addToast({ message: `Household member ${token} is linked (read-only view).` });
            }}
            onDocPreview={(doc) =>
              emitAudit(
                'DOC_PREVIEWED',
                `Viewed watermarked preview of "${doc.label}" on ${activeLead.token}.`,
                { leadToken: activeLead.token }
              )
            }
          />
        </div>
      )}
    </div>
  );
}
