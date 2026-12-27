import React from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'note';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, children, ...props }: BadgeProps) {
  const tones: Record<BadgeTone, string> = {
    neutral: 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
    accent: 'bg-[var(--accent-tint)] text-[var(--accent-primary)] border-[var(--accent-ring)]',
    ok: 'bg-[var(--status-ok-tint)] text-[var(--status-ok)] border-[var(--status-ok-border)]',
    warn: 'bg-[var(--status-warn-tint)] text-[var(--status-warn)] border-[var(--status-warn-border)]',
    danger: 'bg-[var(--status-danger-tint)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
    note: 'bg-[var(--note-badge-bg)] text-[var(--note-ink)] border-[var(--note-border-subtle)]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap backdrop-blur-[10px] shadow-[var(--glass-inset-glow)]',
        tones[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
