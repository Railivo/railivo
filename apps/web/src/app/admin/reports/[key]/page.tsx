import {
  type AgentDto,
  type BranchDto,
  can,
  type PartyDto,
  type ReportResult,
  reportByKey,
  type SavedReportDto,
  type StationDto,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReportTable } from '@/components/report-table';
import { buttonClass, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { ReportBuilder } from '../report-builder';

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
  const [result, branches, stations, parties, agents, saved] = await Promise.all([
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
    optional<SavedReportDto>(`/saved-reports?reportKey=${key}`, true),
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

      {saved.length ? (
        <p className="text-sm text-slate-600">
          Saved versions:{' '}
          {saved.map((s, i) => (
            <span key={s.id}>
              {i ? ' · ' : ''}
              <Link
                href={`/admin/reports/saved/${s.id}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {s.name}
              </Link>
            </span>
          ))}
        </p>
      ) : null}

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
          <ReportTable result={result} canExport={canExport} />
          {result.columns.length ? (
            <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
              <summary className="cursor-pointer text-sm font-semibold text-brand-700">
                Customise and save this report
              </summary>
              <p className="mt-1 text-sm text-slate-500">
                Choose the columns, which rows and how they are grouped, and keep it with these
                filters under a name. The report itself stays as it is.
              </p>
              <div className="mt-4">
                <ReportBuilder
                  reportKey={key}
                  columns={result.columns}
                  filters={search}
                  canShare={canExport}
                />
              </div>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}
