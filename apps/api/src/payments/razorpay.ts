import { createHmac, timingSafeEqual } from 'node:crypto';

/** The parts of Razorpay that Railivo uses (decision 0078); replaced by a fake in tests. */
export interface PaymentGateway {
  readonly keyId: string;
  createOrder(input: {
    amountPaise: number;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<{ id: string }>;
  /** Whether the payment window's signature for this order and payment is Razorpay's. */
  checkPayment(orderId: string, paymentId: string, signature: string): boolean;
  /** Whether a webhook body really came from Razorpay. */
  checkWebhook(rawBody: Buffer, signature: string): boolean;
}

const sameHex = (a: string, b: string) => {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Razorpay's Orders API over HTTPS, with its documented HMAC-SHA256 signatures. */
export class RazorpayGateway implements PaymentGateway {
  constructor(
    readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string | undefined,
  ) {}

  async createOrder(input: {
    amountPaise: number;
    receipt: string;
    notes: Record<string, string>;
  }) {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`,
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: 'INR',
        receipt: input.receipt,
        notes: input.notes,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      // Razorpay's message says what was wrong; the key is never in it.
      const body = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
      throw new Error(`Razorpay refused the order: ${body.error?.description ?? res.status}`);
    }
    return (await res.json()) as { id: string };
  }

  checkPayment(orderId: string, paymentId: string, signature: string) {
    const expected = createHmac('sha256', this.keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    return sameHex(expected, signature);
  }

  checkWebhook(rawBody: Buffer, signature: string) {
    if (!this.webhookSecret) return false;
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    return sameHex(expected, signature);
  }
}
