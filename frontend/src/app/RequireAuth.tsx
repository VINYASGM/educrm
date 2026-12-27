import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '@/app/AppContext';

export function RequireAuth() {
  const { isAuthenticated, authBooting } = useApp();
  const location = useLocation();

  if (authBooting) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-dvh items-center justify-center p-6"
      >
        <div className="glass-pane rounded-full px-5 py-2.5 text-xs font-medium text-[var(--ink-secondary)]">
          Restoring secure session…
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return <Outlet />;
}
