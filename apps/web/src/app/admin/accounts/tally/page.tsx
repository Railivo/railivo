import type { CompanyProfileDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requirePermission } from '@/lib/session';
import { TallyForm } from './tally-form';

export const metadata: Metadata = { title: 'Tally export' };

/** Ledgers and vouchers as Tally XML for the CA (docs/PLAN.md 5.11). */
export default async function TallyPage() {
  await requirePermission(['accounts', 'FULL']);
  const company = await adminFetch<CompanyProfileDto>('/settings/company');
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader
        title="Tally export"
        description="Send your books to your CA as Tally files: first the ledgers (masters), then the vouchers for the period."
      />
      <TallyForm defaultCompany={company.legalName} />
      <Card className="space-y-2 p-5 text-sm text-slate-700">
        <p className="font-semibold text-slate-900">Importing into Tally (TallyPrime)</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Open the company in Tally. Make sure its name matches the one above, or leave the name
            empty to use the company that is open.
          </li>
          <li>
            Gateway of Tally → Import → <strong>Masters</strong> → choose the masters file.
          </li>
          <li>
            Then Import → <strong>Transactions</strong> (vouchers) → choose the vouchers file.
          </li>
          <li>Check the trial balance in Tally against Accounts → Trial balance here.</li>
        </ol>
        <p className="text-xs text-slate-500">
          Ledgers use their “Name in Tally” when one is set (Accounts → Ledgers), so they match your
          CA’s existing ledgers. Import each period once; importing the same vouchers twice makes
          duplicates in Tally.
        </p>
      </Card>
    </div>
  );
}
