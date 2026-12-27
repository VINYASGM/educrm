import { Mail, MessageSquare, PhoneMissed, PhoneOutgoing, QrCode, Video, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { getCountdown } from '@/lib/timers';
import { STAGE_LABELS, type ChannelType, type LeadRecord } from '@/types/domain';
import { Badge } from '@/components/ui/Badge';
import { useLiquidSurface } from '@/hooks/useLiquidSurface';
import { hasContactConsent } from '@/lib/dpdp';
import type { QueueFilter } from '@/lib/queueRanking';

const CHANNEL_ICON: Partial<Record<ChannelType, typeof MessageSquare>> = {
  whatsapp: MessageCircle,
  voice: PhoneOutgoing,
  sms: MessageSquare,
  email: Mail,
  web_chat: MessageSquare,
  video: Video,
  walk_in: QrCode,
};

export const QUEUE_FILTERS: { id: QueueFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'wa_expiring', label: 'WA <2h' },
  { id: 'sla_overdue', label: 'SLA' },
  { id: 'missed_call', label: 'Missed' },
];

export function QueueCard({
  lead,
  selected,
  nowMs,
  onSelect,
}: {
  lead: LeadRecord;
  selected: boolean;
  nowMs: number;
  onSelect: () => void;
}) {
  const surfaceRef = useLiquidSurface<HTMLButtonElement>({ specularOnly: true });
  const wa = getCountdown(lead.waWindowExpiresAt, nowMs);
  const Icon = lead.missedCall ? PhoneMissed : (CHANNEL_ICON[lead.lastChannel] ?? MessageSquare);

  return (
    <button
      ref={surfaceRef}
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'glass-card glass-card-interactive glass-specular relative flex w-full flex-col gap-1.5 rounded-[var(--radius-lg)] px-3 py-2.5 text-left cursor-pointer active:scale-[0.99]',
        selected && 'glass-card-selected'
      )}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="absolute inset-y-3 left-1.5 w-[3px] rounded-full bg-[var(--accent-primary)]"
        />
      )}

      <div className="flex items-start justify-between gap-2 min-w-0">
        <span className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
          {lead.displayName}
        </span>
        <Icon
          className={cn(
            'h-3.5 w-3.5 shrink-0 mt-0.5',
            lead.missedCall ? 'text-[var(--status-danger)]' : 'text-[var(--ink-muted)]'
          )}
        />
      </div>

      <p className="text-[11.5px] text-[var(--ink-secondary)] truncate">{lead.programme}</p>

      <div className="flex items-center justify-between gap-1.5 pt-0.5 min-w-0">
        <span className="flex items-center gap-1 min-w-0">
          {lead.missedCall ? (
            <Badge tone="danger">Missed</Badge>
          ) : lead.slaBreached ? (
            <Badge tone="danger">SLA Overdue</Badge>
          ) : (
            <Badge tone="neutral">{STAGE_LABELS[lead.stage]}</Badge>
          )}
          {lead.consent.isMinor && <Badge tone="warn">&lt;18</Badge>}
          {!hasContactConsent(lead.consent) && (
            <Badge tone="danger">{lead.consent.optedOut ? 'Opt-Out' : 'No DPDP'}</Badge>
          )}
        </span>

        {lead.waWindowExpiresAt && (
          <span
            className={cn(
              'font-mono text-[10.5px] tabular-nums shrink-0',
              wa.expired
                ? 'text-[var(--ink-muted)]'
                : wa.urgent
                  ? 'text-[var(--status-warn)] font-semibold'
                  : 'text-[var(--ink-secondary)]'
            )}
            title="WhatsApp 24h customer service window"
          >
            {wa.expired ? 'WA Closed' : `WA ${wa.label.slice(0, 5)}`}
          </span>
        )}
      </div>
    </button>
  );
}
