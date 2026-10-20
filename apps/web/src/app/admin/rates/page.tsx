import { formatInr, type RateDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  EmptyState,
  LinkButton,
  PageHeader,
  SearchForm,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditRates } from './rate-editor';

export const metadata: Metadata = { title: 'Rates' };

export default async function RatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string }>;
}) {
  const { q, from } = await searchParams;
  const canEdit = await canEditRates();

  const query = new URLSearchParams();
  if (q) query.set('search', q);
  if (from) query.set('originStationId', from);
  const [rates, allRates] = await Promise.all([
    adminFetch<RateDto[]>(`/rates${query.size ? `?${query}` : ''}`),
    // Unfiltered list, only to build the "From" filter options.
    q || from ? adminFetch<RateDto[]>('/rates') : null,
  ]);
  const origins = [
    ...new Map((allRates ?? rates).map((r) => [r.origin.id, r.origin])).values(),
  ].sort((a, b) => a.code.localeCompare(b.code));

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Rates"
        description="Per-kg rates for each From → To station pair, used to fill in bilties."
        actions={
          canEdit ? (
            <>
              <LinkButton
                href="/admin/rates/import"
                variant="secondary"
                hint="Copy your rate chart from Excel and paste it to add or update many rates at once. You see a preview first."
              >
                Import rate chart
              </LinkButton>
              <LinkButton href="/admin/rates/new">Add rate</LinkButton>
            </>
          ) : null
        }
      />

      <SearchForm defaultValue={q} placeholder="Search station code, name or city">
        <select
          name="from"
          defaultValue={from ?? ''}
          aria-label="From station"
          className="rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
        >
          <option value="">All origins</option>
          {origins.map((station) => (
            <option key={station.id} value={station.id}>
              From {station.code} · {station.name}
            </option>
          ))}
        </select>
      </SearchForm>

      {rates.length === 0 ? (
        <EmptyState title={q || from ? 'No rates match' : 'No rates yet'}>
          {canEdit && !q && !from ? (
            <>
              <Link href="/admin/rates/import" className="font-medium text-brand-700">
                Paste your rate chart
              </Link>{' '}
              to add them all at once.
            </>
          ) : null}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>From</Th>
              <Th>To</Th>
              <Th className="text-right">Rate / kg</Th>
              <Th className="text-right">Min charge</Th>
              {canEdit ? <Th className="text-right">Cost / kg</Th> : null}
              <Th>Status</Th>
              {canEdit ? <Th /> : null}
            </tr>
          </thead>
          <tbody>
            {rates.map((rate) => (
              <tr key={rate.id}>
                <Td>
                  <span className="font-mono font-semibold">{rate.origin.code}</span>{' '}
                  <span className="text-slate-500">{rate.origin.name}</span>
                </Td>
                <Td>
                  <span className="font-mono font-semibold">{rate.destination.code}</span>{' '}
                  <span className="text-slate-500">
                    {rate.destination.name}
                    {rate.destination.city !== rate.destination.name
                      ? `, ${rate.destination.city}`
                      : ''}
                  </span>
                </Td>
                <Td className="text-right font-semibold tabular-nums">
                  {formatInr(rate.ratePerKgPaise)}
                </Td>
                <Td className="text-right tabular-nums">
                  {rate.minChargePaise == null ? '–' : formatInr(rate.minChargePaise)}
                </Td>
                {canEdit ? (
                  <Td className="text-right tabular-nums text-slate-500">
                    {rate.costPerKgPaise == null ? '–' : formatInr(rate.costPerKgPaise)}
                  </Td>
                ) : null}
                <Td>
                  {rate.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                </Td>
                {canEdit ? (
                  <Td className="text-right">
                    <Link
                      href={`/admin/rates/${rate.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      Edit
                    </Link>
                  </Td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="mt-3 text-xs text-slate-500">{rates.length} rates</p>
    </div>
  );
}
