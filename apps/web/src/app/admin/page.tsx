import { can } from '@railivo/shared';
import { ArrowUpRight, Handshake, MapPin, Plus, Tags, Truck, Users } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CountUp } from '@/components/count-up';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';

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

function greeting() {
  const hour = Number(
    new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false,
    }),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

const TONES = {
  white: 'bg-white text-ink',
  mustard: 'bg-mustard text-ink',
  rail: 'bg-rail text-white',
  ink: 'bg-ink text-white',
} as const;

function Tile({
  label,
  value,
  href,
  icon,
  tone = 'white',
  note,
  order,
}: {
  label: string;
  value: number;
  href: string;
  icon: ReactNode;
  tone?: keyof typeof TONES;
  note?: string;
  order: number;
}) {
  return (
    <Link
      href={href}
      className={`rise group flex flex-col justify-between rounded-3xl p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-float ${TONES[tone]}`}
      style={{ '--i': order } as React.CSSProperties}
    >
      <div className="flex items-start justify-between">
        <span className="grid size-10 place-items-center rounded-full bg-black/10">{icon}</span>
        <ArrowUpRight className="size-5 opacity-50 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
      </div>
      <div className="mt-6">
        <p className="text-4xl font-extrabold tracking-tight">
          <CountUp value={value} />
        </p>
        <p className="mt-1 text-sm font-medium opacity-75">{label}</p>
        {note ? <p className="mt-1 text-xs font-semibold opacity-90">{note}</p> : null}
      </div>
    </Link>
  );
}

export default async function AdminOverviewPage() {
  const [overview, { user }] = await Promise.all([
    adminFetch<AdminOverview>('/admin/overview'),
    requireAdminUser(),
  ]);
  const gettingStarted = overview.activeRates === 0 || overview.branches === 0;
  const canBook = can(user.permissions, 'bilties', 'EDIT');
  const firstName = user.name.split(/\s+/)[0];

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="animate-blur-in text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
          {greeting()}, {firstName}
        </h1>
        <p className="animate-fade mt-1.5 text-sm text-slate-500 [animation-delay:120ms]">
          {overview.tenant.name} ·{' '}
          {new Date().toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div
          className="rise relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-6 text-white shadow-float lg:col-span-2"
          style={{ '--i': 1 } as React.CSSProperties}
        >
          <div
            aria-hidden="true"
            className="absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl"
          />
          <p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            Bookings
          </p>
          <div className="mt-6 flex flex-wrap items-end gap-x-10 gap-y-4">
            <div>
              <p className="text-6xl font-extrabold tracking-tight">
                <CountUp value={overview.biltiesToday} />
              </p>
              <p className="mt-1 text-sm text-white/80">bilties today</p>
            </div>
            <div>
              <p className="text-3xl font-bold tracking-tight">
                <CountUp value={overview.biltiesThisMonth} />
              </p>
              <p className="mt-1 text-sm text-white/80">this month</p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {canBook ? (
              <Link
                href="/admin/bilties/new"
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:bg-white/90"
              >
                <Plus className="size-4" strokeWidth={2.5} /> New bilty
              </Link>
            ) : null}
            <Link
              href="/admin/bilties"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/25"
            >
              All bilties
            </Link>
          </div>
        </div>

        <Tile
          label="Active rates"
          value={overview.activeRates}
          href="/admin/rates"
          icon={<Tags className="size-5" />}
          tone="mustard"
          order={2}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Stations"
          value={overview.stations}
          href="/admin/stations"
          icon={<MapPin className="size-5" />}
          note={
            overview.stationsWithoutAgent
              ? `${overview.stationsWithoutAgent} without an agent`
              : undefined
          }
          order={3}
        />
        <Tile
          label="Active agents"
          value={overview.activeAgents}
          href="/admin/agents"
          icon={<Handshake className="size-5" />}
          tone="rail"
          order={4}
        />
        <Tile
          label="Leaseholders"
          value={overview.leaseholders}
          href="/admin/leaseholders"
          icon={<Truck className="size-5" />}
          order={5}
        />
        <Tile
          label="Active users"
          value={overview.activeUsers}
          href="/admin/settings/users"
          icon={<Users className="size-5" />}
          tone="ink"
          order={6}
        />
      </div>

      {gettingStarted ? (
        <Card className="p-6" order={7}>
          <p className="font-bold text-ink">Get started</p>
          <ol className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            {[
              ['Company details and your branch with its GSTIN', '/admin/settings/company'],
              ['Import your rate chart: stations are created automatically', '/admin/rates/import'],
              ['Add your agents and the stations they work', '/admin/agents/new'],
              ['Try the rate lookup', '/admin/rate-lookup'],
            ].map(([text, href], i) => (
              <li key={href}>
                <Link
                  href={href as string}
                  className="flex items-center gap-3 rounded-2xl bg-canvas p-3 transition hover:bg-brand-50"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  {text}
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
    </div>
  );
}
