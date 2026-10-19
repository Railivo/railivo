import type { LoadListItem, OpsTasks } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime, formatDay } from '@/lib/dates';
import { count } from '@/lib/text';

export const metadata: Metadata = { title: 'Tasks' };

function TaskList({
  title,
  hint,
  items,
}: {
  title: string;
  hint: string;
  items: { key: string; href: string; label: string; detail: ReactNode }[];
}) {
  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold text-slate-900">{title}</h2>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            items.length ? 'bg-amber-100 text-amber-900' : 'bg-green-50 text-green-700'
          }`}
        >
          {items.length || 'None'}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-500">{hint}</p>
      {items.length ? (
        <ul className="mt-3 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.key} className="flex flex-wrap justify-between gap-x-4 py-2 text-sm">
              <Link
                href={item.href}
                className="font-mono text-xs font-semibold text-brand-700 hover:underline"
              >
                {item.label}
              </Link>
              <span className="text-slate-600">{item.detail}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function loadItem(l: LoadListItem) {
  return {
    key: l.id,
    href: `/admin/loads/${l.id}`,
    label: l.number,
    detail: `${l.originCode} → ${l.destinationCode ?? 'several'} · ${count(l.bilties, 'bilty', 'bilties')}`,
  };
}

export default async function TasksPage() {
  const tasks = await adminFetch<OpsTasks>('/tasks');

  return (
    <div className="max-w-5xl">
      <PageHeader title="Tasks" description="What needs doing now across loads and bilties." />
      <div className="grid gap-4 lg:grid-cols-2">
        <TaskList
          title="Enter train number"
          hint="Loaded, but the train number isn't in yet. It's needed for tracking and before transit."
          items={tasks.needsTrainNumber.map(loadItem)}
        />
        <TaskList
          title="Update e-way bills"
          hint="Bilties on loaded trains whose e-way bill transport details haven't been updated."
          items={tasks.ewayPending.map((b) => ({
            key: b.id,
            href: b.loadId ? `/admin/loads/${b.loadId}` : `/admin/bilties/${b.id}`,
            label: b.number,
            detail: `${b.ewayBillNumber} · ${b.loadNumber}`,
          }))}
        />
        <TaskList
          title="Arrived, not received"
          hint="The train has arrived; the destination agent hasn't confirmed receiving these."
          items={tasks.arrivedNotReceived.map((b) => ({
            key: b.id,
            href: `/admin/bilties/${b.id}`,
            label: b.number,
            detail: `${b.destination} · arrived ${formatDateTime(b.arrivedAt)}`,
          }))}
        />
        <TaskList
          title="Waiting for a load"
          hint="Rail bilties issued over a day ago that aren't on a load yet."
          items={tasks.waitingForLoad.map((b) => ({
            key: b.id,
            href: `/admin/bilties/${b.id}`,
            label: b.number,
            detail: `${b.destination} · ${formatDay(b.biltyDate)}`,
          }))}
        />
        <TaskList
          title="Loads still being prepared"
          hint="Open for over a day without being marked loaded."
          items={tasks.staleOpenLoads.map(loadItem)}
        />
      </div>
    </div>
  );
}
