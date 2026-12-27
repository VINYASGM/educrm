import type { UserRole } from '../../types/identity.js';

export interface StreamSubscriber {
  tenantId: string;
  userId: string;
  role: UserRole;
}

export interface StreamEvent {
  tenantId: string;
  type: string;
  data: unknown;
  roles?: readonly UserRole[];
  userIds?: readonly string[];
}

export type StreamListener = (event: StreamEvent) => void;

export interface TenantEventBus {
  subscribe(subscriber: StreamSubscriber, listener: StreamListener): () => void;
  publish(event: StreamEvent): void;
}

export function createTenantEventBus(): TenantEventBus {
  const entries = new Set<{ subscriber: StreamSubscriber; listener: StreamListener }>();

  return {
    subscribe(subscriber, listener) {
      const entry = { subscriber, listener };
      entries.add(entry);
      return () => {
        entries.delete(entry);
      };
    },
    publish(event) {
      for (const { subscriber, listener } of entries) {
        if (subscriber.tenantId !== event.tenantId) continue;
        if (event.roles !== undefined && !event.roles.includes(subscriber.role)) continue;
        if (event.userIds !== undefined && !event.userIds.includes(subscriber.userId)) continue;
        listener(event);
      }
    },
  };
}
