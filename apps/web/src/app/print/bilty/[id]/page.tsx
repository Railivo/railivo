import type { BiltyDto, BranchDto, CompanyProfileDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BiltyCopy, upiQrSvg } from '@/components/bilty-copy';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { requireAdminUser } from '@/lib/session';
import { PrintToolbar } from './print-toolbar';

export const metadata: Metadata = { title: 'Print bilty' };

export default async function PrintBiltyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const [bilty, company, branches, defs] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
    customFieldsFor('BILTY'),
  ]);
  const printFields = defs.filter(
    (d) =>
      d.showOnPrint &&
      bilty.customFields[d.key] !== undefined &&
      bilty.customFields[d.key] !== null,
  );
  const branch = branches.find((b) => b.id === bilty.branch.id);

  const qrSvg = await upiQrSvg(company, bilty);

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{`
        @page { size: A4; margin: 6mm; }
        @media print { .bilty-copy { break-after: page; } .bilty-copy:last-child { break-after: auto; } }
      `}</style>
      <PrintToolbar
        backHref={`/admin/bilties/${id}`}
        note={`${company.printCopies.length} copies on A4.`}
      />
      <div className="space-y-6 py-6 print:space-y-0 print:py-0">
        {company.printCopies.map((copyName) => (
          <BiltyCopy
            key={copyName}
            bilty={bilty}
            company={company}
            branch={branch}
            copyName={copyName}
            qrSvg={qrSvg}
            fields={printFields}
          />
        ))}
      </div>
    </div>
  );
}
