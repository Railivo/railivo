import { z } from 'zod';
import type { Role } from './roles';

/**
 * What a person can do, per area, at one of four levels (docs/PLAN.md section 9b).
 * Each level includes the ones before it.
 */
export const ACCESS_LEVELS = ['NONE', 'VIEW', 'EDIT', 'FULL'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  NONE: 'None',
  VIEW: 'View',
  EDIT: 'Edit',
  FULL: 'Full',
};

const RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2, FULL: 3 };

export const PERMISSION_AREAS = [
  'bilties',
  'loads',
  'deliveries',
  'agentPartPayments',
  'loadingPayments',
  'accounts',
  'parties',
  'rates',
  'masters',
  'settings',
  'users',
  'reports',
  'tasks',
  'audit',
] as const;
export type PermissionArea = (typeof PERMISSION_AREAS)[number];

export type Permissions = Record<PermissionArea, AccessLevel>;
export type PermissionOverrides = Partial<Permissions>;

interface AreaInfo {
  label: string;
  /** What each level allows, for the levels that apply to this area. */
  levels: Partial<Record<AccessLevel, string>>;
}

/** The levels each area offers and what they mean. `NONE` always applies. */
export const PERMISSION_AREA_INFO: Record<PermissionArea, AreaInfo> = {
  bilties: {
    label: 'Bilties',
    levels: { VIEW: 'See and print', EDIT: 'Create and edit', FULL: 'Cancel, settle claims' },
  },
  loads: {
    label: 'Loads',
    levels: {
      VIEW: 'See, print manifest',
      EDIT: 'Create, add bilties, update status, e-way updates',
      FULL: 'Cancel a load',
    },
  },
  deliveries: {
    label: 'Deliveries and To Pay',
    levels: {
      VIEW: 'See',
      EDIT: 'Deliver, record collections',
      FULL: 'Deliver without OTP, record remittances',
    },
  },
  agentPartPayments: {
    label: 'Agent part payments',
    levels: { FULL: 'Accept less than the ticked bilties add up to' },
  },
  loadingPayments: {
    label: 'Loading agent payments',
    levels: {
      VIEW: 'See statements and balances',
      EDIT: 'Approve loading charges, record payments to loading agents',
      FULL: 'Cancel a payment',
    },
  },
  accounts: {
    label: 'Accounts book',
    levels: {
      VIEW: 'See ledgers, day book, cash and bank books, trial balance',
      EDIT: 'Add vouchers and ledgers',
      FULL: 'Reverse vouchers, change opening balances, export to Tally',
    },
  },
  parties: {
    label: 'Parties',
    levels: { VIEW: 'See', EDIT: 'Add and edit', FULL: 'Delete, credit (TBB) terms' },
  },
  rates: {
    label: 'Rates',
    levels: { VIEW: 'See, rate lookup', EDIT: 'Add and edit', FULL: 'Import, delete' },
  },
  masters: {
    label: 'Stations, agents, leaseholders',
    levels: { VIEW: 'See', EDIT: 'Add and edit', FULL: 'Delete' },
  },
  settings: {
    label: 'Settings',
    levels: { VIEW: 'See', EDIT: 'Edit company, branches, modes, charges' },
  },
  users: {
    label: 'Users and roles',
    levels: { VIEW: 'See', EDIT: 'Create and edit users', FULL: 'Change roles and permissions' },
  },
  reports: {
    label: 'Reports',
    levels: { VIEW: 'See', FULL: 'Export to Excel/CSV' },
  },
  tasks: {
    label: 'Tasks',
    levels: { VIEW: 'See own', EDIT: 'Create and assign', FULL: "See and edit everyone's" },
  },
  audit: {
    label: 'Audit log',
    levels: { FULL: 'See' },
  },
};

/** The levels that can be chosen for an area, lowest first. */
export function levelsFor(area: PermissionArea): AccessLevel[] {
  return ACCESS_LEVELS.filter((l) => l === 'NONE' || l in PERMISSION_AREA_INFO[area].levels);
}

