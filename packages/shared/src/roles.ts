/**
 * Every kind of person who uses Railivo (docs/PLAN.md section 4).
 * A user can hold more than one role, e.g. an agent who is also a leaseholder.
 */
export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'OPS',
  'CUSTOMER',
  'BUSINESS_USER',
  'DRIVER',
  'WAREHOUSE_STAFF',
  'AGENT',
  'LEASEHOLDER',
] as const;

export type Role = (typeof ROLES)[number];

/** Roles allowed into the web admin and ops panel. */
export const ADMIN_PANEL_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN', 'OPS'];

/** Business customers who log in to the customer portal (decision 0038). */
export const PORTAL_ROLES: readonly Role[] = ['BUSINESS_USER', 'CUSTOMER'];

/** Leaseholders who log in to see the work and loads given to them (decision 0041). */
export const LEASEHOLDER_AREA_ROLES: readonly Role[] = ['LEASEHOLDER'];

/** Roles that can add and edit stations, agents, leaseholders and leases. */
export const MASTER_EDITOR_ROLES: readonly Role[] = ADMIN_PANEL_ROLES;

/** Roles that can change rates. Rates are commercially sensitive, so operations can only view them. */
export const RATE_EDITOR_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];

/** Roles that can change company settings, branches, modes, GST and charge types. */
export const SETTINGS_EDITOR_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];

/** Roles that can create and edit bilties. */
export const BILTY_EDITOR_ROLES: readonly Role[] = ADMIN_PANEL_ROLES;

/** Roles that can cancel an issued bilty. */
export const BILTY_CANCEL_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];

/** Roles that use the Railivo Partner app. */
export const PARTNER_APP_ROLES: readonly Role[] = [
  'DRIVER',
  'WAREHOUSE_STAFF',
  'AGENT',
  'LEASEHOLDER',
];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super admin',
  ADMIN: 'Admin',
  OPS: 'Operations',
  CUSTOMER: 'Customer',
  BUSINESS_USER: 'Business client',
  DRIVER: 'Pickup driver',
  WAREHOUSE_STAFF: 'Station staff',
  AGENT: 'Agent',
  LEASEHOLDER: 'Leaseholder',
};

export function hasAnyRole(userRoles: readonly Role[], allowed: readonly Role[]): boolean {
  return userRoles.some((role) => allowed.includes(role));
}
