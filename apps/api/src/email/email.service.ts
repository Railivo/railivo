import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import {
  type EmailDriver,
  type EmailMessage,
  type EmailResult,
  LogEmail,
  NoEmail,
  ZeptoMailDriver,
} from './email';

/**
 * Sends email (decision 0079). Sending never throws: a caller gets `ok: false` and carries on,
 * e.g. showing the details on screen to be sent by hand.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger('Email');
  private driver: EmailDriver;

  constructor(@Inject(ENV) env: Env) {
    if (env.EMAIL_DRIVER === 'zeptomail' && env.ZEPTOMAIL_TOKEN && env.EMAIL_FROM) {
      this.driver = new ZeptoMailDriver(
        env.ZEPTOMAIL_TOKEN,
        { address: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
        env.ZEPTOMAIL_URL,
      );
    } else if (env.EMAIL_DRIVER === 'log') {
      this.driver = new LogEmail();
    } else {
      this.driver = new NoEmail();
    }
  }

  /** For tests: a stand-in in place of the provider. */
  useDriver(driver: EmailDriver) {
    this.driver = driver;
  }

  get connected() {
    return this.driver.connected;
  }

  async send(message: EmailMessage): Promise<EmailResult> {
    if (!this.driver.connected) return { ok: false, error: 'Email is not set up yet' };
    try {
      const result = await this.driver.send(message);
      if (!result.ok) this.logger.warn(`Email not sent: ${result.error}`);
      return result;
    } catch (error) {
      this.logger.warn(`Email not sent: ${(error as Error).message}`);
      return { ok: false, error: 'Email could not be sent' };
    }
  }
}
