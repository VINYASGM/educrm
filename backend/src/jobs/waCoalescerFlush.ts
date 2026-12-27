import type { createWaCoalescer } from '../modules/messaging/waCoalescer.js';

export function runWaCoalescerFlush(
  coalescer: ReturnType<typeof createWaCoalescer>,
  nowMs: number = Date.now(),
): { flushedBatches: number } {
  const batches = coalescer.flushDue(nowMs);
  return { flushedBatches: batches.length };
}
