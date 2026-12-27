import type { AdapterRegistry, ChannelAdapter, MessagingChannel } from './types.js';
import { emailMockAdapter } from './mock/emailMock.js';
import { smsMockAdapter } from './mock/smsMock.js';
import { videoMockAdapter } from './mock/videoMock.js';
import { voiceMockAdapter } from './mock/voiceMock.js';
import { walkInMockAdapter } from './mock/walkInMock.js';
import { webChatMockAdapter } from './mock/webChatMock.js';
import { whatsappMockAdapter } from './mock/whatsappMock.js';

export function createAdapterRegistry(mode: 'mock' | 'live' = 'mock'): AdapterRegistry {
  if (mode === 'live') {
    throw new Error('Live channel adapters are not configured in Option 1 sandbox builds.');
  }

  const adapters: Record<MessagingChannel, ChannelAdapter> = {
    voice: voiceMockAdapter,
    whatsapp: whatsappMockAdapter,
    sms: smsMockAdapter,
    email: emailMockAdapter,
    web_chat: webChatMockAdapter,
    video: videoMockAdapter,
    walk_in: walkInMockAdapter,
  };

  return {
    get(channel: MessagingChannel): ChannelAdapter {
      return adapters[channel];
    },
  };
}
