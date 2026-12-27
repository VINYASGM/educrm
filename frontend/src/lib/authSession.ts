import type { UserRole } from '@/types/identity';

export const SESSION_STORAGE_KEY = 'educrm_session_role';

const USER_ROLES: readonly UserRole[] = ['counsellor', 'team_lead', 'manager', 'dpo'];

interface SessionStorageReader {
  getItem(key: string): string | null;
}

interface SessionStorageWriter {
  setItem(key: string, value: string): void;
}

interface SessionStorageRemover {
  removeItem(key: string): void;
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

function getDefaultStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function loadSessionRole(storage: SessionStorageReader | null = getDefaultStorage()): UserRole | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(SESSION_STORAGE_KEY);
    return isUserRole(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveSessionRole(
  role: UserRole,
  storage: SessionStorageWriter | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(SESSION_STORAGE_KEY, role);
  } catch {
    // Storage may be unavailable in private browsing; the in-memory session still works.
  }
}

export function clearSessionRole(storage: SessionStorageRemover | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Storage may be unavailable in private browsing.
  }
}
