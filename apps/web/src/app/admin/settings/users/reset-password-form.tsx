'use client';

import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { resetPasswordAction } from './actions';
import { TempPasswordField } from './temp-password';

export function ResetPasswordForm({ id }: { id: string }) {
  const [state, action] = useActionState<FormState, FormData>(
    resetPasswordAction.bind(null, id),
    {},
  );
  return (
    <Card className="max-w-2xl p-6">
      <h2 className="text-base font-semibold text-slate-900">Reset password</h2>
      <p className="mt-1 text-sm text-slate-500">
        For when someone forgets their password. They are logged out everywhere.
      </p>
      <form action={action} className="mt-4 space-y-4">
        <FormAlert state={state} />
        <TempPasswordField error={state.fieldErrors?.password} />
        <SubmitButton
          variant="secondary"
          pendingText="Resetting…"
          hint="Gives the person this temporary password and signs them out everywhere. They must choose their own password at the next login."
        >
          Reset password
        </SubmitButton>
      </form>
    </Card>
  );
}
