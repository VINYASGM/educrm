import {
  ArrowDownLeft,
  ArrowUpRight,
  Mail,
  MessageCircle,
  MessageSquare,
  PhoneOutgoing,
  QrCode,
  StickyNote,
  Video,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatTimeShort } from '@/lib/formatters';
import type { InboxThread } from '@/lib/inboxThreads';
import type { ChannelType } from '@/types/domain';
import { Badge } from '@/components/ui/Badge';
import { useLiquidSurface } from '@/hooks/useLiquidSurface';
import { hasContactConsent } from '@/lib/dpdp';

const CHANNEL_ICON: Record<ChannelType, typeof MessageSquare> = {
  whatsapp: MessageCircle,
  voice: PhoneOutgoing,
  sms: MessageSquare,
  email: Mail,
  web_chat: MessageSquare,
  video: Video,
  walk_in: QrCode,
  internal_note: StickyNote,
  system: MessageSquare,
};

const CHANNEL_LABEL: Record<ChannelType, string> = {
  whatsapp: 'WA',
  voice: 'Voice',
  sms: 'SMS',
  email: 'Email',
  web_chat: 'Chat',
  video: 'Video',
  walk_in: 'Walk-In',
  internal_note: 'Note',
  system: 'System',
};

export function InboxThreadRow({
  thread,
  selected,
  onSelect,
}: {
  thread: InboxThread;
  selected: boolean;
  onSelect: () => void;
}) {
  const surfaceRef = useLiquidSurface<HTMLButtonElement>({ specularOnly: true });
  const Icon = CHANNEL_ICON[thread.latestChannel] ?? MessageSquare;
  const isInbound = thread.latestDirection === 'inbound';
  const isOutbound = thread.latestDirection === 'outbound';
  const isArchived =
    thread.lead.stage === 'enrolled' ||
    thread.lead.stage === 'lost' ||
    !hasContactConsent(thread.lead.consent);

  return (
    <button
      ref={surfaceRef}
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'glass-card glass-card-interactive glass-specular relative flex w-full flex-col gap-1 rounded-[var(--radius-lg)] px-3 py-2.5 text-left cursor-pointer active:scale-[0.99]',
        selected && 'glass-card-selected'
      )}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="absolute inset-y-3 left-1.5 w-[3px] rounded-full bg-[var(--accent-primary)]"
        />
      )}

      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
          {thread.lead.displayName}
        </span>
        <span className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums shrink-0">
          {formatTimeShort(thread.lastTimestamp)}
        </span>
      </div>

      <p className="text-[11.5px] text-[var(--ink-secondary)] line-clamp-1">
        {isInbound && (
          <ArrowDownLeft
            aria-label="Inbound"
            className="inline h-3 w-3 mr-1 text-[var(--status-ok)] align-text-bottom"
          />
        )}
        {isOutbound && (
          <ArrowUpRight
            aria-label="Outbound"
            className="inline h-3 w-3 mr-1 text-[var(--ink-muted)] align-text-bottom"
          />
        )}
        {thread.preview}
      </p>

      <div className="flex items-center justify-between gap-1.5 pt-0.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="glass-pill inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--ink-secondary)]">
            <Icon className="h-3 w-3" />
            {CHANNEL_LABEL[thread.latestChannel]}
          </span>
          {thread.lead.stage === 'enrolled' && <Badge tone="ok">Enrolled</Badge>}
          {!hasContactConsent(thread.lead.consent) && (
            <Badge tone="danger">{thread.lead.consent.optedOut ? 'Opt-Out' : 'No DPDP'}</Badge>
          )}
          {!isArchived && isInbound && <Badge tone="accent">Inbound</Badge>}
        </span>
        <span className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums shrink-0">
          {thread.eventCount} {thread.eventCount === 1 ? 'msg' : 'msgs'}
        </span>
      </div>
    </button>
  );
}
