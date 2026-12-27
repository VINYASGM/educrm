import {
  CheckCheck,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
  QrCode,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatTimeShort } from '@/lib/formatters';
import type { ChannelEvent } from '@/types/domain';
import { InlineAudioPlayer } from './InlineAudioPlayer';
import { Badge } from '@/components/ui/Badge';

const CHANNEL_META: Record<
  ChannelEvent['channel'],
  { label: string; icon: typeof MessageSquare }
> = {
  voice: { label: 'Voice Call', icon: Phone },
  whatsapp: { label: 'WhatsApp', icon: MessageCircle },
  sms: { label: 'DLT SMS', icon: MessageSquare },
  email: { label: 'Email', icon: Mail },
  web_chat: { label: 'Web Chat', icon: MessageSquare },
  video: { label: 'Browser Video', icon: Video },
  walk_in: { label: 'Walk-In QR', icon: QrCode },
  internal_note: { label: 'Internal Note', icon: Lock },
  system: { label: 'System & DPDP', icon: ShieldCheck },
};

export function TimelineItem({
  event,
  onAudioPlay,
}: {
  event: ChannelEvent;
  onAudioPlay: (eventId: string) => void;
}) {
  const meta = CHANNEL_META[event.channel];
  const Icon = meta.icon;

  if (event.channel === 'system') {
    return (
      <div className="flex items-start gap-2.5 py-1.5 text-xs text-[var(--ink-secondary)]">
        <span className="glass-pill mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)]">
          <Icon className="h-3 w-3" />
        </span>
        <div className="min-w-0 flex-1 leading-relaxed">
          <span>{event.body}</span>
          <span className="ml-2 font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
            {formatTimeShort(event.timestamp)}
          </span>
        </div>
      </div>
    );
  }

  if (event.channel === 'internal_note') {
    return (
      <article className="glass-note rounded-[var(--radius-lg)] border border-[var(--note-border-subtle)] border-l-[3px] border-l-[var(--note-border)] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Badge tone="note">
              <Lock className="h-3 w-3" />
              Internal Only — Not Sent to Student
            </Badge>
            <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
              {event.author}
            </span>
          </div>
          <span className="font-mono text-[10.5px] text-[var(--note-ink)] tabular-nums">
            {formatTimeShort(event.timestamp)}
          </span>
        </div>
        <p className="mt-2 text-[13px] text-[var(--ink-primary)] whitespace-pre-wrap leading-relaxed">
          {event.body}
        </p>
      </article>
    );
  }

  return (
    <article
      className={cn(
        'glass-card rounded-[var(--radius-lg)] px-3.5 py-3',
        event.direction === 'outbound'
          ? 'border-[var(--border-subtle)]'
          : 'border-[var(--border-default)]'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="glass-pill inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)]">
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
            {event.author}
          </span>
          <span className="text-[11px] text-[var(--ink-muted)]">
            {meta.label} · {event.direction === 'inbound' ? 'Inbound' : 'Outbound'}
          </span>
          {event.templateName && (
            <Badge tone="accent">{event.templateName}</Badge>
          )}
        </div>

        <span className="flex items-center gap-1 font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums shrink-0">
          {event.waStatus === 'read' && (
            <CheckCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-label="Read" />
          )}
          {event.waStatus === 'delivered' && (
            <CheckCheck className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-label="Delivered" />
          )}
          {formatTimeShort(event.timestamp)}
        </span>
      </div>

      <p className="mt-2 text-[13px] text-[var(--ink-primary)] whitespace-pre-wrap leading-relaxed max-w-[68ch]">
        {event.body}
      </p>

      {event.meta && (
        <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">{event.meta}</p>
      )}

      {event.durationSec && (
        <InlineAudioPlayer
          durationSec={event.durationSec}
          onFirstPlay={() => onAudioPlay(event.id)}
        />
      )}
    </article>
  );
}
