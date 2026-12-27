import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Moon, QrCode, Search, ShieldCheck, Sun, User, X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { NAV_ITEMS } from '@/components/layout/SlimRail';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';

interface PaletteItem {
  id: string;
  run: () => void;
}

export function CommandPalette() {
  const {
    commandOpen,
    setCommandOpen,
    leads,
    posture,
    emitAudit,
    activateFailover,
    endFailover,
    theme,
    toggleTheme,
  } = useApp();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const mobilePanelRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const navigate = useNavigate();

  const q = query.trim().toLowerCase();

  const matchedRoutes = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) =>
          item.roles.includes(posture.role) &&
          (!q || item.label.toLowerCase().includes(q))
      ),
    [posture.role, q]
  );

  const matchedLeads = useMemo(() => {
    const base = leads.filter((l) => {
      if (!q) return true;
      return (
        l.displayName.toLowerCase().includes(q) ||
        l.programme.toLowerCase().includes(q) ||
        l.phoneLast4Hint.includes(q) ||
        l.token.toLowerCase().includes(q)
      );
    });
    return base.slice(0, 6);
  }, [leads, q]);

  const showWalkIn = !q || 'walk-in desk qr form'.includes(q);

  const closeAndReset = useCallback(() => {
    setCommandOpen(false);
    setActiveIndex(0);
  }, [setCommandOpen]);

  const goLead = useCallback(
    (token: string, label: string) => {
      emitAudit('SEARCH_EXECUTED', `Opened ${label} via Search (${q || 'quick jump'}).`, {
        leadToken: token as never,
      });
      setCommandOpen(false);
      setQuery('');
      navigate(`/queue?lead=${token}`);
    },
    [emitAudit, navigate, q, setCommandOpen]
  );

  const flatItems = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];
    for (const lead of matchedLeads) {
      list.push({ id: `lead-${lead.token}`, run: () => goLead(lead.token, lead.displayName) });
    }
    for (const item of matchedRoutes) {
      list.push({
        id: `route-${item.to}`,
        run: () => {
          setCommandOpen(false);
          setQuery('');
          navigate(item.to);
        },
      });
    }
    if (showWalkIn) {
      list.push({
        id: 'route-walk-in',
        run: () => {
          setCommandOpen(false);
          setQuery('');
          navigate('/walk-in');
        },
      });
    }
    list.push({
      id: 'action-failover',
      run: () => {
        if (posture.state === 'verified') {
          activateFailover('Triggered from Search (ISP failover drill)');
        } else {
          endFailover();
        }
        setCommandOpen(false);
      },
    });
    list.push({
      id: 'action-theme',
      run: () => {
        toggleTheme();
        setCommandOpen(false);
      },
    });
    return list;
  }, [
    activateFailover,
    endFailover,
    goLead,
    matchedLeads,
    matchedRoutes,
    navigate,
    posture.state,
    setCommandOpen,
    showWalkIn,
    toggleTheme,
  ]);

  // Focus inline search input when opened via ⌘K or mobile search icon
  useEffect(() => {
    if (!commandOpen) return;
    setActiveIndex(0);
    const t = window.setTimeout(() => {
      if (window.innerWidth >= 768) {
        inputRef.current?.focus();
      } else {
        mobileInputRef.current?.focus();
      }
    }, 10);
    return () => window.clearTimeout(t);
  }, [commandOpen]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!commandOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || mobilePanelRef.current?.contains(target)) return;
      closeAndReset();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAndReset();
        inputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeAndReset, commandOpen]);

  // Reset active highlight when query changes
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!commandOpen) {
        setCommandOpen(true);
        return;
      }
      setActiveIndex((prev) => (flatItems.length ? (prev + 1) % flatItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!commandOpen) {
        setCommandOpen(true);
        return;
      }
      setActiveIndex((prev) =>
        flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0
      );
    } else if (e.key === 'Enter' && commandOpen && flatItems[activeIndex]) {
      e.preventDefault();
      flatItems[activeIndex].run();
    }
  };

  let runningIdx = 0;

  const renderResults = () => (
    <div
      id={listboxId}
      role="listbox"
      aria-label="Search results and quick actions"
      className="max-h-[min(60dvh,420px)] overflow-y-auto p-2 space-y-2.5"
    >
      {matchedLeads.length > 0 && (
        <div>
          <p className="px-3 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
            Masked Leads (search logged)
          </p>
          <ul className="space-y-0.5">
            {matchedLeads.map((lead) => {
              const idx = runningIdx++;
              const active = idx === activeIndex;
              return (
                <li key={lead.token}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => goLead(lead.token, lead.displayName)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2.5 rounded-[18px] px-3 py-2 text-left cursor-pointer',
                      'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                      active
                        ? 'bg-[var(--glass-fill-hover)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-primary)] hover:bg-[var(--glass-fill-hover)]'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <User className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-medium text-[var(--ink-primary)] truncate">
                          {lead.displayName}
                        </span>
                        <span className="block text-[11px] text-[var(--ink-secondary)] truncate">
                          {lead.programme}
                        </span>
                      </span>
                    </span>
                    <span className="font-mono text-[10.5px] text-[var(--ink-muted)] shrink-0 tabular-nums">
                      {lead.maskedPhone}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {(matchedRoutes.length > 0 || showWalkIn) && (
        <div>
          <p className="px-3 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
            Navigate
          </p>
          <ul className="space-y-0.5">
            {matchedRoutes.map((item) => {
              const Icon = item.icon;
              const idx = runningIdx++;
              const active = idx === activeIndex;
              return (
                <li key={item.to}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      setCommandOpen(false);
                      setQuery('');
                      navigate(item.to);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-full px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)] cursor-pointer',
                      'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                      active ? 'bg-[var(--glass-fill-hover)]' : 'hover:bg-[var(--glass-fill-hover)]'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                      {item.shortcut}
                    </span>
                  </button>
                </li>
              );
            })}
            {showWalkIn && (() => {
              const idx = runningIdx++;
              const active = idx === activeIndex;
              return (
                <li>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      setCommandOpen(false);
                      setQuery('');
                      navigate('/walk-in');
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-full px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)] cursor-pointer',
                      'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                      active ? 'bg-[var(--glass-fill-hover)]' : 'hover:bg-[var(--glass-fill-hover)]'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <QrCode className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                      <span className="truncate">Walk-In Desk QR Form</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" aria-hidden="true" />
                  </button>
                </li>
              );
            })()}
          </ul>
        </div>
      )}

      <div>
        <p className="px-3 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
          Quick Actions
        </p>
        <div className="space-y-0.5">
          {(() => {
            const idx = runningIdx++;
            const active = idx === activeIndex;
            return (
              <button
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  if (posture.state === 'verified') {
                    activateFailover('Triggered from Search (ISP failover drill)');
                  } else {
                    endFailover();
                  }
                  setCommandOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-full px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)] cursor-pointer',
                  'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                  active ? 'bg-[var(--glass-fill-hover)]' : 'hover:bg-[var(--glass-fill-hover)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {posture.state === 'verified'
                      ? 'Simulate 4 h Failover Pass'
                      : 'Restore Verified Posture'}
                  </span>
                </span>
                <Badge tone={posture.state === 'verified' ? 'warn' : 'ok'}>
                  {posture.state === 'verified' ? 'Failover' : 'Restore'}
                </Badge>
              </button>
            );
          })()}
          {(() => {
            const idx = runningIdx++;
            const active = idx === activeIndex;
            return (
              <button
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  toggleTheme();
                  setCommandOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-full px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)] cursor-pointer',
                  'transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
                  active ? 'bg-[var(--glass-fill-hover)]' : 'hover:bg-[var(--glass-fill-hover)]'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {theme === 'dark' ? (
                    <Sun className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">
                    {theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                  </span>
                </span>
                <Badge tone="neutral">{theme === 'dark' ? 'Light' : 'Dark'}</Badge>
              </button>
            );
          })()}
        </div>
      </div>

      {matchedLeads.length === 0 && matchedRoutes.length === 0 && !showWalkIn && (
        <p className="px-3 py-4 text-center text-xs text-[var(--ink-secondary)]">
          No matches for “{query}”. Try a student name, programme, or last 4 digits.
        </p>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop inline search tab with exact-width floating glass slide-down */}
      <div ref={wrapRef} className="relative hidden md:block w-full max-w-xs">
        <div
          className={cn(
            'glass-input flex items-center gap-2 h-8 w-full rounded-full border px-3',
            commandOpen
              ? 'bg-[var(--glass-fill-active)] border-[var(--border-control)]'
              : 'border-[var(--border-subtle)] hover:border-[var(--border-default)]'
          )}
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Search leads, last-4, commands"
            aria-expanded={commandOpen}
            aria-controls={commandOpen ? listboxId : undefined}
            aria-autocomplete="list"
            value={query}
            onFocus={() => setCommandOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!commandOpen) setCommandOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search leads, last-4, commands…"
            className="flex-1 min-w-0 bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus-visible:outline-none focus-visible:shadow-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--glass-fill-pill)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        {commandOpen && (
          <div
            style={{ transformOrigin: 'top center' }}
            className="glass-lens glass-lens-refract liquid-enter-popover absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-[var(--radius-xl)]"
          >
            {renderResults()}
          </div>
        )}
      </div>

      {/* Mobile floating slide-down directly under GlobalBar */}
      {commandOpen && (
        <div
          ref={mobilePanelRef}
          style={{ transformOrigin: 'top center' }}
          className="glass-lens glass-lens-refract liquid-enter-popover absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-[var(--radius-xl)] md:hidden"
        >
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--glass-fill-recessed)] px-3.5 h-10">
            <Search className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
            <input
              ref={mobileInputRef}
              type="text"
              role="combobox"
              aria-label="Search leads, last-4, commands"
              aria-expanded={commandOpen}
              aria-controls={listboxId}
              aria-autocomplete="list"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Search leads, last-4, commands…"
              className="flex-1 min-w-0 bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus-visible:outline-none focus-visible:shadow-none"
            />
            <button
              type="button"
              aria-label="Close search"
              onClick={closeAndReset}
              className="glass-pill inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          {renderResults()}
        </div>
      )}
    </>
  );
}
