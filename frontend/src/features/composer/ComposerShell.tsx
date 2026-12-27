import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { countSmsSegments } from '@/lib/smsCounter';
import { getCountdown, isWithinCallingWindow } from '@/lib/timers';
import { DLT_TEMPLATES, WA_TEMPLATES } from '@/services/mock/fixtures';
import type { ChannelEvent, LeadRecord } from '@/types/domain';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { hasContactConsent, getDpdpBlockReason } from '@/lib/dpdp';
import { useApp } from '@/app/AppContext';

export type ComposerChannel = 'whatsapp' | 'sms' | 'email' | 'web_chat' | 'internal_note';

const TABS: { id: ComposerChannel; label: string; icon: typeof MessageSquare }[] = [
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'sms', label: 'SMS', icon: MessageSquare },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'web_chat', label: 'Chat', icon: MessageSquare },
  { id: 'internal_note', label: 'Internal Note', icon: Lock },
];

export function ComposerShell({
  lead,
  nowMs,
  activeChannel,
  onChannelChange,
  injectedDraft,
  onConsumeInjectedDraft,
  onSend,
}: {
  lead: LeadRecord;
  nowMs: number;
  activeChannel: ComposerChannel;
  onChannelChange: (c: ComposerChannel) => void;
  injectedDraft: string;
  onConsumeInjectedDraft: () => void;
  onSend: (channel: ChannelEvent['channel'], body: string, opts?: { templateName?: string }) => void;
}) {
  const { openDpdpBlock } = useApp();
  const [draft, setDraft] = useState('');
  const [selectedWaTpl, setSelectedWaTpl] = useState(WA_TEMPLATES[0].id);
  const [selectedDlt, setSelectedDlt] = useState(DLT_TEMPLATES[0].id);
  const [coalescingNotice, setCoalescingNotice] = useState(false);

  useEffect(() => {
    if (!injectedDraft) return;
    setDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${injectedDraft}` : injectedDraft));
    onConsumeInjectedDraft();
  }, [injectedDraft, onConsumeInjectedDraft]);

  const waCountdown = getCountdown(lead.waWindowExpiresAt, nowMs);
  const waExpired = activeChannel === 'whatsapp' && (waCountdown.expired || !lead.waWindowExpiresAt);
  const smsStats = countSmsSegments(draft);
  const withinCallingHours = isWithinCallingWindow();
  const isNote = activeChannel === 'internal_note';
  const dpdpBlocked = !isNote && !hasContactConsent(lead.consent);
  const dpdpBlockReason = getDpdpBlockReason(lead.consent);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (dpdpBlocked) {
      openDpdpBlock(lead);
      return;
    }

    if (waExpired) {
      const tpl = WA_TEMPLATES.find((t) => t.id === selectedWaTpl) ?? WA_TEMPLATES[0];
      const rendered = tpl.body
        .replace('{{1}}', lead.displayName.split(' ')[0])
        .replace('{{2}}', lead.programme)
        .replace('{{3}}', 'tomorrow 11 AM');
      onSend('whatsapp', rendered, { templateName: tpl.name });
      return;
    }

    if (!draft.trim()) return;
    onSend(activeChannel, draft.trim());
    setDraft('');
    if (activeChannel === 'whatsapp') {
      setCoalescingNotice(true);
      window.setTimeout(() => setCoalescingNotice(false), 3500);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'rounded-[var(--radius-xl)] px-4 pt-3 pb-3 shrink-0 transition-[background-color,border-color] duration-[var(--duration-fast)]',
        isNote ? 'glass-note' : 'glass-pane'
      )}
    >
      {/* Channel tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div role="tablist" aria-label="Composer channel" className="flex items-center gap-1 overflow-x-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeChannel === tab.id;
            const tabIsNote = tab.id === 'internal_note';
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onChannelChange(tab.id)}
                className={cn(
                  'glass-btn inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer',
                  selected
                    ? tabIsNote
                      ? 'bg-[var(--note-badge-bg)] text-[var(--note-ink)] border border-[var(--note-border-subtle)] shadow-[var(--glass-inset-glow)]'
                      : 'bg-[var(--accent-tint)] text-[var(--accent-primary)] border border-[var(--accent-ring)] shadow-[var(--glass-inset-glow)]'
                    : 'text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--glass-fill-pill)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Contextual status indicator */}
        <div className="flex items-center gap-2 text-[11px] shrink-0">
          {activeChannel === 'whatsapp' && (
            <Badge tone={waExpired ? 'danger' : waCountdown.urgent ? 'warn' : 'ok'}>
              <Clock className="h-3 w-3" />
              <span className="font-mono tabular-nums">
                {waExpired ? '24h Window Closed' : `CSW ${waCountdown.label}`}
              </span>
            </Badge>
          )}
          {activeChannel === 'sms' && (
            <span className="font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums">
              {smsStats.chars}/{smsStats.perPart} · {smsStats.parts} part{smsStats.parts === 1 ? '' : 's'} · {smsStats.encoding}
            </span>
          )}
          {isNote && (
            <Badge tone="note">
              <Lock className="h-3 w-3" />
              Private — Never sent to student
            </Badge>
          )}
        </div>
      </div>

      {dpdpBlocked ? (
        <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-tint)] backdrop-blur-[12px] px-3 py-2.5 text-xs text-[var(--status-danger)] flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-medium">
              DPDP Compliance — {dpdpBlockReason}
            </span>
          </span>
          <Button
            size="xs"
            variant="danger"
            type="button"
            onClick={() => openDpdpBlock(lead)}
          >
            DPDP Compliance
          </Button>
        </div>
      ) : waExpired ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--status-warn-border)] bg-[var(--status-warn-tint)] backdrop-blur-[14px] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--ink-primary)]">
              The 24-hour WhatsApp free-text window expired. Pick an approved Meta template to reopen:
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GlassSelect
              id="wa-tpl-select"
              ariaLabel="Approved WhatsApp template"
              size="sm"
              value={selectedWaTpl}
              onChange={setSelectedWaTpl}
              options={WA_TEMPLATES.map((t) => ({
                value: t.id,
                label: t.name,
                description: `${t.category}${t.decayWarning ? ' · 76d inactive!' : ''}`,
              }))}
              className="flex-1 min-w-[200px]"
            />
            <Button type="submit" variant="primary" size="sm">
              <Send className="h-3.5 w-3.5" />
              Send Recovery Template
            </Button>
          </div>
          {WA_TEMPLATES.find((t) => t.id === selectedWaTpl)?.decayWarning && (
            <p className="text-[11px] text-[var(--status-warn)]">
              Template decay warning: unused for 76 days — verify Meta approval status before sending at scale.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {activeChannel === 'sms' && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="dlt-tpl-select" className="text-[11px] font-medium text-[var(--ink-secondary)]">
                DLT Template:
              </label>
              <GlassSelect
                id="dlt-tpl-select"
                ariaLabel="DLT SMS template"
                size="xs"
                value={selectedDlt}
                onChange={(id) => {
                  setSelectedDlt(id);
                  const found = DLT_TEMPLATES.find((t) => t.id === id);
                  if (found) setDraft(found.body.replace('#var#', lead.programme.split('—')[0].trim()));
                }}
                options={DLT_TEMPLATES.map((t) => ({
                  value: t.id,
                  label: `[${t.header}] ${t.label}`,
                }))}
              />
              {!withinCallingHours && (
                <Badge tone="warn">Outside TRAI 9 AM–9 PM window</Badge>
              )}
              {smsStats.hasLockedTokens && (
                <span className="text-[11px] text-[var(--ink-muted)]">Keep `#url#` / `#cbn#` tokens intact</span>
              )}
            </div>
          )}

          <div className="flex items-end gap-2">
            <label htmlFor="composer-input" className="sr-only">
              {isNote ? 'Internal note' : `Message via ${activeChannel}`}
            </label>
            <textarea
              id="composer-input"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  handleSubmit(e);
                }
              }}
              placeholder={
                isNote
                  ? 'Write an internal memo visible only to your admissions team…'
                  : `Reply via ${activeChannel === 'whatsapp' ? 'WhatsApp' : activeChannel.toUpperCase()}… (Ctrl/⌘ + Enter to send)`
              }
              className={cn(
                'glass-input flex-1 min-h-[60px] max-h-36 resize-y rounded-[var(--radius-lg)] border px-3.5 py-2.5 text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]',
                isNote
                  ? 'border-[var(--note-border-subtle)]'
                  : 'border-[var(--border-default)]'
              )}
            />
            <Button
              type="submit"
              variant={isNote ? 'secondary' : 'primary'}
              size="md"
              disabled={!draft.trim()}
              className={cn(
                'shrink-0',
                isNote && 'border-[var(--note-border-subtle)] bg-[var(--note-badge-bg)] text-[var(--note-ink)] hover:bg-[var(--note-hover-bg)]'
              )}
            >
              {isNote ? <Lock className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
              {isNote ? 'Save Note' : 'Send'}
            </Button>
          </div>

          {coalescingNotice && (
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
              <Sparkles className="h-3 w-3 text-[var(--accent-primary)]" />
              Queued with 15–30 s reply coalescer to avoid duplicate Meta session charges.
            </p>
          )}
        </div>
      )}
    </form>
  );
}
