import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  widthClass?: string;
  side?: 'center' | 'right';
}

export function Overlay({
  open,
  onClose,
  title,
  description,
  children,
  widthClass = 'max-w-lg',
  side = 'center',
}: OverlayProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = panelRef.current?.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      previousFocus.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex',
        side === 'center' ? 'items-center justify-center p-4' : 'items-stretch justify-end'
      )}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close dialog backdrop"
        onClick={onClose}
        className="glass-scrim fixed inset-0 cursor-default border-0"
      />
      <div
        ref={panelRef}
        className={cn(
          'glass-lens glass-lens-refract relative z-10 flex flex-col overflow-hidden w-full',
          side === 'center'
            ? cn('liquid-enter-modal rounded-[var(--radius-xl)] max-h-[88dvh]', widthClass)
            : cn('liquid-enter-drawer my-3 mr-3 h-[calc(100dvh-24px)] max-w-md rounded-[var(--radius-xl)]', widthClass)
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-3.5 shrink-0 bg-[var(--glass-fill-recessed)]">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)] truncate">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
