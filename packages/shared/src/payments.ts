import { z } from 'zod';

/**
 * Paying online through Razorpay (decision 0078). First use: a company adds money to its wallet
 * with the platform. The money is credited only once Razorpay's signature on the payment checks
 * out, either when the payment window closes or when Razorpay tells the server (webhook).
 */

/** The least and most a company can add online at once. */
export const ONLINE_TOPUP_MIN_PAISE = 100_00;
export const ONLINE_TOPUP_MAX_PAISE = 10_00_000_00;

export const onlineTopUpSchema = z.object({
  amountPaise: z
    .number()
    .int()
    .min(ONLINE_TOPUP_MIN_PAISE, 'At least ₹100')
    .max(ONLINE_TOPUP_MAX_PAISE, 'At most ₹10,00,000 at once'),
});
export type OnlineTopUpInput = z.infer<typeof onlineTopUpSchema>;

/** What Razorpay's payment window returns, checked by the server before crediting. */
export const onlinePaymentConfirmSchema = z.object({
  orderId: z.string().trim().min(5).max(64),
  paymentId: z.string().trim().min(5).max(64),
  signature: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/, 'Bad signature'),
});
export type OnlinePaymentConfirmInput = z.infer<typeof onlinePaymentConfirmSchema>;

/** What the browser needs to open Razorpay's payment window for an order. */
export interface OnlineOrderDto {
  orderId: string;
  /** Razorpay's public key id; the secret never leaves the server. */
  keyId: string;
  amountPaise: number;
  currency: 'INR';
  name: string;
  description: string;
  prefill: { name: string | null; email: string | null; contact: string | null };
}

export interface OnlinePaymentsStatusDto {
  /** Online payment is set up on this server. */
  enabled: boolean;
}

export const ONLINE_PAYMENT_STATUSES = ['CREATED', 'PAID', 'FAILED'] as const;
export type OnlinePaymentStatus = (typeof ONLINE_PAYMENT_STATUSES)[number];
