import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const smsMockAdapter: ChannelAdapter = {
  channel: 'sms',
  async send() {
    return { providerMessageId: `mock_sms_${randomUUID()}`, status: 'delivered', channel: 'sms' };
  },
};