/** True if `level` is at least `needed`. */
export function atLeast(level: AccessLevel | undefined, needed: AccessLevel): boolean {
  return RANK[level ?? 'NONE'] >= RANK[needed];
}

/** Whether these permissions allow `level` in `area`. */
export function can(
  permissions: Permissions | undefined | null,
  area: PermissionArea,
  level: AccessLevel = 'VIEW',
): boolean {
  return atLeast(permissions?.[area], level);
}

function all(level: AccessLevel): Permissions {
  return Object.fromEntries(
    PERMISSION_AREAS.map((a) => {
      const levels = levelsFor(a);
      // The highest level the area offers that is not above `level`.
      const best = [...levels].reverse().find((l) => atLeast(level, l)) ?? 'NONE';
      return [a, best];
    }),
  ) as Permissions;
}

export const NO_ACCESS: Permissions = all('NONE');
export const FULL_ACCESS: Permissions = all('FULL');

/** Fills in missing areas with NONE and snaps each level to one the area offers. */
export function normalisePermissions(input: Partial<Record<string, unknown>> | null | undefined) {
  const out = { ...NO_ACCESS };
  for (const area of PERMISSION_AREAS) {
    const value = input?.[area];
    if (typeof value === 'string' && (ACCESS_LEVELS as readonly string[]).includes(value)) {
      const levels = levelsFor(area);
      out[area] = [...levels].reverse().find((l) => atLeast(value as AccessLevel, l)) ?? 'NONE';
    }
  }
  return out;
}

/** A role's permissions with a user's overrides applied on top. */
export function effectivePermissions(
  rolePermissions: Permissions,
  overrides: PermissionOverrides | null | undefined,
): Permissions {
  return normalisePermissions({ ...rolePermissions, ...(overrides ?? {}) });
}

/** Areas where `wanted` is higher than `own`: what someone would be granting beyond themselves. */
export function areasAbove(wanted: Partial<Permissions>, own: Permissions): PermissionArea[] {
  return PERMISSION_AREAS.filter((a) => wanted[a] && !atLeast(own[a], wanted[a] as AccessLevel));
}

/* ---------- Roles ---------- */

/** Staff use the admin panel; agent roles use the agent area and are linked to an agent. */
export const ROLE_KINDS = ['STAFF', 'AGENT'] as const;
export type RoleKind = (typeof ROLE_KINDS)[number];
export const ROLE_KIND_LABELS: Record<RoleKind, string> = {
  STAFF: 'Office staff (admin panel)',
  AGENT: 'Agent (agent area)',
};

export const BUILT_IN_ROLE_KEYS = ['ADMIN', 'OPS', 'ACCOUNTS', 'AGENT', 'WAREHOUSE_STAFF'] as const;
export type BuiltInRoleKey = (typeof BUILT_IN_ROLE_KEYS)[number];

export interface BuiltInRole {
  key: BuiltInRoleKey;
  name: string;
  description: string;
  kind: RoleKind;
  permissions: Permissions;
}

const p = (levels: Partial<Permissions>): Permissions => normalisePermissions(levels);

