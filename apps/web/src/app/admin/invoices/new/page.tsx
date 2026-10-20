import type { BillableBilty, BranchDto, PartyDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requirePermission } from '@/lib/session';
import { InvoiceForm } from './invoice-form';

export const metadata: Metadata = { title: 'New bill' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Last month and this month, for the period shortcuts. */
function months() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  return {
    last: { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) },
    current: { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) },
  };
}

const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ partyId?: string; branchId?: string; from?: string; to?: string }>;
}) {
  const { user } = await requirePermission(['deliveries', 'EDIT']);
  const q = await searchParams;
  const [parties, branches] = await Promise.all([
    adminFetch<PartyDto[]>('/parties'),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  const credit = parties.filter((p) => p.isCreditCustomer);
  const allowed = branches.filter(
    (b) => b.isActive && (!user.branchIds.length || user.branchIds.includes(b.id)),
  );
  const { last, current } = months();
  const from = q.from && DATE.test(q.from) ? q.from : last.from;
  const to = q.to && DATE.test(q.to) ? q.to : last.to;
  const branchId = allowed.find((b) => b.id === q.branchId)?.id ?? allowed[0]?.id;
  const party = credit.find((p) => p.id === q.partyId);
  const bilties =
    party && branchId
      ? await adminFetch<BillableBilty[]>(
          `/invoices/billable?partyId=${party.id}&branchId=${branchId}&from=${from}&to=${to}`,
        )
      : null;
  const back = { href: '/admin/invoices', label: 'Bills' };
  const period = (p: { from: string; to: string }, label: string) => (
    <Link
      href={`/admin/invoices/new?${new URLSearchParams({ ...(party ? { partyId: party.id } : {}), ...(branchId ? { branchId } : {}), from: p.from, to: p.to })}`}
      className={`rounded-full px-3 py-1 text-xs font-semibold ${
        from === p.from && to === p.to ? 'bg-ink text-white' : 'bg-white text-slate-600 shadow-soft'
      }`}
    >
      {label}
    </Link>
  );

  if (!credit.length) {
    return (
      <>
        <PageHeader title="New bill" back={back} />
        <EmptyState title="No credit (TBB) customers yet">
          Open a customer under Masters → Customers and tick “Credit (TBB) customer” with their
          billing cycle.
        </EmptyState>
      </>
    );
  }

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="New bill"
        description="One GST bill for a credit customer's TBB bilties in a period."
        back={back}
      />
      <Card className="p-5">
        <form
          className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end"
          action="/admin/invoices/new"
        >
          <label className="block text-sm font-medium text-slate-700">
            Credit customer
            <select name="partyId" defaultValue={party?.id ?? ''} required className={field}>
              <option value="" disabled>
                Choose…
              </option>
              {credit.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Branch
            <select name="branchId" defaultValue={branchId} className={field}>
              {allowed.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            From
            <input type="date" name="from" defaultValue={from} className={field} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            To
            <input type="date" name="to" defaultValue={to} className={field} />
          </label>
          <button
            type="submit"
            className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white"
          >
            Show bilties
          </button>
        </form>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          Period: {period(last, 'Last month')} {period(current, 'This month')}
        </div>
      </Card>

      {!party ? (
        <p className="text-sm text-slate-500">
          Choose a customer to see their unbilled TBB bilties.
        </p>
      ) : bilties && bilties.length === 0 ? (
        <EmptyState title={`No unbilled TBB bilties for ${party.name} in this period`}>
          Bilties already on a bill, fully paid or cancelled are not listed.
        </EmptyState>
      ) : bilties && branchId ? (
        <InvoiceForm
          key={`${party.id}-${from}-${to}`}
          branchId={branchId}
          partyId={party.id}
          from={from}
          to={to}
          bilties={bilties}
        />
      ) : null}
    </div>
  );
}
