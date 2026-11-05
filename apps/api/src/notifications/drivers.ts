import { Logger } from '@nestjs/common';
import type { NotificationChannel } from '@railivo/shared';

export interface SendResult {
  ok: boolean;
  /** The provider's id for the message. */
  providerRef?: string;
  /** Why it failed, in words for the message log. */
  error?: string;
}

/**
 * How messages leave Railivo. One driver per provider (decision 0024); the service tries the
 * channels in order and records what happened.
 */
export interface NotificationDriver {
  name: string;
  /** False until a provider is set up: messages are then recorded as not sent. */
  connected: boolean;
  send(channel: NotificationChannel, mobile: string, body: string): Promise<SendResult>;
}

/** No provider yet: nothing is sent. */
export class NoDriver implements NotificationDriver {
  name = 'Not connected';
  connected = false;
  async send(): Promise<SendResult> {
    return { ok: false, error: 'Not connected to a WhatsApp or SMS provider yet' };
  }
}

/** Development: prints each message instead of sending it. */
export class LogDriver implements NotificationDriver {
  name = 'Printed to the server log (development)';
  connected = true;
  private readonly logger = new Logger('Notifications');
  async send(channel: NotificationChannel, mobile: string, body: string): Promise<SendResult> {
    // The number is shortened so logs don't collect customers' mobiles.
    this.logger.log(`${channel} to ******${mobile.slice(-4)}: ${body}`);
    return { ok: true, providerRef: `log-${Date.now()}` };
  }
}
