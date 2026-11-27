import { type AgentCommissionsDto, COMMISSION_EARNER_LABELS, formatInr } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';

export const metadata: Metadata = { title: 'My earnings' };

function monthName(m: string) {
  return new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function shift(m: string, by: number) {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** The agent's own commissions, by the company's rules, earned on delivery (decision 0064). */
export default async function AgentEarningsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { month } = await searchParams;
  const q = typeof month === 'string' ? `?month=${encodeURIComponent(month)}` : '';
  const c = await adminFetch<AgentCommissionsDto>(`/agent/commissions${q}`);
  const thisMonth = new Date()
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    .slice(0, 7);
  const link = 'rounded-full bg-white px-3 py-1.5 text-sm font-medium text-brand-700 shadow-soft';
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">My earnings</h1>
      <p className="text-sm text-slate-600">
        Your commission on each bilty, earned when it is delivered.
      </p>

      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <Link href={`/agent/earnings?month=${shift(c.month, -1)}`} className={link}>
            ← {monthName(shift(c.month, -1)).split(' ')[0]}
          </Link>
          <p className="font-semibold text-slate-900">{monthName(c.month)}</p>
          {c.month < thisMonth ? (
            <Link href={`/agent/earnings?month=${shift(c.month, 1)}`} className={link}>
              {monthName(shift(c.month, 1)).split(' ')[0]} →
            </Link>
          ) : (
            <span className="w-16" />
          )}
        </div>
        <p className="mt-4 text-sm text-slate-500">Earned this month</p>
        <p className="text-2xl font-bold text-slate-900">{formatInr(c.totalPaise)}</p>
        <p className="text-sm text-slate-500">
          on {c.rows.length} {c.rows.length === 1 ? 'bilty' : 'bilties'}
        </p>
      </Card>

      <section>
        <h2 className="mb-2 font-semibold text-slate-900">Bilties</h2>
        {c.rows.length === 0 ? (
          <p className="text-sm text-slate-500">No commission this month.</p>
        ) : (
          <Card className="divide-y divide-slate-100">
            {c.rows.map((r) => (
              <div
                key={`${r.biltyNumber}-${r.earner}`}
                className="flex justify-between gap-2 px-4 py-2 text-sm"
              >
                <span>
                  <span className="font-mono text-xs font-semibold">{r.biltyNumber}</span>
                  <span className="block text-xs text-slate-500">
                    Delivered {formatDateTime(r.earnedAt)} · {COMMISSION_EARNER_LABELS[r.earner]}
                    {' · '}
                    {r.rateText}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold tabular-nums">
                    {formatInr(r.amountPaise)}
                  </span>
                  <span className={`text-xs ${r.paid ? 'text-rail' : 'text-slate-500'}`}>
                    {r.paid ? 'Paid' : 'Not paid yet'}
                  </span>
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>

      {c.months.length > 1 ? (
        <section>
          <h2 className="mb-2 font-semibold text-slate-900">Last 12 months</h2>
          <Card className="divide-y divide-slate-100">
            {c.months.map((m) => (
              <Link
                key={m.month}
                href={`/agent/earnings?month=${m.month}`}
                className="flex justify-between px-4 py-2 text-sm hover:bg-slate-50"
              >
                <span>
                  {monthName(m.month)}
                  <span className="text-xs text-slate-500"> · {m.bilties} bilties</span>
                </span>
                <span className="tabular-nums">{formatInr(m.totalPaise)}</span>
              </Link>
            ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}
