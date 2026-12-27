import { Undo2, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'ok' | 'warn' | 'danger';
  undoLabel?: string;
  onUndo?: () => void;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-[calc(var(--global-bar-h)+12px)] right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass-inverse glass-pill-refract liquid-enter-toast pointer-events-auto flex items-center justify-between gap-3 rounded-full border text-[var(--ink-inverse)] px-4 py-2.5 text-[13px]"
        >
          <span className="min-w-0 leading-snug">{t.message}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {t.onUndo && (
              <button
                type="button"
                onClick={() => {
                  t.onUndo?.();
                  onDismiss(t.id);
                }}
                className="glass-btn inline-flex h-7 items-center gap-1 rounded-full border border-[var(--accent-ring)] bg-[var(--accent-glass)] px-2.5 text-xs font-semibold text-[var(--ink-on-accent)] hover:bg-[var(--accent-glass-hover)] cursor-pointer"
              >
                <Undo2 className="h-3 w-3" />
                {t.undoLabel ?? 'Undo'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-inverse-muted)] hover:bg-[oklch(1_0_0_/_0.14)] hover:text-[var(--ink-inverse)] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
