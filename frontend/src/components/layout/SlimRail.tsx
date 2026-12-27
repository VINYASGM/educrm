import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  Inbox,
  Kanban,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import type { UserRole } from '@/types/identity';

export interface NavItem {
  to: string;
  label: string;
  icon: typeof Layers;
  shortcut: string;
  roles: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: '/queue',
    label: 'Focus Queue',
    icon: Layers,
    shortcut: 'G Q',
    roles: ['counsellor', 'team_lead', 'manager', 'dpo'],
  },
  {
    to: '/inbox',
    label: 'Unified Inbox',
    icon: Inbox,
    shortcut: 'G I',
    roles: ['counsellor', 'team_lead', 'manager', 'dpo'],
  },
  {
    to: '/pipeline',
    label: 'Pipeline',
    icon: Kanban,
    shortcut: 'G P',
    roles: ['counsellor', 'team_lead', 'manager', 'dpo'],
  },
  {
    to: '/calendar',
    label: 'Calendar',
    icon: Calendar,
    shortcut: 'G C',
    roles: ['counsellor', 'team_lead', 'manager', 'dpo'],
  },
  {
    to: '/analytics',
    label: 'Analytics',
    icon: BarChart3,
    shortcut: 'G A',
    roles: ['team_lead', 'manager', 'dpo'],
  },
  {
    to: '/security',
    label: 'Security',
    icon: ShieldCheck,
    shortcut: 'G S',
    roles: ['manager', 'dpo'],
  },
];

interface SlimRailProps {
  role: UserRole;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function SlimRail({
  role,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SlimRailProps) {
  const visible = NAV_ITEMS.filter((item) => item.roles.includes(role));

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onCloseMobile}
          className="glass-scrim fixed inset-0 z-40 lg:hidden border-0"
        />
      )}
      <aside
        className={cn(
          'glass-pane flex flex-col shrink-0 rounded-[var(--radius-xl)] select-none z-50 overflow-hidden',
          'transition-[width,transform] duration-[var(--dur-spring-sheet)] ease-[var(--ease-spring-sheet)]',
          'fixed inset-y-2.5 left-2.5 lg:static lg:inset-auto',
          mobileOpen ? 'translate-x-0 w-[228px]' : '-translate-x-[calc(100%+16px)] lg:translate-x-0',
          collapsed ? 'lg:w-[64px]' : 'lg:w-[228px]'
        )}
      >
        <div
          className={cn(
            'flex items-center h-[var(--global-bar-h)] border-b border-[var(--border-subtle)] shrink-0',
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="glass-btn-primary inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-on-accent)] text-[11px] font-semibold"
            >
              E
            </span>
            {!collapsed && (
              <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)] truncate">
                EduCRM
              </span>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse navigation rail"
              title="Collapse navigation"
              className="glass-pill hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <nav aria-label="Primary workspace navigation" className="flex-1 p-2.5 space-y-1.5 overflow-y-auto">
          {visible.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onCloseMobile}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center rounded-full h-9 text-[13px] font-medium whitespace-nowrap',
                    'transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--duration-fast)] ease-[var(--ease-spring-tactile)] active:scale-[0.98]',
                    collapsed ? 'justify-center px-0' : 'justify-between px-3 gap-2',
                    isActive
                      ? 'glass-card glass-card-selected text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--glass-fill-pill)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                  )
                }
              >
                <span className={cn('flex items-center gap-2.5 min-w-0', collapsed && 'justify-center')}>
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && (
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] hidden xl:inline">
                    {item.shortcut}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {collapsed && (
          <div className="p-2.5 border-t border-[var(--border-subtle)] space-y-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand navigation rail"
              title="Expand navigation"
              className="glass-pill hidden lg:flex w-full h-9 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
