import { describe, expect, it } from 'vitest';
import {
  SESSION_STORAGE_KEY,
  clearSessionRole,
  loadSessionRole,
  saveSessionRole,
} from '@/lib/authSession';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
    has(key: string) {
      return data.has(key);
    },
  };
}

const throwingStorage = {
  getItem(): string | null {
    throw new Error('storage blocked');
  },
  setItem() {
    throw new Error('storage blocked');
  },
  removeItem() {
    throw new Error('storage blocked');
  },
};

describe('per-tab auth session storage', () => {
  it('returns null when no session has been stored', () => {
    const storage = createMemoryStorage();
    expect(loadSessionRole(storage)).toBeNull();
  });

  it.each(['counsellor', 'team_lead', 'manager', 'dpo'] as const)(
    'restores the stored %s role',
    (role) => {
      const storage = createMemoryStorage({ [SESSION_STORAGE_KEY]: role });
      expect(loadSessionRole(storage)).toBe(role);
    }
  );

  it.each(['', 'admin', 'COUNSELLOR', '{"role":"dpo"}'])(
    'ignores invalid stored value %j',
    (value) => {
      const storage = createMemoryStorage({ [SESSION_STORAGE_KEY]: value });
      expect(loadSessionRole(storage)).toBeNull();
    }
  );

  it('saves the role under the dedicated session key and overwrites prior values', () => {
    const storage = createMemoryStorage();
    saveSessionRole('team_lead', storage);
    expect(storage.getItem(SESSION_STORAGE_KEY)).toBe('team_lead');
    saveSessionRole('dpo', storage);
    expect(storage.getItem(SESSION_STORAGE_KEY)).toBe('dpo');
  });

  it('clears only the session key on sign-out', () => {
    const storage = createMemoryStorage({
      [SESSION_STORAGE_KEY]: 'manager',
      educrm_theme: 'dark',
    });
    clearSessionRole(storage);
    expect(storage.has(SESSION_STORAGE_KEY)).toBe(false);
    expect(storage.getItem('educrm_theme')).toBe('dark');
  });

  it('fails closed without throwing when storage is unavailable', () => {
    expect(loadSessionRole(throwingStorage)).toBeNull();
    expect(() => saveSessionRole('dpo', throwingStorage)).not.toThrow();
    expect(() => clearSessionRole(throwingStorage)).not.toThrow();
  });
});
