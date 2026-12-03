'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { inputClass } from '@/components/action-forms';
import { buttonClass } from '@/components/ui';

/** Picks an agent or customer and opens their wallet, made on the first money added. */
export function OpenWallet({
  agents,
  parties,
}: {
  agents: { id: string; name: string }[];
  parties: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pick, setPick] = useState('');
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block min-w-64 flex-1 text-sm font-medium text-slate-700">
        Open the wallet of
        <select value={pick} onChange={(e) => setPick(e.target.value)} className={inputClass}>
          <option value="">Choose an agent or customer…</option>
          <optgroup label="Agents">
            {agents.map((a) => (
              <option key={a.id} value={`AGENT/${a.id}`}>
                {a.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Customers">
            {parties.map((p) => (
              <option key={p.id} value={`PARTY/${p.id}`}>
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <button
        type="button"
        disabled={!pick}
        onClick={() => router.push(`/admin/wallets/${pick}`)}
        className={buttonClass('secondary')}
      >
        Open
      </button>
    </div>
  );
}
