import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useApp } from '@/app/AppContext';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { SlimRail } from '@/components/layout/SlimRail';
import { GlobalBar } from '@/components/layout/GlobalBar';
import { SoftphoneStrip } from '@/features/softphone/SoftphoneStrip';
import { DispositionDrawer } from '@/features/disposition/DispositionDrawer';

export function AppShell() {
  const { posture, setCommandOpen } = useApp();
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useKeyboardShortcuts([
    {
      key: 'k',
      metaOrCtrl: true,
      allowInInput: true,
      handler: (e) => {
        e.preventDefault();
        setCommandOpen(true);
      },
    },
  ]);

  return (
    <div className="relative z-10 flex h-dvh w-full gap-2.5 lg:gap-3 p-2.5 lg:p-3 overflow-hidden bg-transparent text-[var(--ink-primary)]">
      <SlimRail
        role={posture.role}
        collapsed={railCollapsed}
        onToggleCollapse={() => setRailCollapsed((v) => !v)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />
      <div className="flex flex-1 flex-col gap-2.5 lg:gap-3 min-w-0 overflow-hidden bg-transparent">
        <GlobalBar onOpenMobileNav={() => setMobileNavOpen(true)} />
        <SoftphoneStrip />
        <main id="main-content" className="flex-1 min-h-0 overflow-hidden bg-transparent">
          <Outlet />
        </main>
      </div>
      <DispositionDrawer />
    </div>
  );
}
