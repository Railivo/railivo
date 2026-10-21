'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { buttonClass, Card } from '@/components/ui';

const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** Period and company for the two Tally files; each downloads straight away. */
export function TallyForm({ defaultCompany }: { defaultCompany: string }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [company, setCompany] = useState(defaultCompany);
  const href = (kind: 'masters' | 'vouchers') =>
    `/admin/accounts/tally/${kind}?${new URLSearchParams({ from, to, company })}`;

  return (
    <Card className="space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={field}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Company name in Tally (optional)
        <input
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          maxLength={100}
          className={field}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <a href={href('masters')} className={buttonClass('primary')}>
          <Download className="size-4" aria-hidden /> 1. Ledgers (masters)
        </a>
        <a href={href('vouchers')} className={buttonClass('secondary')}>
          <Download className="size-4" aria-hidden /> 2. Vouchers for the period
        </a>
      </div>
    </Card>
  );
}
