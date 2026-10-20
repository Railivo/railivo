'use client';

import { type AccessLevel, can, type PermissionArea, type Permissions } from '@railivo/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  label: string;
  href?: string;
  milestone?: number;
  group?: string;
  /** Shown if the user has any of these (docs/PLAN.md section 9b). */
  need?: [PermissionArea, AccessLevel][];
}

/** Sections arrive milestone by milestone (docs/PLAN.md section 12). */
const NAV: NavItem[] = [
  { label: 'Overview', href: '/admin' },
  { label: 'Tasks', href: '/admin/tasks', group: 'Operations', need: [['tasks', 'VIEW']] },
  { label: 'Bilties', href: '/admin/bilties', group: 'Operations', need: [['bilties', 'VIEW']] },
  { label: 'Loads', href: '/admin/loads', group: 'Operations', need: [['loads', 'VIEW']] },
  {
    label: 'Deliveries',
    href: '/admin/deliveries',
    group: 'Operations',
    need: [['deliveries', 'VIEW']],
  },
  {
    label: 'Agent balances',
    href: '/admin/agent-balances',
    group: 'Operations',
    need: [['deliveries', 'VIEW']],
  },
  { label: 'Parties', href: '/admin/parties', group: 'Operations', need: [['parties', 'VIEW']] },
  {
    label: 'Rate lookup',
    href: '/admin/rate-lookup',
    group: 'Operations',
    need: [
      ['rates', 'VIEW'],
      ['bilties', 'EDIT'],
    ],
  },
  {
    label: 'Reports',
    href: '/admin/reports',
    group: 'Reports',
    need: [
      ['reports', 'VIEW'],
      ['deliveries', 'VIEW'],
      ['loads', 'VIEW'],
      ['audit', 'FULL'],
    ],
  },
  { label: 'Rates', href: '/admin/rates', group: 'Masters', need: [['rates', 'VIEW']] },
  { label: 'Stations', href: '/admin/stations', group: 'Masters', need: [['masters', 'VIEW']] },
  { label: 'Agents', href: '/admin/agents', group: 'Masters', need: [['masters', 'VIEW']] },
  {
    label: 'Leaseholders',
    href: '/admin/leaseholders',
    group: 'Masters',
    need: [['masters', 'VIEW']],
  },
  {
    label: 'Company',
    href: '/admin/settings/company',
    group: 'Settings',
    need: [['settings', 'VIEW']],
  },
  {
    label: 'Branches',
    href: '/admin/settings/branches',
    group: 'Settings',
    need: [['settings', 'VIEW']],
  },
  {
    label: 'Transport modes',
    href: '/admin/settings/modes',
    group: 'Settings',
    need: [['settings', 'VIEW']],
  },
  {
    label: 'Charge types',
    href: '/admin/settings/charges',
    group: 'Settings',
    need: [['settings', 'VIEW']],
  },
  { label: 'Users', href: '/admin/settings/users', group: 'Settings', need: [['users', 'VIEW']] },
  { label: 'Roles', href: '/admin/settings/roles', group: 'Settings', need: [['users', 'VIEW']] },
  { label: 'WhatsApp updates', milestone: 4, group: 'Coming next' },
  { label: 'Online booking', milestone: 6, group: 'Coming next' },
  { label: 'Pickups & Partner app', milestone: 7, group: 'Coming next' },
  { label: 'Business clients & settlements', milestone: 9, group: 'Coming next' },
];

function isActive(pathname: string, href: string) {
  return href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);
}

export function AdminNav({ permissions }: { permissions: Permissions }) {
  const pathname = usePathname();
  let lastGroup: string | undefined;
  const items = NAV.filter(
    (item) => !item.need || item.need.some(([area, level]) => can(permissions, area, level)),
  );

  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
      {items.map((item) => {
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
