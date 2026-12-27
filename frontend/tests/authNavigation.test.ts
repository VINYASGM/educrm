import { describe, expect, it } from 'vitest';
import { canAccessRoute, resolvePostLoginPath, sanitizeNextPath } from '@/lib/authNavigation';

describe('sanitizeNextPath', () => {
  it.each([
    '/queue',
    '/inbox?thread=thr_1',
    '/pipeline?stage=contacted',
    '/calendar',
    '/analytics?tab=team',
    '/security?tab=audit#log',
  ])('accepts internal workspace path %s', (path) => {
    expect(sanitizeNextPath(path)).toBe(path);
  });

  it.each([
    undefined,
    null,
    42,
    '',
    'security',
    'https://evil.example/security',
    '//evil.example/security',
    '/login',
    '/login?next=/queue',
    '/walk-in',
    '/security\\evil',
    '/queue\nSet-Cookie: x=1',
  ])('rejects unsafe or non-workspace target %j', (target) => {
    expect(sanitizeNextPath(target)).toBeNull();
  });
});

describe('resolvePostLoginPath', () => {
  it('falls back to the focus queue when no target was requested', () => {
    expect(resolvePostLoginPath('counsellor', null)).toBe('/queue');
    expect(resolvePostLoginPath('team_lead', undefined)).toBe('/queue');
    expect(resolvePostLoginPath('manager', '/login')).toBe('/queue');
    expect(resolvePostLoginPath('dpo', 'https://evil.example')).toBe('/queue');
    expect(resolvePostLoginPath('dpo', '/unknown-module')).toBe('/queue');
  });

  it('returns eligible deep links with their query and hash intact', () => {
    expect(resolvePostLoginPath('counsellor', '/inbox?thread=thr_9#latest')).toBe(
      '/inbox?thread=thr_9#latest'
    );
    expect(resolvePostLoginPath('team_lead', '/analytics?range=7d')).toBe('/analytics?range=7d');
    expect(resolvePostLoginPath('manager', '/security?tab=devices')).toBe('/security?tab=devices');
    expect(resolvePostLoginPath('dpo', '/security#audit-trail')).toBe('/security#audit-trail');
  });

  it('downgrades counsellors away from analytics and security', () => {
    expect(resolvePostLoginPath('counsellor', '/analytics')).toBe('/queue');
    expect(resolvePostLoginPath('counsellor', '/security')).toBe('/queue');
  });

  it('downgrades team leads from security to analytics', () => {
    expect(resolvePostLoginPath('team_lead', '/security')).toBe('/analytics');
    expect(resolvePostLoginPath('team_lead', '/security?tab=audit')).toBe('/analytics');
  });

  it('allows managers and DPOs into security', () => {
    expect(resolvePostLoginPath('manager', '/security')).toBe('/security');
    expect(resolvePostLoginPath('dpo', '/security')).toBe('/security');
  });
});

describe('canAccessRoute', () => {
  it('enforces role guards on analytics and security routes', () => {
    expect(canAccessRoute('counsellor', '/queue')).toBe(true);
    expect(canAccessRoute('counsellor', '/analytics')).toBe(false);
    expect(canAccessRoute('counsellor', '/security')).toBe(false);
    expect(canAccessRoute('team_lead', '/analytics')).toBe(true);
    expect(canAccessRoute('team_lead', '/security')).toBe(false);
    expect(canAccessRoute('manager', '/security')).toBe(true);
    expect(canAccessRoute('dpo', '/security')).toBe(true);
  });
});
