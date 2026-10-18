'use client';

import { SubmitButton } from '@/components/form';
import { deleteLeaseAction } from './actions';

export function DeleteLeaseButton({
  leaseholderId,
  leaseId,
  trainNumber,
}: {
  leaseholderId: string;
  leaseId: string;
  trainNumber: string;
}) {
  return (
    <form
      action={deleteLeaseAction.bind(null, leaseholderId, leaseId)}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Delete the lease for train ${trainNumber}? This is recorded in the audit log.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <SubmitButton variant="danger" pendingText="Deleting…">
        Delete lease
      </SubmitButton>
    </form>
  );
}
