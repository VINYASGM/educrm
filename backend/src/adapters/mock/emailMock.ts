import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const emailMockAdapter: ChannelAdapter = {
  channel: 'email',
  async send() {
    return { providerMessageId: `mock_email_${randomUUID()}`, status: 'sent', channel: 'email' };
  },
};
