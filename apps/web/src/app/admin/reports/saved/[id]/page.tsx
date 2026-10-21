import {
  can,
  REPORT_PERIOD_LABELS,
  type ReportQuery,
  type ReportResult,
  type SavedReportDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReportTable } from '@/components/report-table';
import { buttonClass, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { ReportBuilder } from '../../report-builder';
import { DeleteSavedReport } from './delete-button';

export const metadata: Metadata = { title: 'Saved report' };

const dateClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm';

type Run = { saved: SavedReportDto; query: ReportQuery; result: ReportResult };

export default async function SavedReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ id }, search, { user }] = await Promise.all([params, searchParams, requireAdminUser()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  // Dates typed here change this view only; the saved period stays.
  const override = new URLSearchParams();
  if (search.from) override.set('from', search.from);
  if (search.to) override.set('to', search.to);
  const saved = await adminFetch<SavedReportDto>(`/saved-reports/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const run = await adminFetch<Run>(`/saved-reports/${id}/run?${override}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 400 || error.status === 403)) {
      return { error: error.message } as const;
    }
    throw error;
  });
  const canExport = can(user.permissions, 'reports', 'FULL');
  const canManage = saved.mine || canExport;
  const query = 'error' in run ? '' : new URLSearchParams(run.query as Record<string, string>);
  // The builder offers the report's own columns, so run it once without the layout (also when
  // the layout is what failed, so it can be put right).
  const base = canManage
    ? await adminFetch<ReportResult>(`/reports/${saved.reportKey}?${query}`).catch(() => null)
    : null;

  return (
    <div className="max-w-7xl space-y-4">
      <PageHeader
        title={saved.name}
        description={
          <>
            {saved.description ? `${saved.description} · ` : ''}
            {saved.reportTitle} · {REPORT_PERIOD_LABELS[saved.filters.period]}
            {'error' in run ? '' : ` · ${run.result.subtitle}`}
            {saved.isShared
              ? ` · Shared${saved.mine ? '' : ` by ${saved.ownerName ?? 'someone'}`}`
              : ''}
          </>
        }
        back={{ href: '/admin/reports', label: 'Reports' }}
        actions={
          canExport && !('error' in run) && run.result.rows.length ? (
            <>
              <a
                href={`/admin/reports/saved/${id}/export?${query}&format=xlsx`}
                title="Download this report, as shown, as an Excel file"
                className={buttonClass('primary')}
              >
                Download Excel
              </a>
              <a
                href={`/admin/reports/saved/${id}/export?${query}&format=csv`}
                title="Download as CSV, for Tally or other software"
                className={buttonClass('secondary')}
              >
                CSV
              </a>
            </>
          ) : null
        }
      />

      <Card className="p-4">
        <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-sm font-medium text-slate-700">
            From
            <input
              type="date"
              name="from"
              defaultValue={search.from ?? ('error' in run ? '' : run.query.from)}
              className={dateClass}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            To
            <input
              type="date"
              name="to"
              defaultValue={search.to ?? ('error' in run ? '' : run.query.to)}
              className={dateClass}
            />
          </label>
          <div className="flex items-end">
            <button type="submit" className={buttonClass('secondary')}>
              Show
            </button>
          </div>
        </form>
      </Card>

      {'error' in run ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          {run.error}
        </p>
      ) : (
        <ReportTable result={run.result} canExport={canExport} />
      )}

      {canManage ? (
        <details
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"
          open={'error' in run}
        >
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">
            Change this report
          </summary>
          <div className="mt-4 space-y-6">
            {base ? (
              <ReportBuilder
                reportKey={saved.reportKey}
                columns={base.columns}
                filters={saved.filters as Record<string, string | undefined>}
                saved={saved}
                canShare={canExport}
              />
            ) : (
              <p className="text-sm text-slate-500">
                The report it is built on can't run right now, so its columns can't be shown.
              </p>
            )}
            <DeleteSavedReport id={id} />
          </div>
        </details>
      ) : null}
    </div>
  );
}
