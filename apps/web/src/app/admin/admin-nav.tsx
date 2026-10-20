'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Sections arrive milestone by milestone (docs/PLAN.md section 12). */
const NAV: { label: string; href?: string; milestone?: number; group?: string }[] = [
  { label: 'Overview', href: '/admin' },
  { label: 'Tasks', href: '/admin/tasks', group: 'Operations' },
  { label: 'Bilties', href: '/admin/bilties', group: 'Operations' },
  { label: 'Loads', href: '/admin/loads', group: 'Operations' },
  { label: 'Parties', href: '/admin/parties', group: 'Operations' },
  { label: 'Rate lookup', href: '/admin/rate-lookup', group: 'Operations' },
  { label: 'Rates', href: '/admin/rates', group: 'Masters' },
  { label: 'Stations', href: '/admin/stations', group: 'Masters' },
  { label: 'Agents', href: '/admin/agents', group: 'Masters' },
  { label: 'Leaseholders', href: '/admin/leaseholders', group: 'Masters' },
  { label: 'Company', href: '/admin/settings/company', group: 'Settings' },
  { label: 'Branches', href: '/admin/settings/branches', group: 'Settings' },
  { label: 'Transport modes', href: '/admin/settings/modes', group: 'Settings' },
  { label: 'Charge types', href: '/admin/settings/charges', group: 'Settings' },
  { label: 'Users', href: '/admin/settings/users', group: 'Settings' },
  { label: 'Deliveries & To Pay', milestone: 3, group: 'Coming next' },
  { label: 'WhatsApp updates', milestone: 4, group: 'Coming next' },
  { label: 'Online booking', milestone: 6, group: 'Coming next' },
  { label: 'Pickups & Partner app', milestone: 7, group: 'Coming next' },
  { label: 'Business clients & settlements', milestone: 9, group: 'Coming next' },
];

function isActive(pathname: string, href: string) {
  return href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);
}

export function AdminNav() {
  const pathname = usePathname();
  let lastGroup: string | undefined;

  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
      {NAV.map((item) => {
        const heading =
          item.group && item.group !== lastGroup ? (
            <p className="hidden px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 md:block">
              {item.group}
            </p>
          ) : null;
        lastGroup = item.group;

        if (!item.href) {
          return (
            <div key={item.label} className="contents">
              {heading}
              <span
                className="flex items-center justify-between gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm text-slate-400"
                title={`Arrives in milestone ${item.milestone}`}
              >
                {item.label}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                  M{item.milestone}
                </span>
              </span>
            </div>
          );
        }

        const active = isActive(pathname, item.href);
        return (
          <div key={item.label} className="contents">
            {heading}
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium ${
                active ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
