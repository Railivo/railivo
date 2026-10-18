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
  const gettingStarted = overview.activeRates === 0;

  return (
    <div className="max-w-5xl">
      <PageHeader title="Overview" description={overview.tenant.name} />

      {gettingStarted ? (
        <Card className="mb-6 border-brand-100 bg-brand-50 p-5">
          <p className="font-medium text-brand-900">Get started</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-brand-900">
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
          <p className="text-sm text-slate-500">Bilties</p>
          <p className="mt-2 text-sm text-slate-400">Available from milestone 2</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-slate-500">Active users</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900">{overview.activeUsers}</p>
        </Card>
      </div>
    </div>
  );
}
