import 'server-only';
import { collectionInputSchema, deliverInputSchema } from '@railivo/shared';
import { readRupees } from './amounts';
import { checkbox, type FormState, text, ticks, zodFieldErrors } from './forms';

/** Reads the payment part of a delivery or payment form. Blank amount → no payment. */
export function readCollection(form: FormData, collectedBy: 'OFFICE' | 'AGENT' | null) {
  const amount = readRupees(text(form, 'amount'));
  const charge = readRupees(text(form, 'serviceCharge'));
  const tds = readRupees(text(form, 'tds'));
  const errors: Record<string, string> = {};
  if (amount.error) errors['collection.amountPaise'] = amount.error;
  if (charge.error) errors['collection.serviceChargePaise'] = charge.error;
  if (tds.error) errors['collection.tdsPaise'] = tds.error;
  if (Object.keys(errors).length) return { errors };
  if (amount.paise === null) return { collection: undefined };
  const by = collectedBy ?? (text(form, 'collectedBy') === 'AGENT' ? 'AGENT' : 'OFFICE');
  const parsed = collectionInputSchema.safeParse({
    amountPaise: amount.paise,
    mode: text(form, 'mode') || 'CASH',
    reference: text(form, 'reference'),
    collectedBy: by,
    agentId: by === 'AGENT' ? text(form, 'agentId') : null,
    serviceChargePaise: by === 'AGENT' ? (charge.paise ?? 0) : 0,
    tdsPaise: by === 'OFFICE' ? (tds.paise ?? 0) : 0,
    receivedOn: text(form, 'receivedOn'),
    note: text(form, 'paymentNote'),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const [k, v] of Object.entries(zodFieldErrors(parsed.error)))
      fieldErrors[`collection.${k}`] = v;
    return { errors: fieldErrors };
  }
  return { collection: parsed.data };
}

/** Reads a delivery form into the API's input, or the errors to show. */
export function readDeliverForm(
  form: FormData,
  collectedBy: 'OFFICE' | 'AGENT' | null,
): { input: unknown; state?: undefined } | { input?: undefined; state: FormState } {
  const payment = readCollection(form, collectedBy);
  if (payment.errors)
    return {
      state: { error: 'Please correct the highlighted fields.', fieldErrors: payment.errors },
    };
  const parsed = deliverInputSchema.safeParse({
    receiverName: text(form, 'receiverName'),
    receiverMobile: text(form, 'receiverMobile'),
    note: text(form, 'note'),
    collection: payment.collection,
    allowBalanceDue: checkbox(form, 'allowBalanceDue'),
    otp: text(form, 'otp'),
    withoutOtp: checkbox(form, 'withoutOtp'),
    confirmed: ticks(form),
  });
  if (!parsed.success) {
    return {
      state: {
        error: 'Please correct the highlighted fields.',
        fieldErrors: zodFieldErrors(parsed.error),
      },
    };
  }
  return { input: parsed.data };
}
