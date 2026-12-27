import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '@/app/AppContext';

export function RequireAuth() {
  const { isAuthenticated } = useApp();
  const location = useLocation();

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return <Outlet />;
}
