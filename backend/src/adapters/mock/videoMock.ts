import { randomUUID } from 'node:crypto';
import type { ChannelAdapter } from '../types.js';

export const videoMockAdapter: ChannelAdapter = {
  channel: 'video',
  async send() {
    return { providerMessageId: `mock_video_${randomUUID()}`, status: 'sent', channel: 'video' };
  },
};
