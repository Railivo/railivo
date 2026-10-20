'use client';

import { useState } from 'react';
import { buttonClass } from '@/components/ui';

/** Letters and digits that are hard to confuse when read out (no 0/O, 1/l/I). */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generate(length = 12) {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Password input with a "Generate" button, for temporary passwords given to staff. */
export function TempPasswordField({ error }: { error?: string }) {
  const [value, setValue] = useState('');
  return (
    <div>
      <label htmlFor="password" className="block text-sm font-medium text-slate-700">
        Temporary password <span className="text-red-600">*</span>
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id="password"
          name="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="new-password"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby="password-help"
          className={`block w-full rounded-xl border px-3 py-2 font-mono text-sm ${error ? 'border-red-400' : 'border-slate-300'}`}
        />
        <button
          type="button"
          className={buttonClass('secondary')}
          onClick={() => setValue(generate())}
        >
          Generate
        </button>
      </div>
      <p id="password-help" className={`mt-1 text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>
        {error ??
          'Give this to the person privately, not in a group chat. They must replace it when they first log in.'}
      </p>
    </div>
  );
}
