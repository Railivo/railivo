import type { AccessLevel, PermissionArea, Permissions } from '@railivo/shared';
import { can } from '@railivo/shared';
import {
  BadgeIndianRupee,
  BarChart3,
  Building2,
  Calculator,
  ClipboardList,
  Contact,
  FileText,
  HandCoins,
  Handshake,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  MapPin,
  PackageCheck,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Tags,
  TrainFront,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Workflow,
} from 'lucide-react';

/**
 * The admin panel's navigation: sections on the top bar, their pages in the left dock
 * (docs/decisions/0012-design-system.md). Items are shown if the user has any of `need`.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  need?: [PermissionArea, AccessLevel][];
}

export interface NavSection {
  key: string;
  label: string;
  items: NavItem[];
}

export const SECTIONS: NavSection[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
      { label: 'Tasks', href: '/admin/tasks', icon: ListChecks, need: [['tasks', 'VIEW']] },
      {
        label: 'Task rules',
        href: '/admin/tasks/rules',
        icon: Workflow,
        need: [['tasks', 'FULL']],
      },
    ],
  },
  {
    key: 'operations',
    label: 'Operations',
    items: [
      { label: 'Bilties', href: '/admin/bilties', icon: FileText, need: [['bilties', 'VIEW']] },
      { label: 'Loads', href: '/admin/loads', icon: TrainFront, need: [['loads', 'VIEW']] },
      {
        label: 'Hub dispatches',
        href: '/admin/dispatches',
        icon: Send,
        need: [['loads', 'VIEW']],
      },
      {
        label: 'Deliveries',
        href: '/admin/deliveries',
        icon: PackageCheck,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Rate lookup',
        href: '/admin/rate-lookup',
        icon: Calculator,
        need: [
          ['rates', 'VIEW'],
          ['bilties', 'EDIT'],
        ],
      },
    ],
  },
  {
    key: 'money',
    label: 'Money',
    items: [
      {
        label: 'To Pay due',
        href: '/admin/deliveries?view=due',
        icon: BadgeIndianRupee,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Agent balances',
        href: '/admin/agent-balances',
        icon: Wallet,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Day book',
        href: '/admin/reports/day-book',
        icon: HandCoins,
        need: [['deliveries', 'VIEW']],
      },
    ],
  },
  {
    key: 'masters',
    label: 'Masters',
    items: [
      { label: 'Customers', href: '/admin/parties', icon: Contact, need: [['parties', 'VIEW']] },
      { label: 'Rates', href: '/admin/rates', icon: Tags, need: [['rates', 'VIEW']] },
      { label: 'Stations', href: '/admin/stations', icon: MapPin, need: [['masters', 'VIEW']] },
      { label: 'Agents', href: '/admin/agents', icon: Handshake, need: [['masters', 'VIEW']] },
      {
        label: 'Leaseholders',
        href: '/admin/leaseholders',
        icon: Truck,
        need: [['masters', 'VIEW']],
      },
      {
        label: 'Loading hubs',
        href: '/admin/hubs',
        icon: Warehouse,
        need: [['masters', 'VIEW']],
      },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    items: [
      {
        label: 'All reports',
        href: '/admin/reports',
        icon: BarChart3,
        need: [
          ['reports', 'VIEW'],
          ['deliveries', 'VIEW'],
          ['loads', 'VIEW'],
          ['audit', 'FULL'],
        ],
      },
      {
        label: 'Audit log',
        href: '/admin/reports/audit-log',
        icon: ClipboardList,
        need: [['audit', 'FULL']],
      },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [
      {
        label: 'Company',
        href: '/admin/settings/company',
        icon: Building2,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Branches',
        href: '/admin/settings/branches',
        icon: MapPin,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Transport modes',
        href: '/admin/settings/modes',
        icon: TrainFront,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Charge types',
        href: '/admin/settings/charges',
        icon: Settings2,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Custom fields',
        href: '/admin/settings/fields',
        icon: SlidersHorizontal,
        need: [['settings', 'VIEW']],
      },
      { label: 'Users', href: '/admin/settings/users', icon: Users, need: [['users', 'VIEW']] },
      {
        label: 'Roles',
        href: '/admin/settings/roles',
        icon: ShieldCheck,
        need: [['users', 'VIEW']],
      },
    ],
  },
];

/** Sections and items this user can use; empty sections are dropped. */
export function visibleSections(permissions: Permissions): NavSection[] {
  return SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter(
      (i) => !i.need || i.need.some(([area, level]) => can(permissions, area, level)),
    ),
  })).filter((s) => s.items.length);
}

/** How well an item matches the current page (longest href wins); -1 if not at all. */
export function matchScore(item: NavItem, pathname: string, search: string): number {
  const [path, query] = item.href.split('?');
  if (!path) return -1;
  if (query) {
    return pathname === path && search.includes(query) ? path.length + query.length + 1 : -1;
  }
  if (path === '/admin') return pathname === '/admin' ? path.length : -1;
  return pathname === path || pathname.startsWith(`${path}/`) ? path.length : -1;
}

/** The section and item for the current page. */
export function activeFor(sections: NavSection[], pathname: string, search: string) {
  let best: { section: NavSection; item: NavItem; score: number } | null = null;
  for (const section of sections) {
    for (const item of section.items) {
      const score = matchScore(item, pathname, search);
      if (score >= 0 && (!best || score > best.score)) best = { section, item, score };
    }
  }
  return best;
}
