import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RequireAuth } from '@/app/RequireAuth';
import { AppShell } from '@/components/layout/AppShell';
import { LoginPage } from '@/features/auth/LoginPage';
import { TriPaneWorkspace } from '@/features/queue/TriPaneWorkspace';
import { PipelinePage } from '@/features/pipeline/PipelinePage';
import { CalendarPage } from '@/features/calendar/CalendarPage';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { SecurityPage } from '@/features/security/SecurityPage';
import { WalkInPage } from '@/features/walkin/WalkInPage';

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/walk-in',
    element: <WalkInPage />,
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
          { path: 'pipeline', element: <PipelinePage /> },
          { path: 'calendar', element: <CalendarPage /> },
          { path: 'analytics', element: <AnalyticsPage /> },
          { path: 'security', element: <SecurityPage /> },
          { path: '*', element: <Navigate to="/queue" replace /> },
        ],
      },
    ],
  },
]);
