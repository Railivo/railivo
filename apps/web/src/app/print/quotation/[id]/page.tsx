import type { BranchDto, CompanyProfileDto, QuotationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { QuotationDoc } from '@/components/quotation-doc';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Quotation' };

export default async function PrintQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const [q, company, branches] = await Promise.all([
    adminFetch<QuotationDto>(`/quotations/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/quotations/${id}`}
        backLabel="Back to quotation"
        note="Quotation on A4."
      />
      <div className="py-6 print:py-0">
        <QuotationDoc q={q} company={company} branch={branches.find((b) => b.id === q.branch.id)} />
      </div>
    </div>
  );
}
