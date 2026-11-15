import type { AccessLevel, PermissionArea } from './permissions';

/** Every report (docs/PLAN.md section 9c): what it is called, its filters and who may see it. */

export const REPORT_FILTERS = [
  'dateRange',
  'branch',
  'mode',
  'station',
  'party',
  'agent',
  'groupBy',
  'side',
] as const;
export type ReportFilter = (typeof REPORT_FILTERS)[number];

export const REPORT_GROUPS = [
  'Bookings',
  'Money',
  'GST',
  'Operations',
  'Hubs',
  'Agents and leaseholders',
  'Margin',
  'Control',
] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

export interface ReportDefinition {
  key: string;
  group: ReportGroup;
  title: string;
  description: string;
  filters: ReportFilter[];
  /** Choices for the groupBy / side filters. */
  groupByOptions?: { value: string; label: string }[];
  sideOptions?: { value: string; label: string }[];
  /** Needed to see the report (export also needs reports:FULL). */
  permission: [PermissionArea, AccessLevel];
  /** The report needs this filter set before it runs (e.g. a party for a ledger). */
  requires?: ReportFilter;
}

const R = (
  d: Omit<ReportDefinition, 'permission'> & { permission?: ReportDefinition['permission'] },
) => ({ permission: ['reports', 'VIEW'], ...d }) as ReportDefinition;

