import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RequireAuth } from '@/app/RequireAuth';
import { RequireRole } from '@/app/RequireRole';
import { AppShell } from '@/components/layout/AppShell';
import { LoginPage } from '@/features/auth/LoginPage';
import { TriPaneWorkspace } from '@/features/queue/TriPaneWorkspace';

const PipelinePage = lazy(() =>
  import('@/features/pipeline/PipelinePage').then((m) => ({ default: m.PipelinePage }))
);
const CalendarPage = lazy(() =>
  import('@/features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const AnalyticsPage = lazy(() =>
  import('@/features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const SecurityPage = lazy(() =>
  import('@/features/security/SecurityPage').then((m) => ({ default: m.SecurityPage }))
);
const WalkInPage = lazy(() =>
  import('@/features/walkin/WalkInPage').then((m) => ({ default: m.WalkInPage }))
);

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full items-center justify-center p-6"
    >
      <div className="glass-pane rounded-full px-4 py-2 text-xs font-medium text-[var(--ink-secondary)]">
        Loading view…
      </div>
    </div>
  );
}

function withSuspense(node: React.ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{node}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/walk-in',
    element: withSuspense(<WalkInPage />),
  },
  {
    path: '/',
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/queue" replace /> },
          { path: 'queue', element: <TriPaneWorkspace /> },
          { path: 'inbox', element: <TriPaneWorkspace inboxMode /> },
          { path: 'pipeline', element: withSuspense(<PipelinePage />) },
          { path: 'calendar', element: withSuspense(<CalendarPage />) },
          {
            element: <RequireRole />,
            children: [
              { path: 'analytics', element: withSuspense(<AnalyticsPage />) },
              { path: 'security', element: withSuspense(<SecurityPage />) },
            ],
          },
          { path: '*', element: <Navigate to="/queue" replace /> },
        ],
      },
    ],
  },
]);
