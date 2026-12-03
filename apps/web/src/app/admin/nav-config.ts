import type { AccessLevel, PermissionArea, Permissions, PlanFeature } from '@railivo/shared';
import { can } from '@railivo/shared';
import {
  BadgeCheck,
  BadgeIndianRupee,
  BarChart3,
  BookOpen,
  BookText,
  Building2,
  Calculator,
  CalendarRange,
  ClipboardList,
  ClipboardPenLine,
  Contact,
  FileDown,
  FilePenLine,
  FilePlus2,
  FileText,
  HandCoins,
  Handshake,
  Images,
  Inbox,
  Landmark,
  LayoutDashboard,
  LayoutList,
  ListChecks,
  type LucideIcon,
  MapPin,
  MessageSquare,
  PackageCheck,
  Percent,
  PieChart,
  Printer,
  Receipt,
  ReceiptText,
  Scale,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sticker,
  Tags,
  TrainFront,
  TriangleAlert,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Workflow,
  Zap,
} from 'lucide-react';

/**
 * The admin panel's navigation: sections on the top bar, their pages in the left dock
 * (docs/decisions/0012-design-system.md). Items are shown if the user has any of `need`.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** One line saying what the page is for, shown on hover. */
  hint?: string;
  need?: [PermissionArea, AccessLevel][];
  /** Only for the platform's super admins (decision 0072). */
  platformOnly?: boolean;
  /** Hidden when the company's plan doesn't include it (decision 0075). */
  feature?: PlanFeature;
}

export interface NavSection {
  key: string;
  label: string;
  items: NavItem[];
  /** The whole section is part of a plan feature (decision 0075). */
  feature?: PlanFeature;
}

