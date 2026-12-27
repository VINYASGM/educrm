import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const voiceMockAdapter: ChannelAdapter = {
  channel: 'voice',
  async send() {
    return { providerMessageId: `mock_voice_${randomUUID()}`, status: 'sent', channel: 'voice' };
  },
};
