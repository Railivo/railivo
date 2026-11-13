import type { PortalBillDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/app/s/[token]/print-button';
import { InvoiceDoc } from '@/components/invoice-doc';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';

export const metadata: Metadata = { title: 'Bill' };

/** One bill, exactly as the office prints it (decision 0046), to print or save as PDF. */
export default async function PortalBill({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await adminFetch<PortalBillDto>(`/portal/bills/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  return (
    <div className="space-y-4">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/portal/bills" className="text-sm font-medium text-slate-600 hover:text-ink">
          ← Bills
        </Link>
        <PrintButton />
      </div>
      <div className="overflow-x-auto rounded-2xl shadow-soft print:overflow-visible print:shadow-none">
        <InvoiceDoc inv={b.invoice} company={b.company} branch={b.branch ?? undefined} />
      </div>
    </div>
  );
}
