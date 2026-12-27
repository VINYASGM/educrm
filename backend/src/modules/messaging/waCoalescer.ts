export const DEFAULT_COALESCE_WINDOW_MS = 20_000;

export interface CoalescedBatch {
  leadToken: string;
  combinedBody: string;
  count: number;
}

interface PendingEntry {
  firstAtMs: number;
  parts: string[];
}

export function createWaCoalescer() {
  const pending = new Map<string, PendingEntry>();

  return {
    enqueue(leadToken: string, body: string, nowMs: number = Date.now()): void {
      const existing = pending.get(leadToken);
      if (existing === undefined) {
        pending.set(leadToken, { firstAtMs: nowMs, parts: [body] });
        return;
      }
      existing.parts.push(body);
    },
    flushDue(nowMs: number = Date.now(), windowMs: number = DEFAULT_COALESCE_WINDOW_MS): CoalescedBatch[] {
      const flushed: CoalescedBatch[] = [];
      for (const [leadToken, entry] of pending.entries()) {
        if (nowMs - entry.firstAtMs >= windowMs) {
          flushed.push({
            leadToken,
            combinedBody: entry.parts.join('\n'),
            count: entry.parts.length,
          });
          pending.delete(leadToken);
        }
      }
      return flushed;
    },
  };
}
