import type { BiltyDto, BranchDto, CompanyProfileDto, PrintLayoutsDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BiltyCopy, upiQrSvg } from '@/components/bilty-copy';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { requireAdminUser } from '@/lib/session';
import { PrintToolbar } from './print-toolbar';

export const metadata: Metadata = { title: 'Print bilty' };

export default async function PrintBiltyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ quick?: string }>;
}) {
  await requireAdminUser();
  const { id } = await params;
  // From quick bilty: print at once, then back to the next customer.
  const quick = (await searchParams).quick === '1';
  const [bilty, company, branches, defs, layouts] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
    customFieldsFor('BILTY'),
    adminFetch<PrintLayoutsDto>('/settings/print-layouts'),
  ]);
  const printFields = defs.filter(
    (d) =>
      d.showOnPrint &&
      bilty.customFields[d.key] !== undefined &&
      bilty.customFields[d.key] !== null,
  );
  const branch = branches.find((b) => b.id === bilty.branch.id);
  const layout = layouts.bilty;
  const two = layout.copiesPerPage === 2;
  const sheets = Math.ceil(company.printCopies.length / layout.copiesPerPage);

  const qrSvg = await upiQrSvg(company, bilty);

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{`
        @page { size: A4; margin: 6mm; }
        .bilty-copy { break-inside: avoid; }
        @media print {
          .bilty-copy:nth-child(${two ? '2n' : 'n'}) { break-after: page; }
          .bilty-copy:last-child { break-after: auto; }
          ${two ? '.bilty-copy { min-height: 140mm; }' : ''}
        }
      `}</style>
      <PrintToolbar
        backHref={quick ? '/admin/bilties/new/quick' : `/admin/bilties/${id}`}
        backLabel={quick ? 'Next quick bilty' : undefined}
        autoPrint={quick}
        note={`${company.printCopies.length} copies on ${sheets} A4 ${sheets === 1 ? 'sheet' : 'sheets'}.`}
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
            layout={layout}
          />
        ))}
      </div>
    </div>
  );
}
