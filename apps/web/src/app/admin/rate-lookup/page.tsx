import { formatInr, type RateQuote, rateQuoteQuerySchema, type StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, buttonClass, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { canEditRates } from '../rates/rate-editor';

export const metadata: Metadata = { title: 'Rate lookup' };

/** Accepts "RJT", "rjt" or the datalist label "RJT · Rajkot". */
function toCode(value: string | undefined) {
  return (value ?? '').split('·')[0]?.trim().toUpperCase() ?? '';
}

const inputClass =
  'mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100';

function AgentList({ agents }: { agents: RateQuote['originAgents'] }) {
  if (agents.length === 0) return <Badge tone="amber">No active agent</Badge>;
  return (
    <ul className="space-y-1">
      {agents.map((agent) => (
        <li key={agent.id}>
          {agent.name}{' '}
          <a href={`tel:${agent.phone}`} className="text-brand-700 hover:underline">
            {agent.phone}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default async function RateLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; weight?: string }>;
}) {
  const params = await searchParams;
  const [stations, canEdit] = await Promise.all([
    adminFetch<StationDto[]>('/stations'),
    canEditRates(),
  ]);

  const submitted = params.from !== undefined || params.to !== undefined;
  let quote: RateQuote | null = null;
  let error: string | null = null;

  if (submitted) {
    const parsed = rateQuoteQuerySchema.safeParse({
      from: toCode(params.from),
      to: toCode(params.to),
      weightKg: params.weight ?? '',
    });
    if (!parsed.success) {
      error = parsed.error.issues[0]?.message ?? 'Check the stations and weight.';
    } else if (parsed.data.from === parsed.data.to) {
      error = 'From and To must be different stations.';
    } else {
      const query = new URLSearchParams({
        from: parsed.data.from,
        to: parsed.data.to,
        weightKg: params.weight ?? '',
      });
      try {
        quote = await adminFetch<RateQuote>(`/rates/quote?${query}`);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 400)) error = e.message;
        else throw e;
      }
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Rate lookup"
        description="Enter From and To to see the rate from the rate master and the freight for a weight."
      />

      <Card className="p-6">
        <form className="grid gap-4 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
          <datalist id="stations">
            {stations.map((s) => (
              <option key={s.id} value={`${s.code} · ${s.name}`} />
            ))}
          </datalist>
          <div>
            <label htmlFor="from" className="block text-sm font-medium text-slate-700">
              From station
            </label>
            <input
              id="from"
              name="from"
              list="stations"
              defaultValue={params.from}
              placeholder="Code or name, e.g. RJT"
              required
              autoComplete="off"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="to" className="block text-sm font-medium text-slate-700">
              To station
            </label>
            <input
              id="to"
              name="to"
              list="stations"
              defaultValue={params.to}
              placeholder="Code or name, e.g. HWH"
              required
              autoComplete="off"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="weight" className="block text-sm font-medium text-slate-700">
              Weight (kg)
            </label>
            <input
              id="weight"
              name="weight"
              inputMode="decimal"
              defaultValue={params.weight ?? '1'}
              required
              className={inputClass}
            />
          </div>
          <button type="submit" className={buttonClass('primary')}>
            Look up
          </button>
        </form>
      </Card>

      {error ? (
        <p role="alert" className="mt-6 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {quote ? (
        <Card className="mt-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-slate-500">Route</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">
                <span className="font-mono">{quote.origin.code}</span> {quote.origin.name} →{' '}
                <span className="font-mono">{quote.destination.code}</span> {quote.destination.name}
                {quote.destination.city !== quote.destination.name
                  ? `, ${quote.destination.city}`
                  : ''}
              </p>
            </div>
            {quote.bookable ? (
              <Badge tone="green">Bookable</Badge>
            ) : (
              <Badge tone="red">Not bookable yet</Badge>
            )}
          </div>

          {quote.rate && quote.freight ? (
            <dl className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Rate (from rate master)</dt>
                <dd className="mt-1 text-2xl font-semibold text-slate-900">
                  {formatInr(quote.rate.ratePerKgPaise)}
                  <span className="text-sm font-normal text-slate-500"> / kg</span>
                </dd>
                {quote.rate.minChargePaise != null ? (
                  <dd className="mt-1 text-xs text-slate-500">
                    Minimum charge {formatInr(quote.rate.minChargePaise)}
                  </dd>
                ) : null}
              </div>
              <div className="rounded-lg bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Chargeable weight</dt>
                <dd className="mt-1 text-2xl font-semibold text-slate-900">
                  {quote.freight.chargeableKg} kg
                </dd>
                <dd className="mt-1 text-xs text-slate-500">
                  {(quote.weightGrams / 1000).toLocaleString('en-IN')} kg rounded up to the next kg
                </dd>
              </div>
              <div className="rounded-lg bg-brand-50 p-4">
                <dt className="text-xs text-brand-700">Freight (station to station)</dt>
                <dd className="mt-1 text-2xl font-semibold text-brand-900">
                  {formatInr(quote.freight.freightPaise)}
                </dd>
                <dd className="mt-1 text-xs text-brand-700">
                  {quote.freight.minChargeApplied
                    ? `Minimum charge applied (weight charge ${formatInr(quote.freight.weightChargePaise)})`
                    : `${quote.freight.chargeableKg} kg × ${formatInr(quote.rate.ratePerKgPaise)}`}
                </dd>
              </div>
            </dl>
          ) : null}

          {quote.problems.length > 0 ? (
            <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-medium">Before this route can be booked:</p>
              <ul className="mt-1 list-disc pl-5">
                {quote.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                {!quote.rate && canEdit ? (
                  <Link
                    href={`/admin/rates/new?from=${quote.origin.code}&to=${quote.destination.code}`}
                    className={buttonClass('secondary')}
                  >
                    Add a rate for this route
                  </Link>
                ) : null}
                {quote.originAgents.length === 0 || quote.destinationAgents.length === 0 ? (
                  <Link href="/admin/agents/new" className={buttonClass('secondary')}>
                    Add an agent
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Agent at {quote.origin.code}
              </p>
              <AgentList agents={quote.originAgents} />
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Agent at {quote.destination.code}
              </p>
              <AgentList agents={quote.destinationAgents} />
            </div>
          </div>

          <p className="mt-6 text-xs text-slate-500">
            Pickup, door delivery and GST are added on the bilty (milestone 2).
          </p>
        </Card>
      ) : null}
    </div>
  );
}