export const REPORTS: readonly ReportDefinition[] = [
  R({
    key: 'bilty-register',
    group: 'Bookings',
    title: 'Bilty register',
    description: 'Every bilty in the period with parties, weight, charges and tax.',
    filters: ['dateRange', 'branch', 'mode', 'station', 'party'],
  }),
  R({
    key: 'bookings-summary',
    group: 'Bookings',
    title: 'Bookings summary',
    description: 'Bilties, weight and value by day, month, branch or mode.',
    filters: ['dateRange', 'branch', 'mode', 'groupBy'],
    groupByOptions: [
      { value: 'day', label: 'Day' },
      { value: 'month', label: 'Month' },
      { value: 'branch', label: 'Branch' },
      { value: 'mode', label: 'Mode' },
      { value: 'paymentType', label: 'Payment type' },
    ],
  }),
  R({
    key: 'routes',
    group: 'Bookings',
    title: 'Bookings by route',
    description: 'Bilties, weight and value for each origin → destination.',
    filters: ['dateRange', 'branch', 'mode'],
  }),
  R({
    key: 'parties',
    group: 'Bookings',
    title: 'Business by party',
    description: 'Bilties and value per consignor, consignee or billing party.',
    filters: ['dateRange', 'branch', 'mode', 'side'],
    sideOptions: [
      { value: 'billTo', label: 'Billing party' },
      { value: 'consignor', label: 'Consignor' },
      { value: 'consignee', label: 'Consignee' },
    ],
  }),
  R({
    key: 'cancelled',
    group: 'Bookings',
    title: 'Cancelled bilties',
    description: 'Bilties cancelled in the period, with the reason.',
    filters: ['dateRange', 'branch', 'mode'],
  }),
  R({
    key: 'charges',
    group: 'Bookings',
    title: 'Charges breakdown',
    description: 'Extra charges (hamali, packing, docket…) billed in the period.',
    filters: ['dateRange', 'branch', 'mode'],
  }),
  R({
    key: 'day-book',
    group: 'Money',
    title: 'Day book',
    description: 'All money received: payments on bilties and money from agents, by mode.',
    filters: ['dateRange', 'branch'],
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'to-pay-outstanding',
    group: 'Money',
    title: 'To Pay outstanding',
    description: 'To Pay bilties with money still to collect, oldest first.',
    filters: ['branch', 'station', 'agent'],
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'agent-collections',
    group: 'Money',
    title: 'Collections by agent',
    description: 'To Pay collected by agents, their service charges and what they have sent.',
    filters: ['dateRange', 'agent'],
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'agent-balances',
    group: 'Money',
    title: 'Agent balances',
    description: 'What each agent has collected, sent, and still owes.',
    filters: [],
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'tbb-outstanding',
    group: 'Money',
    title: 'TBB outstanding (ageing)',
    description: 'To-be-billed amounts not yet received, by party and age.',
    filters: ['branch', 'party'],
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'party-ledger',
    group: 'Money',
    title: 'Party ledger',
    description: 'Bilties billed to a party and payments received, with a running balance.',
    filters: ['dateRange', 'party'],
    requires: 'party',
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'gst-register',
    group: 'GST',
    title: 'GST sales register',
    description: 'One line per bilty for GSTR-1: B2B (with GSTIN) and B2C, tax by type.',
    filters: ['dateRange', 'branch', 'mode'],
  }),
  R({
    key: 'gst-summary',
    group: 'GST',
    title: 'GST summary',
    description: 'Taxable value and tax by rate, place of supply and SAC code.',
    filters: ['dateRange', 'branch', 'groupBy'],
    groupByOptions: [
      { value: 'state', label: 'Rate and place of supply' },
      { value: 'sac', label: 'SAC code' },
    ],
  }),
  R({
    key: 'load-register',
    group: 'Operations',
    title: 'Load register',
    description: 'Loads in the period with train, leaseholder, bilties, weight and MR.',
    filters: ['dateRange', 'branch', 'station'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'in-transit',
    group: 'Operations',
    title: 'In transit',
    description: 'Bilties on loads that have not been received at the destination.',
    filters: ['branch', 'station'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'sent-to-hubs',
    group: 'Hubs',
    title: 'Sent to hubs',
    description:
      'Bilties on the way to a loading hub or waiting there for a train, with how long they have waited.',
    filters: ['branch'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'loading-charges',
    group: 'Hubs',
    title: 'Loading charges',
    description:
      'What loading agents charged in the period, by agent and type, with approval and payment.',
    filters: ['dateRange', 'agent'],
    permission: ['loadingPayments', 'VIEW'],
  }),
  R({
    key: 'deliveries-pending',
    group: 'Operations',
    title: 'Deliveries pending (ageing)',
    description: 'Bilties at destination stations not yet delivered, by days waiting.',
    filters: ['branch', 'station'],
    permission: ['deliveries', 'VIEW'],
  }),
  R({
    key: 'claims',
    group: 'Operations',
    title: 'Claims register',
    description:
      'Damage, shortage and loss claims raised in the period: asked, settled and status.',
    filters: ['dateRange', 'branch', 'party'],
  }),
  R({
    key: 'transit-time',
    group: 'Operations',
    title: 'Transit time by route',
    description: 'Average days from booking to loading, arrival and delivery.',
    filters: ['dateRange', 'branch'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'eway-compliance',
    group: 'Operations',
    title: 'E-way bill compliance',
    description: 'Bilties above the e-way bill limit: missing numbers and pending updates.',
    filters: ['dateRange', 'branch'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'agent-work',
    group: 'Agents and leaseholders',
    title: 'Agent work log',
    description: 'Every status update agents made: the basis for paying them.',
    filters: ['dateRange', 'agent'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'agent-performance',
    group: 'Agents and leaseholders',
    title: 'Agent performance',
    description: 'Per destination agent: bilties handled, hours to receive and to deliver.',
    filters: ['dateRange', 'agent'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'commissions',
    group: 'Agents and leaseholders',
    title: 'Commissions earned',
    description:
      'What each agent and staff member earned on delivered bilties, by your commission rules.',
    filters: ['dateRange', 'branch'],
  }),
  R({
    key: 'leaseholder-loads',
    group: 'Agents and leaseholders',
    title: 'Loads by leaseholder',
    description: 'Loads, weight and MR amounts for each leaseholder.',
    filters: ['dateRange', 'branch'],
    permission: ['loads', 'VIEW'],
  }),
  R({
    key: 'margin',
    group: 'Margin',
    title: 'Margin by load',
    description: 'Freight earned on each load against its MR cost.',
    filters: ['dateRange', 'branch', 'groupBy'],
    groupByOptions: [
      { value: 'load', label: 'Load' },
      { value: 'route', label: 'Route' },
    ],
    permission: ['reports', 'FULL'],
  }),
  R({
    key: 'audit-log',
    group: 'Control',
    title: 'Audit log',
    description: 'Who did what and when: logins, status changes, money and permissions.',
    filters: ['dateRange'],
    permission: ['audit', 'FULL'],
  }),
  R({
    key: 'login-history',
    group: 'Control',
    title: 'Login history',
    description: 'Successful and failed logins.',
    filters: ['dateRange'],
    permission: ['audit', 'FULL'],
  }),
];

export function reportByKey(key: string): ReportDefinition | undefined {
  return REPORTS.find((r) => r.key === key);
}

/* ---------- Results ---------- */

export type ReportColumnType =
  | 'text'
  | 'money'
  | 'int'
  | 'weight'
  | 'date'
  | 'datetime'
  | 'percent';

export interface ReportColumn {
  key: string;
  label: string;
  type: ReportColumnType;
}

export type ReportCell = string | number | null;

export interface ReportResult {
  key: string;
  title: string;
  /** The filters actually used, in words, for the page and the file. */
  subtitle: string;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  /** Sums of number columns, when a total makes sense. */
  totals: Record<string, number> | null;
  /** Shown above the table, e.g. a setting that needs filling in. */
  notice: string | null;
  /** Rows were cut at the limit; narrow the filters. */
  truncated: boolean;
}

export const REPORT_ROW_LIMIT = 5000;

/** Filters as sent to the API (all optional strings). */
export interface ReportQuery {
  from?: string;
  to?: string;
  branchId?: string;
  mode?: string;
  stationId?: string;
  partyId?: string;
  agentId?: string;
  groupBy?: string;
  side?: string;
}
