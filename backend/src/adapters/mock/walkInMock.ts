import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const walkInMockAdapter: ChannelAdapter = {
  channel: 'walk_in',
  async send() {
    return { providerMessageId: `mock_walk_in_${randomUUID()}`, status: 'delivered', channel: 'walk_in' };
  },
};
