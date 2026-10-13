import { ROLE_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminUser } from '@/lib/session';
import { logoutAction } from './actions';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Railivo Admin' } };

/** Sections arrive milestone by milestone (docs/PLAN.md section 12). */
const NAV = [
  { label: 'Overview', href: '/admin', milestone: null },
  { label: 'Masters & serviceability', href: null, milestone: 1 },
  { label: 'Bookings', href: null, milestone: 2 },
  { label: 'Pickups & warehouses', href: null, milestone: 3 },
  { label: 'Loads & rail movement', href: null, milestone: 4 },
  { label: 'Deliveries & exceptions', href: null, milestone: 5 },
  { label: 'Business clients', href: null, milestone: 8 },
  { label: 'Settlements', href: null, milestone: 9 },
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdminUser();

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-5 py-4 md:block">
          <Link href="/admin" className="text-xl font-bold text-brand-900">
            Railivo
          </Link>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400 md:mt-1">
            Admin
          </p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
          {NAV.map((item) =>
            item.href ? (
              <Link
                key={item.label}
                href={item.href}
                className="whitespace-nowrap rounded-md bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700"
              >
                {item.label}
              </Link>
            ) : (
              <span
                key={item.label}
                className="flex items-center justify-between gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm text-slate-400"
                title={`Arrives in milestone ${item.milestone}`}
              >
                {item.label}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                  M{item.milestone}
                </span>
              </span>
            ),
          )}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-slate-200 bg-white px-5 py-3">
          <div className="text-right">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500">
              {user.roles.map((role) => ROLE_LABELS[role]).join(', ')}
            </p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Log out
            </button>
          </form>
        </header>

        <main className="flex-1 px-5 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