/** The roles every tenant starts with. They can be edited, but not deleted. */
export const BUILT_IN_ROLES: readonly BuiltInRole[] = [
  {
    key: 'ADMIN',
    name: 'Admin',
    description: 'Everything in the company, including users and permissions.',
    kind: 'STAFF',
    permissions: FULL_ACCESS,
  },
  {
    key: 'OPS',
    name: 'Operations',
    description: 'Day-to-day bookings, loads and deliveries. Sees rates and settings.',
    kind: 'STAFF',
    permissions: p({
      bilties: 'EDIT',
      loads: 'FULL',
      deliveries: 'EDIT',
      loadingPayments: 'VIEW',
      parties: 'EDIT',
      rates: 'VIEW',
      masters: 'FULL',
      settings: 'VIEW',
      reports: 'VIEW',
      tasks: 'EDIT',
    }),
  },
  {
    key: 'ACCOUNTS',
    name: 'Accounts',
    description: 'To Pay, remittances, party credit and reports. Sees bookings.',
    kind: 'STAFF',
    permissions: p({
      bilties: 'VIEW',
      loads: 'VIEW',
      deliveries: 'FULL',
      loadingPayments: 'FULL',
      accounts: 'FULL',
      parties: 'FULL',
      rates: 'VIEW',
      masters: 'VIEW',
      settings: 'VIEW',
      reports: 'FULL',
      tasks: 'EDIT',
      audit: 'FULL',
    }),
  },
  {
    key: 'AGENT',
    name: 'Agent',
    description: 'Works their stations: loading, arrival, receiving and delivery.',
    kind: 'AGENT',
    permissions: p({ bilties: 'VIEW', loads: 'EDIT', deliveries: 'EDIT', tasks: 'VIEW' }),
  },
  {
    key: 'WAREHOUSE_STAFF',
    name: 'Station staff',
    description: "Works at an agent's station, with the same actions as the agent.",
    kind: 'AGENT',
    permissions: p({ bilties: 'VIEW', loads: 'EDIT', deliveries: 'EDIT', tasks: 'VIEW' }),
  },
];

/**
 * Customer portal logins (decision 0038) have no office role: they may only view bilties, and the
 * API limits those to bilties of their own customer record.
 */
export const PORTAL_PERMISSIONS: Permissions = p({ bilties: 'VIEW' });

/** Leaseholder logins (decision 0041): view loads, limited by the API to their own leases. */
export const LEASEHOLDER_PERMISSIONS: Permissions = p({ loads: 'VIEW' });

/**
 * The account type stored on the user for a role. It decides which area they log in to;
 * the role's permissions decide what they can do there.
 */
export function accountRoleFor(role: { kind: RoleKind; builtInKey: string | null }): Role {
  if (role.builtInKey === 'ADMIN') return 'ADMIN';
  if (role.builtInKey === 'WAREHOUSE_STAFF') return 'WAREHOUSE_STAFF';
  return role.kind === 'AGENT' ? 'AGENT' : 'OPS';
}

/** Which built-in role a user from before roles were editable belongs to. */
export function builtInKeyForAccountRoles(roles: readonly Role[]): BuiltInRoleKey | null {
  if (roles.includes('ADMIN')) return 'ADMIN';
  if (roles.includes('OPS')) return 'OPS';
  if (roles.includes('AGENT')) return 'AGENT';
  if (roles.includes('WAREHOUSE_STAFF')) return 'WAREHOUSE_STAFF';
  return null;
}

/* ---------- Input ---------- */

const levelSchema = z.enum(ACCESS_LEVELS);

export const permissionsSchema = z
  .object(Object.fromEntries(PERMISSION_AREAS.map((a) => [a, levelSchema.default('NONE')])))
  .transform((v) => normalisePermissions(v));

export const permissionOverridesSchema = z
  .object(Object.fromEntries(PERMISSION_AREAS.map((a) => [a, levelSchema.optional()])))
  .transform((v) => {
    const out: PermissionOverrides = {};
    for (const area of PERMISSION_AREAS) {
      const level = v[area];
      if (level) out[area] = normalisePermissions({ [area]: level })[area];
    }
    return out;
  });

export const accessRoleInputSchema = z.object({
  name: z.string().trim().min(2, 'Give the role a name').max(60),
  description: z.preprocess(
    (v) => (v === null || (typeof v === 'string' && v.trim() === '') ? undefined : v),
    z.string().trim().max(300).optional(),
  ),
  kind: z.enum(ROLE_KINDS),
  permissions: permissionsSchema,
});
export type AccessRoleInput = z.infer<typeof accessRoleInputSchema>;

export interface AccessRoleDto {
  id: string;
  name: string;
  description: string | null;
  kind: RoleKind;
  /** Set for the roles every tenant starts with. */
  builtInKey: BuiltInRoleKey | null;
  permissions: Permissions;
  userCount: number;
}
