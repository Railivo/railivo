'use client';

import { useEffect } from 'react';

/**
 * React clears a form after every server action. When the action failed, that throws away what
 * someone just typed. By the time React clears it, the form already shows the new result, so a
 * form showing an error (an alert or a field marked invalid) keeps its values; after a success it
 * is cleared as usual, so a payment or note can't be sent twice by accident.
 */
export function KeepFormValuesOnError() {
  useEffect(() => {
    const onReset = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.querySelector('[role="alert"], [aria-invalid="true"]')) event.preventDefault();
    };
    document.addEventListener('reset', onReset, true);
    return () => document.removeEventListener('reset', onReset, true);
  }, []);
  return null;
}
