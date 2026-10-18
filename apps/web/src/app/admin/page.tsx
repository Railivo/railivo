import Link from 'next/link';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

interface AdminOverview {
  tenant: { id: string; name: string; slug: string };
  activeUsers: number;
  stations: number;
  stationsWithoutAgent: number;
  activeAgents: number;
  activeRates: number;
  leaseholders: number;
  biltiesToday: number;
  biltiesThisMonth: number;
  branches: number;
}

function Stat({
  label,
  value,
  href,
  note,
}: {
  label: string;
  value: number;
  href: string;
  note?: string;
}) {
  return (
    <Link href={href} className="block">
      <Card className="h-full p-5 transition hover:border-brand-600">
        <p className="text-sm text-slate-500">{label}</p>
        <p className="mt-2 text-3xl font-semibold text-slate-900">{value}</p>
        {note ? <p className="mt-1 text-xs text-amber-700">{note}</p> : null}
      </Card>
    </Link>
  );
}

export default async function AdminOverviewPage() {
  const overview = await adminFetch<AdminOverview>('/admin/overview');
  const gettingStarted = overview.activeRates === 0 || overview.branches === 0;

  return (
    <div className="max-w-5xl">
      <PageHeader title="Overview" description={overview.tenant.name} />

      {gettingStarted ? (
        <Card className="mb-6 border-brand-100 bg-brand-50 p-5">
          <p className="font-medium text-brand-900">Get started</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-brand-900">
            <li>
              Fill in your{' '}
              <Link href="/admin/settings/company" className="font-medium underline">
                company details
              </Link>{' '}
              and{' '}
              <Link href="/admin/settings/branches" className="font-medium underline">
                add your branch
              </Link>{' '}
              with its GSTIN.
            </li>
            <li>
              <Link href="/admin/rates/import" className="font-medium underline">
                Import your rate chart
              </Link>
              : stations are created automatically.
            </li>
            <li>
              <Link href="/admin/agents/new" className="font-medium underline">
                Add your agents
              </Link>{' '}
              and the stations they work.
            </li>
            <li>
              Try the{' '}
              <Link href="/admin/rate-lookup" className="font-medium underline">
                rate lookup
              </Link>
              .
            </li>
          </ol>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Bilties today" value={overview.biltiesToday} href="/admin/bilties" />
        <Stat label="Bilties this month" value={overview.biltiesThisMonth} href="/admin/bilties" />
        <Link href="/admin/bilties/new" className="block">
          <Card className="flex h-full items-center justify-center bg-brand-600 p-5 text-lg font-semibold text-white transition hover:bg-brand-700">
            + New bilty
          </Card>
        </Link>
        <Stat label="Active rates" value={overview.activeRates} href="/admin/rates" />
        <Stat
          label="Stations"
          value={overview.stations}
          href="/admin/stations"
          note={
            overview.stationsWithoutAgent > 0
              ? `${overview.stationsWithoutAgent} without an agent`
              : undefined
          }
        />
        <Stat label="Active agents" value={overview.activeAgents} href="/admin/agents" />
        <Stat label="Leaseholders" value={overview.leaseholders} href="/admin/leaseholders" />
        <Card className="p-5">
          <p className="text-sm text-slate-500">Active users</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900">{overview.activeUsers}</p>
        </Card>
      </div>
    </div>
  );
}
