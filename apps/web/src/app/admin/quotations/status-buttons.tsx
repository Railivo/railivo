'use client';

import { useState, useTransition } from 'react';
import { buttonClass } from '@/components/ui';
import { quotationStatusAction } from './actions';

/** Mark a quotation sent, accepted or declined. */
export function QuotationStatusButtons({
  id,
  show,
}: {
  id: string;
  show: ('SENT' | 'ACCEPTED' | 'DECLINED')[];
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const labels = { SENT: 'Mark sent', ACCEPTED: 'Customer accepted', DECLINED: 'Declined' };
  const titles = {
    SENT: 'Note that the quotation has gone to the customer',
    ACCEPTED:
      'The customer agreed: bilties can now be made at these rates (until the valid-until date)',
    DECLINED: 'The customer said no; the quotation is kept for the record',
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {show.map((s) => (
        <button
          key={s}
          type="button"
          disabled={pending}
          title={titles[s]}
          onClick={() =>
            start(async () => {
              const res = await quotationStatusAction(id, s);
              setError(res.error);
            })
          }
          className={buttonClass(
            s === 'ACCEPTED' ? 'brand' : s === 'DECLINED' ? 'danger' : 'secondary',
          )}
        >
          {labels[s]}
        </button>
      ))}
      {error ? <span className="text-sm text-red-700">{error}</span> : null}
    </span>
  );
}
