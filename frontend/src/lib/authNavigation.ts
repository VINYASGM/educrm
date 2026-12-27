import type { UserRole } from '@/types/identity';

const DEFAULT_PATH = '/queue';

const ROUTE_ACCESS: Record<string, readonly UserRole[]> = {
  '/queue': ['counsellor', 'team_lead', 'manager', 'dpo'],
  '/inbox': ['counsellor', 'team_lead', 'manager', 'dpo'],
  '/pipeline': ['counsellor', 'team_lead', 'manager', 'dpo'],
  '/calendar': ['counsellor', 'team_lead', 'manager', 'dpo'],
  '/analytics': ['team_lead', 'manager', 'dpo'],
  '/security': ['manager', 'dpo'],
};

function getPathname(target: string): string {
  return target.split(/[?#]/, 1)[0];
}

export function sanitizeNextPath(next: unknown): string | null {
  if (typeof next !== 'string' || next.length === 0) return null;
  if (!next.startsWith('/') || next.startsWith('//')) return null;
  if (next.includes('\\') || /[\u0000-\u001f\u007f]/.test(next)) return null;
  const pathname = getPathname(next);
  if (!Object.prototype.hasOwnProperty.call(ROUTE_ACCESS, pathname)) return null;
  return next;
}

export function canAccessRoute(role: UserRole, pathname: string): boolean {
  const allowedRoles = ROUTE_ACCESS[getPathname(pathname)];
  if (!allowedRoles) return true;
  return allowedRoles.includes(role);
}

export function resolvePostLoginPath(role: UserRole, next: unknown): string {
  const safePath = sanitizeNextPath(next);
  if (!safePath) return DEFAULT_PATH;

  const pathname = getPathname(safePath);
  const allowedRoles = ROUTE_ACCESS[pathname];
  if (allowedRoles?.includes(role)) return safePath;

  if (pathname === '/security' && role === 'team_lead') return '/analytics';
  return DEFAULT_PATH;
}
