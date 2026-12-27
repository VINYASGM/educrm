import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface GlassSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface GlassSelectProps<T extends string = string> {
  id?: string;
  value: T;
  onChange: (value: T) => void;
  options: GlassSelectOption<T>[];
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  menuClassName?: string;
  align?: 'left' | 'right';
  disabled?: boolean;
  fullWidth?: boolean;
  matchTriggerWidth?: boolean;
}

interface MenuCoords {
  top: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  openUp: boolean;
}

const SIZE_CLASSES: Record<NonNullable<GlassSelectProps['size']>, string> = {
  xs: 'h-7 px-2.5 text-xs gap-1.5',
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-[13px] gap-2',
  lg: 'h-11 px-4 text-sm gap-2',
};

export function GlassSelect<T extends string = string>({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  title,
  placeholder = 'Select…',
  size = 'sm',
  className,
  menuClassName,
  align = 'left',
  disabled = false,
  fullWidth = false,
  matchTriggerWidth = true,
}: GlassSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;

  const selectedOption = options.find((o) => o.value === value);

  const computeCoords = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const margin = 10;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const estimatedH = Math.min(280, options.length * 38 + 16);
    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < Math.min(estimatedH, 180) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, (openUp ? spaceAbove : spaceBelow) - gap));

    const minWidth = Math.max(matchTriggerWidth ? rect.width : 168, 140);
    const maxWidth = Math.min(340, viewportW - margin * 2);

    let left = align === 'right' ? rect.right - minWidth : rect.left;
    if (left + minWidth > viewportW - margin) {
      left = viewportW - margin - minWidth;
    }
    if (left < margin) left = margin;

    const top = openUp ? rect.top - gap : rect.bottom + gap;

    setCoords({ top, left, minWidth, maxWidth, maxHeight, openUp });
  }, [align, matchTriggerWidth, options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    computeCoords();
    const idx = options.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [open, computeCoords, options, value]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const onScrollOrResize = () => computeCoords();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => {
          let next = prev + 1;
          while (next < options.length && options[next]?.disabled) next++;
          return next < options.length ? next : prev;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => {
          let next = prev - 1;
          while (next >= 0 && options[next]?.disabled) next--;
          return next >= 0 ? next : prev;
        });
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveIndex(options.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const opt = options[activeIndex];
        if (opt && !opt.disabled) {
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [activeIndex, computeCoords, onChange, open, options]);

  // Keep active option visible when navigating via keyboard
  useEffect(() => {
    if (!open) return;
    const node = menuRef.current?.querySelector<HTMLElement>(`[data-option-idx="${activeIndex}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const handleSelect = (opt: GlassSelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          'glass-pill inline-flex items-center justify-between rounded-full font-medium text-[var(--ink-primary)] cursor-pointer select-none',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          open && 'bg-[var(--glass-fill-active)] border-[var(--glass-edge-bright)]',
          fullWidth && 'w-full',
          SIZE_CLASSES[size],
          className
        )}
      >
        <span className="truncate text-left">{selectedOption?.label ?? placeholder}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)] transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
            open && 'rotate-180'
          )}
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: coords.maxWidth,
              transform: coords.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 90,
            }}
          >
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel ?? 'Options'}
              aria-activedescendant={`${listboxId}-opt-${activeIndex}`}
              style={{
                maxHeight: coords.maxHeight,
                transformOrigin: coords.openUp ? 'bottom center' : 'top center',
              }}
              className={cn(
                'glass-lens glass-lens-refract liquid-enter-popover w-full overflow-y-auto rounded-[var(--radius-xl)] p-2 space-y-0.5',
                menuClassName
              )}
            >
              {options.map((opt, idx) => {
                const selected = opt.value === value;
                const active = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    id={`${listboxId}-opt-${idx}`}
                    data-option-idx={idx}
                    type="button"
                    role="option"
                    disabled={opt.disabled}
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(opt)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2.5 px-3.5 py-2 text-left text-[12.5px] leading-snug cursor-pointer',
                      opt.description ? 'rounded-[18px]' : 'rounded-full',
                      'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                      'disabled:opacity-45 disabled:cursor-not-allowed',
                      selected
                        ? 'bg-[var(--accent-glass)] text-[var(--ink-on-accent)] font-medium'
                        : active
                          ? 'bg-[var(--glass-fill-hover)] text-[var(--ink-primary)]'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--glass-fill-hover)]'
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.description && (
                        <span
                          className={cn(
                            'block text-[11px] truncate',
                            selected ? 'opacity-90' : 'text-[var(--ink-muted)]'
                          )}
                        >
                          {opt.description}
                        </span>
                      )}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
