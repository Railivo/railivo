'use server';

import {
  type TwoStepEnabledDto,
  type TwoStepSetupDto,
  twoStepCodeSchema,
  twoStepDisableSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { apiFetch } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/cookies';
import { errorState, type FormState } from '@/lib/forms';
import { homePathFor, setSessionCookies } from '@/lib/session';

async function token() {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) redirect('/login');
  return accessToken;
}

export interface SetupState extends FormState {
  /** The secret for typing into the app, and the same as a QR code to scan. */
  secret?: string;
  qrSvg?: string;
}

/** A new secret for the authenticator app, as text and as a QR code. */
export async function beginTwoStepAction(): Promise<SetupState> {
  try {
    const setup = await apiFetch<TwoStepSetupDto>('/auth/two-step/setup', {
      method: 'POST',
      accessToken: await token(),
    });
    const qrSvg = await QRCode.toString(setup.uri, { type: 'svg', margin: 1 });
    return { secret: setup.secret, qrSvg };
  } catch (error) {
    return errorState(error);
  }
}

export interface EnabledState extends FormState {
  /** Shown once: one-time codes for when the phone is lost. */
  recoveryCodes?: string[];
  home?: string;
}

/** Confirms the app with a code; keeps the fresh session and shows the recovery codes once. */
export async function enableTwoStepAction(
  _prev: EnabledState,
  form: FormData,
): Promise<EnabledState> {
  const parsed = twoStepCodeSchema.safeParse({ code: String(form.get('code') ?? '') });
  if (!parsed.success) return { fieldErrors: { code: 'Enter the 6-digit code from your app' } };
  try {
    const result = await apiFetch<TwoStepEnabledDto>('/auth/two-step/enable', {
      method: 'POST',
      accessToken: await token(),
      body: JSON.stringify(parsed.data),
    });
    await setSessionCookies(result.session);
    return { recoveryCodes: result.recoveryCodes, home: homePathFor(result.session.user) };
  } catch (error) {
    return errorState(error);
  }
}

export async function disableTwoStepAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = twoStepDisableSchema.safeParse({
    password: String(form.get('password') ?? ''),
    code: String(form.get('code') ?? ''),
  });
  if (!parsed.success) return { error: 'Enter your password and a code from your app.' };
  try {
    await apiFetch('/auth/two-step/disable', {
      method: 'POST',
      accessToken: await token(),
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/account/two-step');
  return { success: 'Two-step sign-in is off.' };
}
