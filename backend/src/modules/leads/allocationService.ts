import { ProblemError } from '../../lib/errors.js';

export interface CounsellorCandidate {
  userId: string;
  activeLeads: number;
  capacityCap: number;
  weight: number;
  isActive: boolean;
  onLeave: boolean;
  buddyUserId: string | null;
}

export interface AllocationOptions {
  preferredUserId?: string;
}

function isEligible(candidate: CounsellorCandidate | undefined): boolean {
  return (
    candidate !== undefined &&
    candidate.isActive &&
    !candidate.onLeave &&
    candidate.weight > 0 &&
    candidate.activeLeads < candidate.capacityCap
  );
}

export function allocateOwner(
  candidates: readonly CounsellorCandidate[],
  options: AllocationOptions = {},
): string {
  const byId = new Map(candidates.map((candidate) => [candidate.userId, candidate]));

  if (options.preferredUserId !== undefined) {
    const preferred = byId.get(options.preferredUserId);
    if (preferred !== undefined && isEligible(preferred)) {
      return preferred.userId;
    }
    if (preferred?.buddyUserId !== null && preferred?.buddyUserId !== undefined) {
      const buddy = byId.get(preferred.buddyUserId);
      if (buddy !== undefined && isEligible(buddy)) {
        return buddy.userId;
      }
    }
  }

  const eligible = candidates.filter(isEligible);
  if (eligible.length === 0) {
    throw new ProblemError(
      503,
      'no-available-counsellor',
      'No active counsellor with remaining capacity is available for allocation.',
    );
  }

  const sorted = [...eligible].sort((a, b) => {
    const scoreA = a.weight / (a.activeLeads + 1);
    const scoreB = b.weight / (b.activeLeads + 1);
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }
    return a.userId.localeCompare(b.userId);
  });

  return (sorted[0] as CounsellorCandidate).userId;
}
