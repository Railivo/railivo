import {
  type BiltyWalletDto,
  can,
  formatInr,
  type InvoiceDto,
  PAYMENT_MODE_LABELS,
  PAYMENT_TYPE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { WalletPay } from '@/components/wallet-pay';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { count } from '@/lib/text';
import { InvoiceStatusBadge } from '../status-badge';
import { CancelInvoiceForm, PayInvoiceForm } from './invoice-actions';
import { payBillFromWalletAction } from './wallet-actions';

export const metadata: Metadata = { title: 'Bill' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const inv = await adminFetch<InvoiceDto>(`/invoices/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const t = inv.totals;
  const alreadyPaid = Math.max(0, t.grandTotalPaise - t.advancePaise - t.billedPaise);
  const canPay =
    can(user.permissions, 'deliveries', 'EDIT') && inv.status !== 'CANCELLED' && t.duePaise > 0;
  const canCancel =
    can(user.permissions, 'deliveries', 'FULL') &&
    inv.status !== 'CANCELLED' &&
    !inv.payments.length;
  // Everything due on the bill can be paid from the customer's wallet (decision 0070).
  const wallet = canPay
    ? await adminFetch<BiltyWalletDto>(`/invoices/${id}/wallet`).catch(() => null)
    : null;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const overdue = inv.status !== 'CANCELLED' && t.duePaise > 0 && inv.dueDate < today;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={inv.number}
        description={`${inv.party.name} · ${formatDay(inv.periodFrom)} – ${formatDay(inv.periodTo)} · ${count(inv.lines.length, 'bilty', 'bilties')}`}
        back={{ href: '/admin/invoices', label: 'Bills' }}
        actions={
          <>
            <InvoiceStatusBadge status={inv.status} overdue={overdue} />
            <LinkButton
              href={`/print/invoice/${id}`}
              target="_blank"
              hint="Opens the bill on A4, with GST details and every bilty, to print or save as PDF for the customer."
            >
              Print / PDF
            </LinkButton>
          </>
        }
      />
      {inv.status === 'CANCELLED' ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Cancelled on {new Date(inv.cancelledAt as string).toLocaleString('en-IN')}:{' '}
          {inv.cancelReason}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Billed</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatInr(t.billedPaise)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Received</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-rail">
            {formatInr(t.receivedPaise)}
          </p>
        </Card>
        <Card className={`p-4 ${overdue ? 'border-red-200' : ''}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Still due {overdue ? '· overdue' : ''}
          </p>
          <p className={`mt-1 text-2xl font-bold tabular-nums ${overdue ? 'text-red-700' : ''}`}>
            {formatInr(t.duePaise)}
          </p>
          <p className="text-xs text-slate-500">Due by {formatDay(inv.dueDate)}</p>
        </Card>
      </div>

      {wallet ? <WalletPay w={wallet} pay={payBillFromWalletAction.bind(null, id)} /> : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="space-y-3">
          <Table>
            <thead>
              <tr>
                <Th>Bilty no.</Th>
                <Th>Date</Th>
                <Th>Route</Th>
                <Th>Payment</Th>
                <Th className="text-right">Taxable</Th>
                <Th className="text-right">GST</Th>
                <Th className="text-right">Billed</Th>
                <Th className="text-right">Received</Th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l) => (
                <tr key={l.biltyId} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/admin/bilties/${l.biltyId}`}
                      className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {l.number}
                    </Link>
                  </Td>
                  <Td>{formatDay(l.biltyDate)}</Td>
                  <Td className="text-xs">{l.route}</Td>
                  <Td className="text-xs">{PAYMENT_TYPE_LABELS[l.paymentType]}</Td>
                  <Td className="text-right tabular-nums">{formatInr(l.subtotalPaise)}</Td>
                  <Td className="text-right tabular-nums">{formatInr(l.totalTaxPaise)}</Td>
                  <Td className="text-right tabular-nums">{formatInr(l.billedPaise)}</Td>
                  <Td className="text-right tabular-nums">
                    {formatInr(Math.min(l.collectedPaise, l.grandTotalPaise - l.advancePaise))}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Card className="p-5">
            <dl className="divide-y divide-slate-100">
              <Row label="Taxable value">{formatInr(t.subtotalPaise)}</Row>
              {t.igstPaise ? <Row label="IGST">{formatInr(t.igstPaise)}</Row> : null}
              {t.cgstPaise ? <Row label="CGST">{formatInr(t.cgstPaise)}</Row> : null}
              {t.sgstPaise ? <Row label="SGST">{formatInr(t.sgstPaise)}</Row> : null}
              {t.utgstPaise ? <Row label="UTGST">{formatInr(t.utgstPaise)}</Row> : null}
              <Row label="Total of bilties">{formatInr(t.grandTotalPaise)}</Row>
              {t.advancePaise ? (
                <Row label="Advance received at booking">− {formatInr(t.advancePaise)}</Row>
              ) : null}
              {alreadyPaid ? (
                <Row label="Already paid before this bill">− {formatInr(alreadyPaid)}</Row>
              ) : null}
              <Row label="Billed">
                <strong>{formatInr(t.billedPaise)}</strong>
              </Row>
              {t.notesPaise ? (
                <Row label="Credit and debit notes since">
                  {t.notesPaise < 0 ? '− ' : '+ '}
                  {formatInr(Math.abs(t.notesPaise))}
                </Row>
              ) : null}
            </dl>
          </Card>
        </section>

        <div className="space-y-6">
          {canPay ? (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold text-slate-900">Record a payment</h2>
              <PayInvoiceForm id={id} duePaise={t.duePaise} />
            </Card>
          ) : null}
          {inv.payments.length ? (
            <Card className="p-5">
              <h2 className="mb-2 font-semibold text-slate-900">Payments against this bill</h2>
              <ul className="divide-y divide-slate-100 text-sm">
                {inv.payments.map((p) => (
                  <li
                    key={p.firstCollectionId}
                    className="flex items-start justify-between gap-2 py-2"
                  >
                    <span>
                      {formatDay(p.receivedOn)} · {PAYMENT_MODE_LABELS[p.mode]}
                      {p.reference ? ` · ${p.reference}` : ''}
                      {p.tdsPaise ? (
                        <span className="block text-xs text-slate-500">
                          + TDS {formatInr(p.tdsPaise)}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums">
                        {formatInr(p.amountPaise)}
                      </span>
                      <a
                        href={`/print/receipt/${p.firstCollectionId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-brand-700 hover:underline"
                      >
                        {p.receiptNumber ?? 'Receipt'}
                      </a>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {canCancel ? <CancelInvoiceForm id={id} /> : null}
        </div>
      </div>
    </div>
  );
}
