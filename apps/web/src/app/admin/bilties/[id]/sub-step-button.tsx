'use client';

import { useState, useTransition } from 'react';
import { WithHint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import { markSubStepAction } from './sub-step-actions';

export function SubStepButton({
  biltyId,
  stepId,
  name,
}: {
  biltyId: string;
  stepId: string;
  name: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <span className="text-right">
      <WithHint
        hint={`Records “${name}” as done in the bilty’s history, with your name and the time. The status stays the same.`}
      >
        <button
          type="button"
          disabled={pending}
          className={buttonClass('secondary')}
          onClick={() =>
            start(async () => {
              const result = await markSubStepAction(biltyId, stepId);
              setError(result.error);
            })
          }
        >
          {pending ? 'Saving…' : 'Mark done'}
        </button>
      </WithHint>
      {error ? <span className="block text-xs text-red-700">{error}</span> : null}
    </span>
  );
}
