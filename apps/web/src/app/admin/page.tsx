import { can, type DashboardData, formatInr } from '@railivo/shared';
import {
  ArrowUpRight,
  BadgeIndianRupee,
  CalendarClock,
  Globe,
  Handshake,
  Inbox,
  MapPin,
  PackageCheck,
  Plus,
  Tags,
  TrainFront,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { AreaChart, compactInr } from '@/components/area-chart';
import { CountUp } from '@/components/count-up';
import { Tilt } from '@/components/motion';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import { count } from '@/lib/text';

interface AdminOverview {
  tenant: { id: string; name: string; slug: string };
  activeUsers: number;
  stations: number;
  stationsWithoutAgent: number;
  activeAgents: number;
  activeRates: number;
  leaseholders: number;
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

const order = (i: number) => ({ '--i': i }) as CSSProperties;

function Tile({
  label,
  value,
  kind = 'number',
  href,
  icon,
  tone = 'white',
  note,
  i,
}: {
  label: string;
  value: number;
  kind?: 'number' | 'inr';
  href: string;
  icon: ReactNode;
  tone?: keyof typeof TONES;
  note?: string;
  i: number;
}) {
  return (
    <Tilt className="rounded-3xl">
      <Link
        href={href}
        className={`rise group flex h-full flex-col justify-between rounded-3xl p-5 shadow-soft transition-shadow hover:shadow-float ${TONES[tone]}`}
        style={order(i)}
      >
        <div className="flex items-start justify-between">
          <span className="grid size-10 place-items-center rounded-full bg-black/10">{icon}</span>
          <ArrowUpRight className="size-5 opacity-50 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
        </div>
        <div className="mt-5">
          <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            <CountUp value={value} kind={kind} />
          </p>
          <p className="mt-1 text-sm font-medium opacity-75">{label}</p>
          {note ? <p className="mt-1 text-xs font-semibold opacity-90">{note}</p> : null}
        </div>
      </Link>
    </Tilt>
  );
}

export default async function DashboardPage() {
  const [d, overview, { user }] = await Promise.all([
    adminFetch<DashboardData>('/dashboard'),
    adminFetch<AdminOverview>('/admin/overview'),
    requireAdminUser(),
  ]);
  const canBook = can(user.permissions, 'bilties', 'EDIT');
  const firstName = user.name.split(/\s+/)[0];
  const gettingStarted = overview.activeRates === 0 || overview.branches === 0;
  const b = d.bookings;

  return (
    <div className="max-w-7xl space-y-5">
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
        {b ? (
          <div
            className="rise relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-6 text-white shadow-float lg:col-span-2"
            style={order(1)}
          >
            <div
              aria-hidden="true"
              className="absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl"
            />
            <p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              Bookings
            </p>
            <div className="mt-5 flex flex-wrap items-end gap-x-10 gap-y-4">
              <div>
                <p className="text-6xl font-extrabold tracking-tight">
                  <CountUp value={b.today.bilties} />
                </p>
                <p className="mt-1 text-sm text-white/80">
                  bilties today · {compactInr(b.today.valuePaise)}
                </p>
              </div>
              <div>
                <p className="text-3xl font-bold tracking-tight">
                  <CountUp value={b.month.bilties} />
                </p>
                <p className="mt-1 text-sm text-white/80">
                  this month · {compactInr(b.month.valuePaise)}
                </p>
              </div>
              {b.byMode.length ? (
                <div className="flex gap-2">
                  {b.byMode.map((m) => (
                    <span
                      key={m.mode}
                      className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold"
                    >
                      {m.mode} {m.bilties}
                    </span>
                  ))}
                </div>
              ) : null}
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
        ) : null}

        {d.tasks ? (
          <Card className="flex flex-col p-5" order={2}>
            <div className="flex items-center justify-between">
              <p className="font-bold text-ink">My tasks</p>
              <Link
                href="/admin/tasks"
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                See all
              </Link>
            </div>
            <div className="mt-3 flex gap-2 text-xs font-semibold">
              <span className="rounded-full bg-canvas px-3 py-1">{d.tasks.open} open</span>
              {d.tasks.overdue ? (
                <span className="rounded-full bg-brand-50 px-3 py-1 text-brand-700">
                  {d.tasks.overdue} overdue
                </span>
              ) : null}
              {d.tasks.dueToday ? (
                <span className="rounded-full bg-mustard-soft px-3 py-1">
                  {d.tasks.dueToday} due today
                </span>
              ) : null}
            </div>
            <ul className="mt-3 flex-1 space-y-2">
              {d.tasks.top.length === 0 ? (
                <li className="text-sm text-slate-500">All clear.</li>
              ) : (
                d.tasks.top.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={t.link?.href ?? '/admin/tasks'}
                      className="flex items-start gap-2 rounded-2xl p-2 text-sm transition hover:bg-canvas"
                    >
                      <CalendarClock
                        className={`mt-0.5 size-4 shrink-0 ${t.overdue ? 'text-brand-600' : 'text-slate-400'}`}
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{t.title}</span>
                        {t.dueAt ? (
                          <span
                            className={`text-xs ${t.overdue ? 'font-semibold text-brand-700' : 'text-slate-500'}`}
                          >
                            {t.overdue ? 'Overdue · ' : 'Due '}
                            {new Date(t.dueAt).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              day: 'numeric',
                              month: 'short',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </Card>
        ) : null}
      </div>

      {d.operations || d.money ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {d.operations ? (
            <>
              <Tile
                label="Loads on the move"
                value={d.operations.loadsMoving}
                href="/admin/loads"
                icon={<TrainFront className="size-5" />}
                tone="ink"
                note={`${d.operations.inTransitBilties} bilties on trains`}
                i={3}
              />
              <Tile
                label="Waiting for delivery"
                value={d.operations.awaitingDelivery}
                href="/admin/deliveries"
                icon={<PackageCheck className="size-5" />}
                tone="mustard"
                note={`${d.operations.deliveredToday} delivered today`}
                i={4}
              />
            </>
          ) : null}
          {d.money ? (
            <>
              <Tile
                label="To Pay due"
                value={d.money.toPayDuePaise}
                kind="inr"
                href="/admin/deliveries?view=due"
                icon={<BadgeIndianRupee className="size-5" />}
                tone="rail"
                note={`${formatInr(d.money.collectedTodayPaise)} received today`}
                i={5}
              />
              <Tile
                label="Agents still to send"
                value={d.money.agentsOwePaise}
                kind="inr"
                href="/admin/agent-balances"
                icon={<Wallet className="size-5" />}
                i={6}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {d.requests ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Requests waiting"
            value={d.requests.waiting}
            href="/admin/requirements?status=NEW"
            icon={<Inbox className="size-5" />}
            tone={d.requests.waiting ? 'mustard' : 'white'}
            note={
              d.requests.unanswered
                ? `${d.requests.unanswered} not answered by leaseholders or agents`
                : 'Give each to a leaseholder or agent'
            }
            i={7}
          />
          <Tile
            label="Requests booked, 30 days"
            value={d.requests.last30.booked}
            href="/admin/requirements?status=BOOKED"
            icon={<Globe className="size-5" />}
            note={`of ${d.requests.last30.total} requests, ${d.requests.last30.online} online`}
            i={8}
          />
        </div>
      ) : null}

      {b ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2" order={7}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-bold text-ink">Bookings, last 30 days</p>
              <p className="text-sm text-slate-500">
                {count(
                  b.daily.reduce((s, x) => s + x.bilties, 0),
                  'bilty',
                  'bilties',
                )}{' '}
                · {compactInr(b.daily.reduce((s, x) => s + x.valuePaise, 0))}
              </p>
            </div>
            <div className="mt-3">
              <AreaChart
                label="Bilties booked per day for the last 30 days"
                points={b.daily.map((x) => ({
                  x: x.date,
                  y: x.bilties,
                  tip: `${new Date(`${x.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: ${x.bilties} bilties, ${formatInr(x.valuePaise)}`,
                }))}
                formatValue={(n) => count(n, 'bilty', 'bilties')}
              />
            </div>
          </Card>
          <Card className="p-5" order={8}>
            <p className="font-bold text-ink">Top routes this month</p>
            {b.topRoutes.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No bookings yet this month.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {b.topRoutes.map((r) => {
                  const pct = Math.round((r.bilties / (b.topRoutes[0]?.bilties || 1)) * 100);
                  return (
                    <li key={r.route}>
                      <div className="flex justify-between text-sm">
                        <span className="font-mono font-semibold text-ink">{r.route}</span>
                        <span className="text-slate-500">
                          {r.bilties} · {compactInr(r.valuePaise)}
                        </span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-canvas">
                        <div
                          className="h-2 rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      ) : null}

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
          i={9}
        />
        <Tile
          label="Active agents"
          value={overview.activeAgents}
          href="/admin/agents"
          icon={<Handshake className="size-5" />}
          i={10}
        />
        <Tile
          label="Active rates"
          value={overview.activeRates}
          href="/admin/rates"
          icon={<Tags className="size-5" />}
          i={11}
        />
        <Tile
          label="Active users"
          value={overview.activeUsers}
          href="/admin/settings/users"
          icon={<Users className="size-5" />}
          i={12}
        />
      </div>

      {gettingStarted ? (
        <Card className="p-6" order={13}>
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
