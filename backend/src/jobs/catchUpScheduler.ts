import type { PoolClient } from 'pg';
import type { createWaCoalescer } from '../modules/messaging/waCoalescer.js';
import { runDpdpPurge } from './dpdpPurge.js';
import { runFailoverExpiry } from './failoverExpiry.js';
import { runSlaSweep } from './slaSweep.js';
import { runStuckLeadSweep } from './stuckLeadSweep.js';
import { runWaCoalescerFlush } from './waCoalescerFlush.js';

export interface CatchUpInput {
  tenantId: string;
  coalescer: ReturnType<typeof createWaCoalescer>;
  now?: Date;
}

export async function runCatchUpJobs(client: PoolClient, input: CatchUpInput) {
  const now = input.now ?? new Date();
  const slaSweep = await runSlaSweep(client, input.tenantId, now);
  const stuckLeadSweep = await runStuckLeadSweep(client, input.tenantId, now);
  const failoverExpiry = await runFailoverExpiry(client, input.tenantId, now);
  const dpdpPurge = await runDpdpPurge(client, input.tenantId, now);
  const waCoalescerFlush = runWaCoalescerFlush(input.coalescer, now.getTime());

  return {
    slaSweep,
    stuckLeadSweep,
    failoverExpiry,
    dpdpPurge,
    waCoalescerFlush,
  };
}
