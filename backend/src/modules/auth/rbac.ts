import { ProblemError } from '../../lib/errors.js';
import type { UserRole } from '../../types/identity.js';

export interface RbacActor {
  tenantId: string;
  userId: string;
  role: UserRole;
  pod: string | null;
}

export interface LeadAccessTarget {
  tenantId: string;
  ownerId: string;
  ownerPod: string | null;
  lifecycleState: 'active' | 'quarantined' | 'purged';
}

export interface LeadAccessInput {
  actor: RbacActor;
  lead: LeadAccessTarget;
  activeBuddyOwnerIds?: readonly string[];
}

export function hasRole(role: UserRole, allowed: readonly UserRole[]): boolean {
  return allowed.includes(role);
}

export function assertRoleAllowed(role: UserRole, allowed: readonly UserRole[]): void {
  if (!hasRole(role, allowed)) {
    throw new ProblemError(
      403,
      'forbidden',
      'Your role is not permitted to perform this action.',
    );
  }
}

export function canAccessLead(input: LeadAccessInput): boolean {
  const { actor, lead, activeBuddyOwnerIds = [] } = input;
  if (actor.tenantId !== lead.tenantId) {
    return false;
  }
  if (lead.lifecycleState !== 'active') {
    return actor.role === 'dpo';
  }
  switch (actor.role) {
    case 'manager':
    case 'dpo':
      return true;
    case 'team_lead':
      return actor.pod !== null && actor.pod === lead.ownerPod;
    case 'counsellor':
      return lead.ownerId === actor.userId || activeBuddyOwnerIds.includes(lead.ownerId);
  }
}

export function assertLeadAccess(input: LeadAccessInput): void {
  if (!canAccessLead(input)) {
    throw new ProblemError(404, 'not-found', 'The requested resource could not be found.');
  }
}

export function assertExportBlocked(): never {
  throw new ProblemError(
    403,
    'export-denied',
    'Bulk lead export is disabled under the zero-exfiltration policy.',
  );
}
