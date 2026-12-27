import { describe, expect, it } from 'vitest';
import { evaluateIpGate, isIpInCidr } from '../src/modules/auth/ipGate.js';
import {
  assertExportBlocked,
  assertLeadAccess,
  assertRoleAllowed,
  canAccessLead,
  hasRole,
} from '../src/modules/auth/rbac.js';
import { ProblemError } from '../src/lib/errors.js';

describe('ipGate', () => {
  it('matches IPv4 CIDRs, IPv4-mapped IPv6, exact IPs, and IPv6 prefixes', () => {
    expect(isIpInCidr('103.21.124.42', '103.21.124.0/24')).toBe(true);
    expect(isIpInCidr('103.21.125.42', '103.21.124.0/24')).toBe(false);
    expect(isIpInCidr('::ffff:103.21.124.42', '103.21.124.0/24')).toBe(true);
    expect(isIpInCidr('192.168.1.10', '192.168.1.10')).toBe(true);
    expect(isIpInCidr('192.168.1.11', '192.168.1.10')).toBe(false);
    expect(isIpInCidr('203.0.113.5', '0.0.0.0/0')).toBe(true);
    expect(isIpInCidr('2001:db8:abcd::1', '2001:db8::/32')).toBe(true);
    expect(isIpInCidr('2001:db9::1', '2001:db8::/32')).toBe(false);
    expect(isIpInCidr('not-an-ip', '0.0.0.0/0')).toBe(false);
    expect(isIpInCidr('10.0.0.1', 'invalid-cidr')).toBe(false);
  });

  it('returns verified for allowlisted IP, failover with active pass, and blocked otherwise', () => {
    expect(
      evaluateIpGate({
        ip: '103.21.124.42',
        allowlist: ['103.21.124.0/24'],
        hasActiveFailover: false,
      }),
    ).toMatchObject({ allowed: true, postureState: 'verified' });

    expect(
      evaluateIpGate({
        ip: '49.207.11.9',
        allowlist: ['103.21.124.0/24'],
        hasActiveFailover: true,
      }),
    ).toMatchObject({ allowed: true, postureState: 'failover' });

    expect(
      evaluateIpGate({
        ip: '49.207.11.9',
        allowlist: ['103.21.124.0/24'],
        hasActiveFailover: false,
      }),
    ).toMatchObject({ allowed: false, postureState: 'blocked' });
  });
});

describe('rbac (BOLA + BFLA)', () => {
  const TENANT_A = '11111111-1111-4111-8111-111111111111';
  const TENANT_B = '22222222-2222-4222-8222-222222222222';
  const RIYA = 'usr-riya';
  const KAVYA = 'usr-kavya';
  const SAMARTH = 'usr-samarth';

  it('enforces role allowlists with 403 problem error', () => {
    expect(hasRole('manager', ['manager', 'dpo'])).toBe(true);
    expect(hasRole('counsellor', ['manager', 'dpo'])).toBe(false);
    expect(() => assertRoleAllowed('counsellor', ['manager', 'dpo'])).toThrowError(ProblemError);
    try {
      assertRoleAllowed('counsellor', ['manager', 'dpo']);
    } catch (error) {
      expect((error as ProblemError).status).toBe(403);
    }
  });

  it('enforces BOLA lead ownership, buddy coverage, pod scoping, and returns 404 on mismatch', () => {
    const leadOwnedByRiya = {
      tenantId: TENANT_A,
      ownerId: RIYA,
      ownerPod: 'Pod A',
      lifecycleState: 'active' as const,
    };
    const leadOwnedByKavya = {
      tenantId: TENANT_A,
      ownerId: KAVYA,
      ownerPod: 'Pod B',
      lifecycleState: 'active' as const,
    };
    const quarantinedLead = {
      ...leadOwnedByRiya,
      lifecycleState: 'quarantined' as const,
    };

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: RIYA, role: 'counsellor', pod: 'Pod A' },
        lead: leadOwnedByRiya,
      }),
    ).toBe(true);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: RIYA, role: 'counsellor', pod: 'Pod A' },
        lead: leadOwnedByKavya,
      }),
    ).toBe(false);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: RIYA, role: 'counsellor', pod: 'Pod A' },
        lead: { tenantId: TENANT_A, ownerId: SAMARTH, ownerPod: 'Pod A', lifecycleState: 'active' },
        activeBuddyOwnerIds: [SAMARTH],
      }),
    ).toBe(true);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: RIYA, role: 'counsellor', pod: 'Pod A' },
        lead: quarantinedLead,
      }),
    ).toBe(false);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: 'dpo-1', role: 'dpo', pod: null },
        lead: quarantinedLead,
      }),
    ).toBe(true);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: 'tl-1', role: 'team_lead', pod: 'Pod A' },
        lead: leadOwnedByRiya,
      }),
    ).toBe(true);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_A, userId: 'tl-1', role: 'team_lead', pod: 'Pod A' },
        lead: leadOwnedByKavya,
      }),
    ).toBe(false);

    expect(
      canAccessLead({
        actor: { tenantId: TENANT_B, userId: 'mgr-b', role: 'manager', pod: null },
        lead: leadOwnedByRiya,
      }),
    ).toBe(false);

    try {
      assertLeadAccess({
        actor: { tenantId: TENANT_A, userId: RIYA, role: 'counsellor', pod: 'Pod A' },
        lead: leadOwnedByKavya,
      });
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ProblemError);
      expect((error as ProblemError).status).toBe(404);
    }
  });

  it('hard-blocks bulk export with 403', () => {
    try {
      assertExportBlocked();
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ProblemError);
      expect((error as ProblemError).status).toBe(403);
      expect((error as ProblemError).code).toBe('export-denied');
    }
  });
});
