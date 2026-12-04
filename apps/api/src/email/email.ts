import { Logger } from '@nestjs/common';

/** One email: to one person, with a plain-text body and an optional HTML body. */
export interface EmailMessage {
  to: { address: string; name?: string | null };
  subject: string;
  text: string;
  html?: string;
}

export interface EmailResult {
  ok: boolean;
  /** Why it failed, in words; never contains the message. */
  error?: string;
}

/** How email leaves Railivo (decision 0079). One driver per provider. */
export interface EmailDriver {
  name: string;
  connected: boolean;
  send(message: EmailMessage): Promise<EmailResult>;
}

/** No provider yet: nothing is sent, and the caller shows the details instead. */
export class NoEmail implements EmailDriver {
  name = 'Not connected';
  connected = false;
  async send(): Promise<EmailResult> {
    return { ok: false, error: 'Email is not set up yet' };
  }
}

/**
 * Development: prints who an email is for and its subject. The body is not printed, because
 * emails may carry a temporary password.
 */
export class LogEmail implements EmailDriver {
  name = 'Printed to the server log (development)';
  connected = true;
  private readonly logger = new Logger('Email');
  async send(message: EmailMessage): Promise<EmailResult> {
    const [user, domain] = message.to.address.split('@');
    this.logger.log(`To ${user?.slice(0, 2)}***@${domain}: ${message.subject}`);
    return { ok: true };
  }
}

/**
 * Zoho ZeptoMail, transactional email (decision 0079). The Send Mail token goes only in the
 * server's environment. India accounts use api.zeptomail.in.
 */
export class ZeptoMailDriver implements EmailDriver {
  name = 'ZeptoMail';
  connected = true;

  constructor(
    private readonly token: string,
    private readonly from: { address: string; name: string },
    private readonly url = 'https://api.zeptomail.in/v1.1/email',
  ) {}

  async send(message: EmailMessage): Promise<EmailResult> {
    // ZeptoMail shows tokens as "Zoho-enczapikey <key>"; accept either form.
    const key = this.token.replace(/^Zoho-enczapikey\s+/i, '');
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Zoho-enczapikey ${key}`,
        },
        body: JSON.stringify({
          from: this.from,
          to: [
            {
              email_address: {
                address: message.to.address,
                ...(message.to.name ? { name: message.to.name } : {}),
              },
            },
          ],
          subject: message.subject,
          textbody: message.text,
          ...(message.html ? { htmlbody: message.html } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) return { ok: true };
      return { ok: false, error: `ZeptoMail answered ${res.status}` };
    } catch (error) {
      return { ok: false, error: `ZeptoMail could not be reached: ${(error as Error).name}` };
    }
  }
}
