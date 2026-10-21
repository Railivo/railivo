'use client';

import { ActionForm, ConfirmSubmit } from '@/components/action-forms';
import { deleteReportAction } from '../../saved-actions';

export function DeleteSavedReport({ id }: { id: string }) {
  return (
    <ActionForm action={() => deleteReportAction(id)}>
      {() => (
        <ConfirmSubmit
          variant="danger"
          confirm="Remove this saved report?"
          hint="Removes only these saved settings. The report it is built on, and your data, stay as they are."
        >
          Remove saved report
        </ConfirmSubmit>
      )}
    </ActionForm>
  );
}
