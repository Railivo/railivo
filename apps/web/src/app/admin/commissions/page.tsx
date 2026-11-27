import { type CommissionsToPayDto, can, formatInr, PAYMENT_MODE_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { CancelPaymentForm, PayForm } from './payout-forms';

export const metadata: Metadata = { title: 'Commissions to pay' };

/** What agents and staff are owed in commission, and paying it (decision 0065). */
export default async function CommissionsToPayPage() {
  const [{ user }, data] = await Promise.all([
    requireAdminUser(),
    adminFetch<CommissionsToPayDto>('/commission-payouts'),
  ]);
  const canPay = can(user.permissions, 'accounts', 'EDIT');
  const canCancel = can(user.permissions, 'accounts', 'FULL');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const total = data.payees.reduce((s, p) => s + p.unpaidPaise, 0);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Commissions to pay"
        description={`Commission agents and staff earned on delivered bilties and haven't been paid yet: ${formatInr(total)} in all.`}
        actions={
          <LinkButton
            href="/admin/settings/commissions"
            variant="secondary"
            hint="Opens the rules that decide who earns what on each bilty."
          >
            Commission rules
          </LinkButton>
        }
      />
      {data.payees.length === 0 ? (
        <EmptyState title="Nothing to pay">
          Commissions appear here when bilties are delivered.
        </EmptyState>
      ) : (
        data.payees.map((p) => (
          <Card key={`${p.payee}-${p.payeeId}`} className="p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold text-slate-900">
                {p.name}{' '}
                <span className="text-sm font-normal text-slate-500">
                  {p.payee === 'STAFF' ? 'Staff' : 'Agent'} · {p.commissions.length}{' '}
                  {p.commissions.length === 1 ? 'bilty' : 'bilties'}
                </span>
              </h2>
              <p className="text-lg font-bold tabular-nums">{formatInr(p.unpaidPaise)}</p>
            </div>
            {canPay ? (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-brand-700">
                  Pay {p.name}
                </summary>
                <div className="mt-3">
                  <PayForm p={p} today={today} />
                </div>
              </details>
            ) : null}
          </Card>
        ))
      )}

      {data.payments.length ? (
        <section>
          <h2 className="mb-2 font-semibold text-slate-900">Payments</h2>
          <Card>
            <Table>
              <thead>
                <tr>
                  <Th>Paid on</Th>
                  <Th>To</Th>
                  <Th>How</Th>
                  <Th className="text-right">Amount</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.payments.map((pm) => (
                  <tr key={pm.id} className={pm.cancelledAt ? 'opacity-60' : ''}>
                    <Td>{formatDay(pm.paidOn)}</Td>
                    <Td>
                      {pm.name}
                      <span className="block text-xs text-slate-500">
                        {pm.commissions} {pm.commissions === 1 ? 'bilty' : 'bilties'}
                        {pm.createdByName ? ` · by ${pm.createdByName}` : ''}
                      </span>
                    </Td>
                    <Td>
                      {PAYMENT_MODE_LABELS[pm.mode]}
                      {pm.reference ? ` · ${pm.reference}` : ''}
                    </Td>
                    <Td className="text-right tabular-nums">{formatInr(pm.amountPaise)}</Td>
                    <Td>
                      {pm.cancelledAt ? (
                        <Badge tone="red">Cancelled: {pm.cancelReason}</Badge>
                      ) : canCancel ? (
                        <CancelPaymentForm id={pm.id} />
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