export const SECTIONS: NavSection[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      {
        label: 'Dashboard',
        hint: "Today's bookings, money due, loads moving and your tasks at a glance",
        href: '/admin',
        icon: LayoutDashboard,
      },
      {
        label: 'Tasks',
        hint: 'Work to do: tasks given to you and ones Railivo creates automatically',
        href: '/admin/tasks',
        icon: ListChecks,
        need: [['tasks', 'VIEW']],
      },
      {
        label: 'Approvals',
        hint: 'Bilties waiting for a manager’s yes or no, e.g. priced below the floor',
        href: '/admin/approvals',
        icon: BadgeCheck,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Task rules',
        hint: 'Decide which situations create automatic tasks, for whom and how soon',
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
      {
        label: 'Bilties',
        hint: 'Every bilty (LR): create, search, print and follow each shipment',
        href: '/admin/bilties',
        icon: FileText,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Requirements',
        hint: 'Every request to move goods lands here first: assign it to a leaseholder or agent, then book it',
        href: '/admin/requirements',
        icon: Inbox,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Claims',
        hint: 'Damage, shortage or loss reported by customers or the office: look into each and settle or reject it',
        href: '/admin/claims',
        icon: ShieldAlert,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Exceptions',
        hint: 'Bilties stuck or with a problem: failed delivery attempts, on hold, returning, damaged or lost',
        href: '/admin/exceptions',
        icon: TriangleAlert,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Quick bilty',
        hint: 'Counter booking for a returning customer: type their mobile or GSTIN, check packages and weight, Enter prints',
        href: '/admin/bilties/new/quick',
        icon: Zap,
        need: [['bilties', 'EDIT']],
      },
      {
        label: 'Quotations',
        hint: 'Rates offered to a customer; an accepted quotation becomes bilties at the agreed rate',
        href: '/admin/quotations',
        icon: ClipboardPenLine,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Loads',
        hint: 'Bilties grouped on a train: loading, train number, transit and arrival',
        href: '/admin/loads',
        icon: TrainFront,
        need: [['loads', 'VIEW']],
      },
      {
        label: 'Hub dispatches',
        hint: 'Bilties sent by road to a loading hub (e.g. Ahmedabad) until they are on a train',
        href: '/admin/dispatches',
        icon: Send,
        need: [['loads', 'VIEW']],
      },
      {
        label: 'Lease space',
        hint: 'Weight booked on each train lease by day, against its capacity, so you see which leases have room',
        href: '/admin/loads/lease-space',
        icon: CalendarRange,
        need: [['loads', 'VIEW']],
      },
      {
        label: 'Photos',
        hint: 'Every parcel, loading and delivery photo, newest first, by bilty, load, date and type',
        href: '/admin/photos',
        icon: Images,
        need: [['bilties', 'VIEW']],
      },
      {
        label: 'Deliveries',
        hint: 'Parcels at the destination: ready, out for delivery, delivered',
        href: '/admin/deliveries',
        icon: PackageCheck,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Rate lookup',
        hint: 'Find the rate and freight between two stations before booking',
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
        hint: 'To Pay bilties with money still to collect',
        href: '/admin/deliveries?view=due',
        icon: BadgeIndianRupee,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Bills',
        hint: 'GST bills to customers for one or more bilties (TBB, Paid or To Pay), payments and what is overdue',
        href: '/admin/invoices',
        icon: ReceiptText,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Notes',
        hint: 'Credit and debit notes: corrections to what a customer owes on a bilty, with GST',
        href: '/admin/notes',
        icon: FilePenLine,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Agent balances',
        hint: 'To Pay money agents collected and still have to send',
        href: '/admin/agent-balances',
        icon: Wallet,
        need: [['deliveries', 'VIEW']],
      },
      {
        label: 'Wallets',
        hint: 'Money agents and customers keep with you, and the credit you allow them',
        href: '/admin/wallets',
        icon: Wallet,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'Commissions',
        hint: 'Commission agents and staff earned on delivered bilties: what is owed, and paying it',
        href: '/admin/commissions',
        icon: BadgeIndianRupee,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'Loading agents',
        hint: 'Charges from loading agents at hubs: approve, statements and payments to them',
        href: '/admin/loading-agents',
        icon: Receipt,
        need: [['loadingPayments', 'VIEW']],
      },
      {
        label: 'Day book',
        hint: 'All money received in a day, by payment mode',
        href: '/admin/reports/day-book',
        icon: HandCoins,
        need: [['deliveries', 'VIEW']],
      },
    ],
  },
  {
    key: 'accounts',
    feature: 'accounts',
    label: 'Accounts',
    items: [
      {
        label: 'Day book',
        hint: 'Every voucher by date: receipts, payments, expenses, journals',
        href: '/admin/accounts',
        icon: BookOpen,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'New voucher',
        hint: 'Record money received or paid, an expense, cash to bank, or a journal',
        href: '/admin/accounts/new',
        icon: FilePlus2,
        need: [['accounts', 'EDIT']],
      },
      {
        label: 'Cash and bank',
        hint: 'Cash in hand and each bank account, with their books',
        href: '/admin/accounts/cash-bank',
        icon: Landmark,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'Ledgers',
        hint: 'All ledgers with balances; open one for its statement',
        href: '/admin/accounts/ledgers',
        icon: BookText,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'Trial balance',
        hint: 'Every ledger’s balance on a date; debits and credits must match',
        href: '/admin/accounts/trial-balance',
        icon: Scale,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'Expenses',
        hint: 'What was spent on each expense head in a period',
        href: '/admin/accounts/expenses',
        icon: PieChart,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'TDS register',
        hint: 'TDS customers deducted when paying, to match with Form 26AS',
        href: '/admin/accounts/tds',
        icon: Percent,
        need: [['accounts', 'VIEW']],
      },
      {
        label: 'Tally export',
        hint: 'Ledgers and vouchers as Tally files for your CA',
        href: '/admin/accounts/tally',
        icon: FileDown,
        need: [['accounts', 'FULL']],
      },
    ],
  },
  {
    key: 'masters',
    label: 'Masters',
    items: [
      {
        label: 'Customers',
        hint: 'Consignors, consignees and credit (TBB) customers',
        href: '/admin/parties',
        icon: Contact,
        need: [['parties', 'VIEW']],
      },
      {
        label: 'Rates',
        hint: 'Per-kg rates between stations, used to fill in freight on bilties',
        href: '/admin/rates',
        icon: Tags,
        need: [['rates', 'VIEW']],
      },
      {
        label: 'Stations',
        hint: 'Railway stations you book from and to',
        href: '/admin/stations',
        icon: MapPin,
        need: [['masters', 'VIEW']],
      },
      {
        label: 'Agents',
        hint: 'People who handle parcels at stations, and their logins',
        href: '/admin/agents',
        icon: Handshake,
        need: [['masters', 'VIEW']],
      },
      {
        label: 'Leaseholders',
        hint: 'Who holds train leases, and their lease details',
        href: '/admin/leaseholders',
        icon: Truck,
        need: [['masters', 'VIEW']],
      },
      {
        label: 'Loading hubs',
        hint: 'Places where a loading agent loads bilties sent from other stations',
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
        hint: 'Every report, with Excel and CSV download',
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
        hint: 'Who did what and when, for checking changes',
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
        hint: 'Company name, GSTIN details, bank, bilty numbering and print copies',
        href: '/admin/settings/company',
        icon: Building2,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Branches',
        hint: 'Your offices and their GSTINs; each has its own bilty numbers',
        href: '/admin/settings/branches',
        icon: MapPin,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Transport modes',
        hint: 'Rail, road and air: switch on, codes and GST rate',
        href: '/admin/settings/modes',
        icon: TrainFront,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Charge types',
        hint: 'Extra charges on bilties, e.g. hamali, packing, docket',
        href: '/admin/settings/charges',
        icon: Settings2,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Commissions',
        hint: 'What agents and staff earn on each delivered bilty: percent of freight, per kg, per package or per bilty',
        href: '/admin/settings/commissions',
        icon: Percent,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Stickers',
        hint: 'Design what is printed on marking stickers: your text, destination, agent, package counts',
        href: '/admin/settings/stickers',
        icon: Sticker,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Notifications',
        feature: 'notifications',
        hint: 'WhatsApp and SMS messages to consignors and consignees at each step: on or off, who gets which, and the wording',
        href: '/admin/settings/notifications',
        icon: MessageSquare,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Print designer',
        feature: 'customisation',
        hint: 'How your bilty and load manifest print: sections, headings, what to leave off, a note, copies per sheet',
        href: '/admin/settings/print',
        icon: Printer,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Custom fields',
        feature: 'customisation',
        hint: 'Add your own fields to bilties and other records',
        href: '/admin/settings/fields',
        icon: SlidersHorizontal,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Form layout',
        feature: 'customisation',
        hint: 'Shape the bilty form: section order and names, hide or require optional fields, and what a new bilty starts with',
        href: '/admin/settings/forms',
        icon: LayoutList,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Workflow',
        feature: 'customisation',
        hint: 'What each bilty step needs (e.g. the PWB number before loading), checklists, who may do it, and your own sub-steps',
        href: '/admin/settings/workflow',
        icon: Workflow,
        need: [['settings', 'VIEW']],
      },
      {
        label: 'Users',
        hint: 'Office and agent logins: add people, reset passwords, limit branches',
        href: '/admin/settings/users',
        icon: Users,
        need: [['users', 'VIEW']],
      },
      {
        label: 'Roles',
        hint: 'What each kind of user can see and do',
        href: '/admin/settings/roles',
        icon: ShieldCheck,
        need: [['users', 'VIEW']],
      },
      {
        label: 'Plan',
        hint: 'Your Railivo plan, what it includes, and this month’s use',
        href: '/admin/settings/billing',
        icon: BadgeIndianRupee,
        need: [['settings', 'VIEW']],
      },
    ],
  },
  {
    key: 'platform',
    label: 'Platform',
    items: [
      {
        label: 'Companies',
        hint: 'Every company using Railivo: plan, status, logins, branches and bilties this month',
        href: '/admin/platform',
        icon: Building2,
        platformOnly: true,
      },
      {
        label: 'Sign-ups',
        hint: 'Companies asking to use Railivo: approve to start their trial, or reject with a reason',
        href: '/admin/platform/signups',
        icon: Inbox,
        platformOnly: true,
      },
      {
        label: 'Plans',
        hint: 'The plans companies subscribe to: price, bilties included, limits and features',
        href: '/admin/platform/plans',
        icon: Tags,
        platformOnly: true,
      },
    ],
  },
];

/** Sections and items this user can use; empty sections are dropped. */
export function visibleSections(
  permissions: Permissions,
  platform = false,
  /** The company's plan features; null means no plan, so everything. */
  features: readonly PlanFeature[] | null = null,
): NavSection[] {
  const has = (f?: PlanFeature) => !f || !features || features.includes(f);
  return SECTIONS.filter((s) => has(s.feature))
    .map((s) => ({
      ...s,
      items: s.items.filter(
        (i) =>
          (platform || !i.platformOnly) &&
          has(i.feature) &&
          (!i.need || i.need.some(([area, level]) => can(permissions, area, level))),
      ),
    }))
    .filter((s) => s.items.length);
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
