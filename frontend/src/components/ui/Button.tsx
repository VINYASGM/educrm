import React from 'react';
import { cn } from '@/lib/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'glass-btn-primary text-[var(--ink-on-accent)]',
      secondary:
        'glass-btn-secondary text-[var(--ink-primary)]',
      ghost:
        'bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--surface-subtle)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-primary)]',
      danger:
        'bg-[var(--status-danger-tint)] text-[var(--status-danger)] border border-[var(--status-danger-border)] hover:bg-[var(--status-danger-hover)] shadow-[var(--glass-inset-glow)]',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      xs: 'h-7 px-2.5 text-xs gap-1',
      sm: 'h-8 px-3 text-[13px] gap-1.5',
      md: 'h-9 px-3.5 text-[13px] gap-1.5',
      lg: 'h-11 px-4 text-sm gap-2',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'glass-btn inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap cursor-pointer',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
