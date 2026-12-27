import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const whatsappMockAdapter: ChannelAdapter = {
  channel: 'whatsapp',
  async send() {
    return { providerMessageId: `mock_whatsapp_${randomUUID()}`, status: 'delivered', channel: 'whatsapp' };
  },
};
