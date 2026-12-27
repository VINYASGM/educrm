import type { ChannelType } from '../types/domain.js';

export type MessagingChannel = Exclude<ChannelType, 'internal_note' | 'system'>;

export interface ChannelSendRequest {
  tenantId: string;
  leadToken: string;
  body: string;
  templateName?: string;
  meta?: Record<string, string>;
}

export interface ChannelSendResult {
  providerMessageId: string;
  status: 'sent' | 'delivered';
  channel: MessagingChannel;
}

export interface ChannelAdapter {
  readonly channel: MessagingChannel;
  send(request: ChannelSendRequest): Promise<ChannelSendResult>;
}

export interface AdapterRegistry {
  get(channel: MessagingChannel): ChannelAdapter;
}
