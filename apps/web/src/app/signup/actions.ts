'use server';

import { signupSchema } from '@railivo/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { text, zodFieldErrors } from '@/lib/forms';

export interface SignupState {
  error?: string;
  fieldErrors?: Record<string, string>;
  done?: boolean;
  values?: Record<string, string>;
}

/** Sends a company's request to use Railivo to the platform (decision 0074). */
export async function signupAction(_prev: SignupState, form: FormData): Promise<SignupState> {
  const values = Object.fromEntries(
    [
      'companyName',
      'companyCode',
      'contactName',
      'email',
      'mobile',
      'city',
      'planCode',
      'message',
    ].map((k) => [k, text(form, k)]),
  );
  const parsed = signupSchema.safeParse(values);
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
      values,
    };
  }
  try {
    await apiFetch('/public/signups', { method: 'POST', body: JSON.stringify(parsed.data) });
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) {
      return { error: error.message, values };
    }
    if (error instanceof ApiError && error.status === 429) {
      return { error: 'Too many tries. Please wait a minute and try again.', values };
    }
    console.error('Sign-up failed', error);
    return { error: 'Something went wrong on our side. Please try again.', values };
  }
  return { done: true };
}
