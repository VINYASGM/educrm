import { cn } from '@/lib/cn';
import { getInitials } from '@/lib/formatters';

interface AvatarMonogramProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const PALETTE = [
  'bg-[var(--mono-bg-0)] text-[var(--mono-fg-0)]',
  'bg-[var(--mono-bg-1)] text-[var(--mono-fg-1)]',
  'bg-[var(--mono-bg-2)] text-[var(--mono-fg-2)]',
  'bg-[var(--mono-bg-3)] text-[var(--mono-fg-3)]',
  'bg-[var(--mono-bg-4)] text-[var(--mono-fg-4)]',
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}

export function AvatarMonogram({ name, size = 'md', className }: AvatarMonogramProps) {
  const sizes = {
    sm: 'h-6 w-6 text-[10px]',
    md: 'h-8 w-8 text-xs',
    lg: 'h-10 w-10 text-[13px]',
  };
  const color = PALETTE[hashName(name) % PALETTE.length];

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--glass-edge-soft)] font-semibold select-none backdrop-blur-[10px] shadow-[var(--glass-inset-glow)]',
        sizes[size],
        color,
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
