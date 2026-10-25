'use client';

import { ActionForm, ConfirmSubmit } from '@/components/action-forms';
import { resetPrintLayoutsAction } from './actions';

export function ResetPrintLayouts() {
  return (
    <ActionForm action={resetPrintLayoutsAction}>
      {() => (
        <ConfirmSubmit
          variant="danger"
          confirm="Go back to the standard prints? Your design here is cleared."
          hint="Clears every change on this page, so bilties and manifests print as Railivo's standard layout. Company details, copies and terms stay as they are."
        >
          Back to standard print
        </ConfirmSubmit>
      )}
    </ActionForm>
  );
}
