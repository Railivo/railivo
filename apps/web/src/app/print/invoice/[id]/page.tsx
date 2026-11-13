import type { BranchDto, CompanyProfileDto, InvoiceDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { InvoiceDoc } from '@/components/invoice-doc';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Bill' };

/** A customer's GST bill on A4, listing the bilties it covers (docs/PLAN.md 5.11). */
export default async function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const inv = await adminFetch<InvoiceDto>(`/invoices/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const [company, branches] = await Promise.all([
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/invoices/${id}`}
        backLabel="Back to bill"
        note="Bill on A4."
      />
      <InvoiceDoc
        inv={inv}
        company={company}
        branch={branches.find((b) => b.id === inv.branch.id)}
      />
    </div>
  );
}
