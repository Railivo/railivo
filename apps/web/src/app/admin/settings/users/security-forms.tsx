'use client';

import { ActionForm, ConfirmSubmit } from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import { resetTwoStepAction, saveSecurityAction } from './actions';

/** Company rule: admin staff must use two-step sign-in (decision 0027). */
export function TwoStepRequirementForm({
  required,
  canChange,
}: {
  required: boolean;
  canChange: boolean;
}) {
  return (
    <ActionForm
      action={saveSecurityAction}
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"
    >
      {() => (
        <>
          <label className="flex items-start gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              name="twoStepRequired"
              defaultChecked={required}
              disabled={!canChange}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              Admin staff must use two-step sign-in
              <span className="block text-xs text-slate-500">
                After their password, staff type a code from an authenticator app on their phone.
                Anyone who hasn’t set it up is asked to before they can do anything else. Agents can
                turn it on for themselves.
              </span>
            </span>
          </label>
          {canChange ? (
            <SubmitButton
              variant="secondary"
              pendingText="Saving…"
              hint="Applies to every admin staff member at their next sign-in, or within 15 minutes."
            >
              Save
            </SubmitButton>
          ) : (
            <p className="text-xs text-slate-500">Changing this needs full access to users.</p>
          )}
        </>
      )}
    </ActionForm>
  );
}

export function ResetTwoStepButton({ id }: { id: string }) {
  return (
    <ActionForm action={() => resetTwoStepAction(id)}>
      {() => (
        <ConfirmSubmit
          variant="danger"
          confirm="Reset their two-step sign-in?"
          hint="For someone who lost their phone and recovery codes. They are signed out everywhere and set two-step sign-in up again at their next sign-in. Check it is really them first."
        >
          Reset two-step sign-in
        </ConfirmSubmit>
      )}
    </ActionForm>
  );
}
