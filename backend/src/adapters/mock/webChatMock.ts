import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const webChatMockAdapter: ChannelAdapter = {
  channel: 'web_chat',
  async send() {
    return { providerMessageId: `mock_web_chat_${randomUUID()}`, status: 'delivered', channel: 'web_chat' };
  },
};
