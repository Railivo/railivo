import { REPORT_GROUPS, type ReportDefinition } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Reports' };

export default async function ReportsPage() {
  const reports = await adminFetch<ReportDefinition[]>('/reports');
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Reports"
        description="Filter by period, branch, mode, station, party or agent, and download to Excel or CSV."
      />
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
