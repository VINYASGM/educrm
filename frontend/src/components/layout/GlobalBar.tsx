import { Menu, Moon, PhoneCall, QrCode, Search, Sun } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '@/app/AppContext';
import { SecurityPosturePill } from './SecurityPosturePill';
import { UserMenu } from './UserMenu';
import { CommandPalette } from '@/features/command/CommandPalette';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { formatDuration } from '@/lib/formatters';
import { useLiveTimer } from '@/hooks/useLiveTimer';
import type { UserRole } from '@/types/identity';

const ROUTE_TITLES: Record<string, string> = {
  '/queue': 'Focus Queue',
  '/inbox': 'Unified Inbox',
  '/pipeline': 'Pipeline',
  '/calendar': 'Calendar & Walk-Ins',
  '/analytics': 'Team Analytics',
  '/security': 'Security & Compliance',
};

export function GlobalBar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { posture, apiMode, switchRole, setCommandOpen, callState, theme, toggleTheme } = useApp();
  const now = useLiveTimer(1000);

  const callSeconds =
    callState.active && callState.startedAt
      ? Math.max(0, Math.floor((now - callState.startedAt) / 1000))
      : 0;

  const title = ROUTE_TITLES[pathname] ?? 'Workspace';

  const handleRoleChange = (nextRole: UserRole) => {
    switchRole(nextRole);
    if (nextRole === 'counsellor' && (pathname === '/analytics' || pathname === '/security')) {
      navigate('/queue');
    } else if (nextRole === 'team_lead' && pathname === '/security') {
      navigate('/analytics');
    }
  };

  return (
    <header className="glass-pane relative z-30 flex items-center justify-between gap-3 h-[var(--global-bar-h)] px-3.5 lg:px-4 rounded-full shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="glass-pill inline-flex lg:hidden h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>
        <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)] truncate">
          {title}
        </h1>
        {apiMode !== 'live' && (
          <>
            <span className="hidden sm:inline text-[var(--border-default)]" aria-hidden="true">
              /
            </span>
            <GlassSelect<UserRole>
              id="demo-role-select"
              ariaLabel="Demo role switcher"
              title="Switch simulated role to test access scoping"
              size="xs"
              value={posture.role}
              onChange={handleRoleChange}
              options={[
                { value: 'counsellor', label: 'Counsellor' },
                { value: 'team_lead', label: 'Team Lead' },
                { value: 'manager', label: 'Manager' },
                { value: 'dpo', label: 'Admin / DPO' },
              ]}
              className="hidden sm:inline-flex"
            />
          </>
        )}
      </div>

      <CommandPalette />

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {callState.active && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--status-ok-border)] bg-[var(--status-ok-tint)] px-3 text-xs font-medium text-[var(--status-ok)] tabular-nums backdrop-blur-[12px] shadow-[var(--glass-inset-glow)]">
            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDuration(callSeconds)}
          </span>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="glass-pill inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <Link
            to="/walk-in"
            title="Open mobile Walk-In Desk QR form"
            className="glass-pill hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Desk QR</span>
          </Link>
        </div>
        <SecurityPosturePill />
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          aria-label="Open command search"
          className="glass-pill inline-flex md:hidden h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="flex items-center pl-2 border-l border-[var(--border-default)]">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
