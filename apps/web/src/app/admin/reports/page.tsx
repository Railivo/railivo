import {
  REPORT_GROUPS,
  REPORT_PERIOD_LABELS,
  type ReportDefinition,
  type SavedReportDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Reports' };

export default async function ReportsPage() {
  const [reports, saved] = await Promise.all([
    adminFetch<ReportDefinition[]>('/reports'),
    adminFetch<SavedReportDto[]>('/saved-reports').catch(() => [] as SavedReportDto[]),
  ]);
  return (
    <div className="max-w-6xl space-y-4">
      <PageHeader
        title="Reports"
        description="Filter by period, branch, mode, station, party or agent, and download to Excel or CSV. Open any report and use “Customise and save” to keep your own version."
      />
      {saved.length ? (
        <Card className="p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Saved reports
          </h2>
          <ul className="mt-2 grid gap-x-6 divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0">
            {saved.map((s) => (
              <li key={s.id} className="py-2">
                <Link
                  href={`/admin/reports/saved/${s.id}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  {s.name}
                </Link>
                <p className="text-sm text-slate-500">
                  {s.reportTitle} · {REPORT_PERIOD_LABELS[s.filters.period]}
                  {s.isShared ? ` · shared${s.mine ? '' : ` by ${s.ownerName ?? 'someone'}`}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {REPORT_GROUPS.map((group) => {
          const list = reports.filter((r) => r.group === group);
          if (!list.length) return null;
          return (
            <Card key={group} className="p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {group}
              </h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {list.map((r) => (
                  <li key={r.key} className="py-2">
                    <Link
                      href={`/admin/reports/${r.key}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {r.title}
                    </Link>
                    <p className="text-sm text-slate-500">{r.description}</p>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
