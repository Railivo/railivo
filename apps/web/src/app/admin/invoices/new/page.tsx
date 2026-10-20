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
  // Credit (TBB) customers first: they get a bill every cycle; anyone else on request.
  const customers = [...parties].sort(
    (a, b) =>
      Number(b.isCreditCustomer) - Number(a.isCreditCustomer) || a.name.localeCompare(b.name),
  );
  const party = customers.find((p) => p.id === q.partyId);
  const allowed = branches.filter(
    (b) => b.isActive && (!user.branchIds.length || user.branchIds.includes(b.id)),
  );
  const { last, current } = months();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  // A credit customer is billed for last month; anyone else usually for this month's bilties.
  const fallback = party && !party.isCreditCustomer ? current : last;
  const from = q.from && DATE.test(q.from) ? q.from : fallback.from;
  const to = q.to && DATE.test(q.to) ? q.to : fallback.to;
  const branchId = allowed.find((b) => b.id === q.branchId)?.id ?? allowed[0]?.id;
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

  if (!customers.length) {
    return (
      <>
        <PageHeader title="New bill" back={back} />
        <EmptyState title="No saved customers yet">
          Bills are made for saved customers. Add the customer under Masters → Customers, and pick
          them from the saved list when booking their bilties.
        </EmptyState>
      </>
    );
  }

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="New bill"
        description="One GST bill for a customer's bilties: a credit customer's month, or one or more Paid or To Pay bilties when a customer asks for an invoice."
        back={back}
      />
      <Card className="p-5">
        <form
          className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end"
          action="/admin/invoices/new"
        >
          <label className="block text-sm font-medium text-slate-700">
            Customer
            <select name="partyId" defaultValue={party?.id ?? ''} required className={field}>
              <option value="" disabled>
                Choose…
              </option>
              {customers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.isCreditCustomer ? ' · credit (TBB)' : ''}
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
          Period: {period(last, 'Last month')} {period(current, 'This month')}{' '}
          {period({ from: today, to: today }, 'Today')}
        </div>
      </Card>

      {!party ? (
        <p className="text-sm text-slate-500">
          Choose a customer to see their bilties that are not on a bill yet. A bilty is billed to
          the party who pays: the consignor on Paid, the consignee on To Pay, and on TBB the party
          chosen on the bilty.
        </p>
      ) : bilties && bilties.length === 0 ? (
        <EmptyState title={`No unbilled bilties for ${party.name} in this period`}>
          Bilties already on a bill or cancelled are not listed, nor bilties where {party.name} is
          not the party who pays. Check that the customer was picked from the saved list when the
          bilty was booked.
        </EmptyState>
      ) : bilties && branchId ? (
        <InvoiceForm
          key={`${party.id}-${from}-${to}`}
          branchId={branchId}
          partyId={party.id}
          from={from}
          to={to}
          bilties={bilties}
          credit={party.isCreditCustomer}
        />
      ) : null}
    </div>
  );
}
