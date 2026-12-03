import type { SignupDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';
import { SignupActions } from './signup-actions';

export const metadata: Metadata = { title: 'Sign-ups' };

/** Companies asking to use Railivo (decision 0074). */
export default async function SignupsPage() {
  const rows = await adminFetch<SignupDto[]>('/platform/signups');
  const waiting = rows.filter((r) => r.status === 'PENDING');
  const decided = rows.filter((r) => r.status !== 'PENDING');
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Sign-ups"
        description="Companies asking to use Railivo from the website. Approving one makes the company on its chosen plan, on a free trial, with the person who asked as its first super admin."
      />
      {waiting.length === 0 ? (
        <EmptyState title="No requests waiting">
          New ones come from the sign-up page at /signup.
        </EmptyState>
      ) : (
        waiting.map((r) => (
          <Card key={r.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold text-slate-900">
                {r.companyName}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">
                  {r.companyCode}
                </span>
              </h2>
              <Badge tone="blue">{r.planCode}</Badge>
            </div>
            <p className="text-sm text-slate-700">
              {r.contactName} · {r.email} · {r.mobile}
              {r.city ? ` · ${r.city}` : ''} · asked {formatDateTime(r.createdAt)}
            </p>
            {r.message ? <p className="text-sm text-slate-600">“{r.message}”</p> : null}
            <SignupActions id={r.id} company={r.companyName} />
          </Card>
        ))
      )}
      {decided.length ? (
        <section>
          <h2 className="mb-2 font-semibold text-slate-900">Decided</h2>
          <Card className="divide-y divide-slate-100">
            {decided.map((r) => (
              <div key={r.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-sm">
                <span>
                  {r.companyName}{' '}
                  <span className="font-mono text-xs text-slate-500">{r.companyCode}</span>
                  {r.reason ? (
                    <span className="block text-xs text-slate-500">{r.reason}</span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {r.decidedByName ? `${r.decidedByName} · ` : ''}
                  {r.decidedAt ? formatDateTime(r.decidedAt) : ''}
                  <Badge tone={r.status === 'APPROVED' ? 'green' : 'red'}>
                    {r.status === 'APPROVED' ? 'Approved' : 'Rejected'}
                  </Badge>
                </span>
              </div>
            ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}
