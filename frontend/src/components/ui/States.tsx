import { AlertCircle, Inbox, RotateCcw } from 'lucide-react';
import { Button } from './Button';

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="glass-pill inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)]">
        <Inbox className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-medium text-[var(--ink-primary)]">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-[var(--ink-secondary)] leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <Button size="sm" variant="secondary" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center px-6 py-10 text-center"
    >
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-tint)] text-[var(--status-danger)] backdrop-blur-[12px] shadow-[var(--glass-inset-glow)]">
        <AlertCircle className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-medium text-[var(--ink-primary)]">Could not load data</p>
      <p className="mt-1 max-w-xs text-xs text-[var(--ink-secondary)]">{message}</p>
      {onRetry && (
        <Button size="sm" variant="secondary" className="mt-4" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading records" className="space-y-2.5 p-3">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="glass-card rounded-[var(--radius-md)] p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="skeleton-bar h-3.5 w-32" />
            <div className="skeleton-bar h-3 w-12" />
          </div>
          <div className="skeleton-bar h-3 w-48" />
          <div className="flex items-center gap-2 pt-0.5">
            <div className="skeleton-bar h-4 w-16" />
            <div className="skeleton-bar h-4 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
