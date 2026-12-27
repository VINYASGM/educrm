import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '@/app/AppContext';
import { canAccessRoute } from '@/lib/authNavigation';

export function RequireRole() {
  const { posture } = useApp();
  const location = useLocation();

  if (!canAccessRoute(posture.role, location.pathname)) {
    const fallback = location.pathname === '/security' && posture.role === 'team_lead'
      ? '/analytics'
      : '/queue';
    return <Navigate to={fallback} replace />;
  }

  return <Outlet />;
}
