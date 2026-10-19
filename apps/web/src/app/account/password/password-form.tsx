'use client';

import { MIN_PASSWORD_LENGTH } from '@railivo/shared';
import { useActionState } from 'react';
import { FormAlert, SubmitButton, TextField } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { changePasswordAction } from './actions';

export function PasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="space-y-5">
      <FormAlert state={state} />
      <TextField
        label="Current password"
        name="currentPassword"
        type="password"
        state={state}
        hint="The one you just logged in with."
        required
      />
      <TextField
        label="New password"
        name="newPassword"
        type="password"
        state={state}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. A short sentence is easy to remember.`}
        required
      />
      <TextField
        label="New password again"
        name="confirmPassword"
        type="password"
        state={state}
        required
      />
      <SubmitButton pendingText="Saving…">Set password</SubmitButton>
    </form>
  );
}
