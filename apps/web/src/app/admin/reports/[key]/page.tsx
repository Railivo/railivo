import {
  type AgentDto,
  type BranchDto,
  can,
  formatInr,
  type PartyDto,
  type ReportCell,
  type ReportColumn,
  type ReportResult,
  reportByKey,
  type StationDto,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buttonClass, Card, EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Report' };

type Search = Record<string, string | undefined>;

const FILTER_KEYS = [
  'from',
  'to',
  'branchId',
  'mode',
  'stationId',
  'partyId',
  'agentId',
  'groupBy',
  'side',
];

function show(col: ReportColumn, v: ReportCell): string {
  if (v === null || v === undefined || v === '') return '–';
  if (typeof v === 'number') {
    if (col.type === 'money') return formatInr(v);
    if (col.type === 'weight')
      return `${(v / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;
    if (col.type === 'percent') return `${v.toLocaleString('en-IN')}%`;
    return v.toLocaleString('en-IN');
  }
  if (col.type === 'date') {
    return new Date(`${v}T00:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  if (col.type === 'datetime') {
    return new Date(v).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return v;
}

const numeric = (col: ReportColumn) => ['money', 'int', 'weight', 'percent'].includes(col.type);
const selectClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm';

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ key }, search, { user }] = await Promise.all([params, searchParams, requireAdminUser()]);
  const def = reportByKey(key);
  if (!def) notFound();
  const query = new URLSearchParams();
  for (const k of FILTER_KEYS) if (search[k]) query.set(k, search[k] as string);

  const has = (f: string) => def.filters.includes(f as never);
  // Lists for the filters; any the user can't read are simply left out.
  const optional = <T,>(path: string, needed: boolean) =>
    needed ? adminFetch<T[]>(path).catch(() => [] as T[]) : Promise.resolve([] as T[]);
  const [result, branches, stations, parties, agents] = await Promise.all([
    adminFetch<ReportResult>(`/reports/${key}?${query}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      if (error instanceof ApiError && (error.status === 400 || error.status === 403)) {
        return { error: error.message } as const;
      }
      throw error;
    }),
    optional<BranchDto>('/branches', has('branch')),
    optional<StationDto>('/stations', has('station')),
    optional<PartyDto>('/parties', has('party')),
    optional<AgentDto>('/agents', has('agent')),
  ]);
  const canExport = can(user.permissions, 'reports', 'FULL');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  return (
    <div className="max-w-7xl space-y-4">
      <PageHeader
        title={def.title}
        description={'error' in result ? def.description : result.subtitle}
        back={{ href: '/admin/reports', label: 'Reports' }}
        actions={
          canExport && !('error' in result) && result.rows.length ? (
            <>
              <a
                href={`/admin/reports/${key}/export?${query}&format=xlsx`}
                title="Download this report, with the filters you chose, as an Excel file"
                className={buttonClass('primary')}
              >
                Download Excel
              </a>
              <a
                href={`/admin/reports/${key}/export?${query}&format=csv`}
                title="Download as CSV, for Tally or other software"
                className={buttonClass('secondary')}
              >
                CSV
              </a>
            </>
          ) : null
        }
      />

      {def.filters.length ? (
        <Card className="p-4">
          <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {has('dateRange') ? (
              <>
                <label className="text-sm font-medium text-slate-700">
                  From
                  <input
                    type="date"
                    name="from"
                    defaultValue={search.from ?? `${today.slice(0, 8)}01`}
                    className={selectClass}
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  To
                  <input
                    type="date"
                    name="to"
                    defaultValue={search.to ?? today}
                    className={selectClass}
                  />
                </label>
              </>
            ) : null}
            {has('branch') && branches.length > 1 ? (
              <label className="text-sm font-medium text-slate-700">
                Branch
                <select
                  name="branchId"
                  defaultValue={search.branchId ?? ''}
                  className={selectClass}
                >
                  <option value="">All</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {has('mode') ? (
              <label className="text-sm font-medium text-slate-700">
                Mode
                <select name="mode" defaultValue={search.mode ?? ''} className={selectClass}>
                  <option value="">All</option>
                  {TRANSPORT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {TRANSPORT_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {has('station') && stations.length ? (
              <label className="text-sm font-medium text-slate-700">
                Station
                <select
                  name="stationId"
                  defaultValue={search.stationId ?? ''}
                  className={selectClass}
                >
                  <option value="">All</option>
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {has('party') && parties.length ? (
              <label className="text-sm font-medium text-slate-700">
                Party
                <select name="partyId" defaultValue={search.partyId ?? ''} className={selectClass}>
                  <option value="">{def.requires === 'party' ? 'Choose…' : 'All'}</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {has('agent') && agents.length ? (
              <label className="text-sm font-medium text-slate-700">
                Agent
                <select name="agentId" defaultValue={search.agentId ?? ''} className={selectClass}>
                  <option value="">All</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {has('groupBy') && def.groupByOptions ? (
              <label className="text-sm font-medium text-slate-700">
                Group by
                <select
                  name="groupBy"
                  defaultValue={search.groupBy ?? def.groupByOptions[0]?.value}
                  className={selectClass}
                >
                  {def.groupByOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {has('side') && def.sideOptions ? (
              <label className="text-sm font-medium text-slate-700">
                Party side
                <select
                  name="side"
                  defaultValue={search.side ?? def.sideOptions[0]?.value}
                  className={selectClass}
                >
                  {def.sideOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <div className="flex items-end">
              <button type="submit" className={buttonClass('secondary')}>
                Show
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      {'error' in result ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          {result.error}
        </p>
      ) : (
        <>
          {result.notice ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {result.notice}
            </p>
          ) : null}
          {result.rows.length === 0 ? (
            result.columns.length ? (
              <EmptyState title="Nothing in this period" />
            ) : null
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-max text-left text-sm">
                <thead>
                  <tr>
                    {result.columns.map((col) => (
                      <th
                        key={col.key}
                        className={`sticky top-0 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 ${numeric(col) ? 'text-right' : ''}`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: report rows have no id
                    <tr key={i} className="hover:bg-slate-50">
                      {result.columns.map((col) => (
                        <td
                          key={col.key}
                          className={`border-b border-slate-100 px-3 py-2 align-top ${numeric(col) ? 'text-right tabular-nums' : ''}`}
                        >
                          {show(col, row[col.key] ?? null)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {result.totals ? (
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      {result.columns.map((col, i) => (
                        <td
                          key={col.key}
                          className={`px-3 py-2 ${numeric(col) ? 'text-right tabular-nums' : ''}`}
                        >
                          {result.totals && col.key in result.totals
                            ? show(col, result.totals[col.key] ?? 0)
                            : i === 0
                              ? 'Total'
                              : ''}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </Card>
          )}
          <p className="text-xs text-slate-500">
            {result.rows.length.toLocaleString('en-IN')} rows
            {result.truncated ? ' (first rows only; narrow the filters to see the rest)' : ''}.
            {canExport ? '' : ' Downloading needs full access to reports.'}
          </p>
        </>
      )}
    </div>
  );
}
