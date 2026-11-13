import type { BiltyDto, PartyDto, QuotationDto, RequirementDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { BiltyForm, type QuotedRate } from '../bilty-form';
import { loadBiltyFormData } from '../form-data';

export const metadata: Metadata = { title: 'New bilty' };

const UUID = /^[0-9a-f-]{36}$/i;

/** "Create bilty" on an accepted quotation: its route, customer and agreed rate. */
function quotedRate(q: QuotationDto, lineId: string, parties: PartyDto[]): QuotedRate | undefined {
  const line = q.lines.find((l) => l.id === lineId);
  if (!line || q.state !== 'ACCEPTED') return undefined;
  const party = q.partyId ? parties.find((p) => p.id === q.partyId) : undefined;
  return {
    lineId: line.id,
    number: q.number,
    branchId: q.branch.id,
    mode: q.mode,
    rateBasis: line.rateBasis,
    originStationId: line.originStation?.id ?? null,
    destinationStationId: line.destinationStation?.id ?? null,
    originCity: line.originCity,
    destinationCity: line.destinationCity,
    ratePerKgPaise: line.ratePerKgPaise,
    minChargePaise: line.minChargePaise,
    fixedAmountPaise: line.fixedAmountPaise,
    customer: {
      partyId: party?.id ?? null,
      name: party?.name ?? q.customerName,
      address: party?.address ?? q.customerAddress ?? '',
      gstin: party?.gstin ?? '',
      mobile: party?.mobile ?? q.customerMobile ?? '',
    },
  };
}

export default async function NewBiltyPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    quotation?: string;
    line?: string;
    quick?: string;
    requirement?: string;
  }>;
}) {
  const { from, quotation, line, quick, requirement } = await searchParams;
  const [data, template, quote, asked] = await Promise.all([
    loadBiltyFormData(),
    // "New bilty like this": start from an earlier bilty.
    from && UUID.test(from)
      ? adminFetch<BiltyDto>(`/bilties/${from}`).catch(() => undefined)
      : Promise.resolve(undefined),
    quotation && UUID.test(quotation)
      ? adminFetch<QuotationDto>(`/quotations/${quotation}`).catch(() => undefined)
      : Promise.resolve(undefined),
    // "Create bilty" on a requirement (decision 0036): only one that is still open.
    requirement && UUID.test(requirement)
      ? adminFetch<RequirementDto>(`/requirements/${requirement}`)
          .then((r) => (r.status === 'NEW' || r.status === 'ASSIGNED' ? r : undefined))
          .catch(() => undefined)
      : Promise.resolve(undefined),
  ]);
  const quoted = quote && line ? quotedRate(quote, line, data.parties) : undefined;
  const ready = data.branches.length > 0 && data.modes.some((m) => m.enabled);

  return (
    <>
      <PageHeader
        title={template && quick ? 'Quick bilty' : 'New bilty'}
        description={
          template && quick
            ? `Like ${template.number} for ${template.consignor.name}. Check packages and weight, then press Enter to save and print.`
            : template
              ? `A copy of ${template.number}: check the date, invoice and e-way bill.`
              : quoted
                ? `From quotation ${quoted.number}, at the agreed rate. Fill in the consignee, goods and weight.`
                : quote
                  ? `${quote.number} is not accepted or has no such route, so this bilty uses normal rates.`
                  : asked
                    ? `For requirement ${asked.number} from ${asked.customerName}. Saving books the requirement.`
                    : requirement
                      ? 'That requirement is already booked or declined, so this is an ordinary bilty.'
                      : undefined
        }
        back={
          quote
            ? { href: `/admin/quotations/${quote.id}`, label: quote.number }
            : asked
              ? { href: `/admin/requirements/${asked.id}`, label: asked.number }
              : { href: '/admin/bilties', label: 'Bilties' }
        }
      />
      {ready ? (
        <BiltyForm
          {...data}
          template={template}
          quoted={quoted}
          quick={!!template && !!quick}
          requirement={template || quoted ? undefined : asked}
        />
      ) : (
        <EmptyState title="Set up a branch first">
          Bilties are issued from a branch, under its GSTIN.{' '}
          <Link href="/admin/settings/branches/new" className="font-medium text-brand-700">
            Add a branch
          </Link>{' '}
          and check{' '}
          <Link href="/admin/settings/modes" className="font-medium text-brand-700">
            transport modes
          </Link>
          .
        </EmptyState>
      )}
    </>
  );
}
