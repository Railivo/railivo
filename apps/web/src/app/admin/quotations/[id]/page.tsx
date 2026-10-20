import {
  can,
  formatInr,
  QUOTATION_STATE_LABELS,
  type QuotationDto,
  type ShareLinkDto,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SharePanel } from '@/components/share-panel';
import { Badge, Card, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { QuotationStatusButtons } from '../status-buttons';

export const metadata: Metadata = { title: 'Quotation' };

export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const q = await adminFetch<QuotationDto>(`/quotations/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const links = await adminFetch<ShareLinkDto[]>(`/share-links?kind=QUOTATION&id=${id}`).catch(
    () => [] as ShareLinkDto[],
  );
  const canEdit = can(user.permissions, 'bilties', 'EDIT');
  const open = q.state === 'DRAFT' || q.state === 'SENT';
  const tone =
    q.state === 'ACCEPTED'
      ? 'green'
      : q.state === 'DECLINED' || q.state === 'EXPIRED'
        ? 'red'
        : 'amber';

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={q.number}
        description={`${q.customerName} · ${TRANSPORT_MODE_LABELS[q.mode]} · valid until ${formatDay(q.validUntil)}`}
        back={{ href: '/admin/quotations', label: 'Quotations' }}
        actions={
          <>
            <Badge tone={tone}>{QUOTATION_STATE_LABELS[q.state]}</Badge>
            <LinkButton
              href={`/print/quotation/${id}`}
              target="_blank"
              hint="Opens the quotation on A4 with your letterhead, to print or save as PDF."
            >
              Print / PDF
            </LinkButton>
            <SharePanel
              kind="QUOTATION"
              id={id}
              title={`Quotation ${q.number}`}
              message={`Quotation ${q.number} from ${q.lines.map((l) => `${l.originCity} → ${l.destinationCity}`).join(', ')}, valid until ${formatDay(q.validUntil)}:`}
              recipients={[{ label: 'Customer', name: q.customerName, mobile: q.customerMobile }]}
              links={links}
              revalidate={`/admin/quotations/${id}`}
            />
            {canEdit && open ? (
              <LinkButton href={`/admin/quotations/${id}/edit`} variant="secondary">
                Edit
              </LinkButton>
            ) : null}
          </>
        }
      />

      {canEdit && (open || q.state === 'EXPIRED') ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-slate-600">
            {q.state === 'EXPIRED'
              ? 'This quotation has passed its date. Edit it to extend the validity.'
              : 'When the customer agrees, mark it accepted: bilties can then be made at these rates.'}
          </p>
          {q.state === 'EXPIRED' ? null : (
            <QuotationStatusButtons
              id={id}
              show={
                q.state === 'DRAFT' ? ['SENT', 'ACCEPTED', 'DECLINED'] : ['ACCEPTED', 'DECLINED']
              }
            />
          )}
        </Card>
      ) : null}

      <Table>
        <thead>
          <tr>
            <Th>From → To</Th>
            <Th>Details</Th>
            <Th className="text-right">Quoted</Th>
            <Th className="text-right">Rate master</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {q.lines.map((l) => (
            <tr key={l.id}>
              <Td>
                <span className="font-medium">
                  {l.originCity} → {l.destinationCity}
                </span>
                {l.originStation && l.destinationStation ? (
                  <span className="block font-mono text-xs text-slate-500">
                    {l.originStation.code} → {l.destinationStation.code}
                  </span>
                ) : null}
              </Td>
              <Td className="text-xs">{l.description ?? '–'}</Td>
              <Td className="text-right tabular-nums">
                {l.rateBasis === 'FIXED' ? (
                  `${formatInr(l.fixedAmountPaise ?? 0)} fixed`
                ) : (
                  <>
                    {formatInr(l.ratePerKgPaise ?? 0)} / kg
                    {l.minChargePaise ? (
                      <span className="block text-xs text-slate-500">
                        min {formatInr(l.minChargePaise)}
                      </span>
                    ) : null}
                  </>
                )}
              </Td>
              <Td className="text-right text-xs text-slate-500 tabular-nums">
                {l.masterRatePerKgPaise != null ? `${formatInr(l.masterRatePerKgPaise)} / kg` : '–'}
              </Td>
              <Td className="text-right">
                {canEdit && q.state === 'ACCEPTED' ? (
                  <LinkButton
                    href={`/admin/bilties/new?quotation=${id}&line=${l.id}`}
                    variant="secondary"
                    hint="Starts a bilty for this route and customer at the quoted rate. For rail, the quoted rate is used instead of the rate master."
                  >
                    Create bilty
                  </LinkButton>
                ) : null}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>

      <Card className="p-5 text-sm">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Customer</dt>
            <dd>
              {q.customerName}
              {q.customerMobile ? ` · ${q.customerMobile}` : ''}
              {q.customerEmail ? ` · ${q.customerEmail}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Bilties made from it</dt>
            <dd>{q.biltyCount}</dd>
          </div>
          {q.notes ? (
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Notes</dt>
              <dd className="whitespace-pre-line">{q.notes}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
    </div>
  );
}
