import type { Permissions, Role } from '@railivo/shared';

/** Claims inside the access token. */
export interface AccessTokenPayload {
  sub: string;
  tid: string;
  roles: Role[];
  /** What the user can do in each area (role plus overrides), worked out at login and refresh. */
  perms: Permissions;
  /** Branches the user is limited to; empty means all. */
  br: string[];
  /** Two-step sign-in must be set up first: only the routes for that are open (decision 0027). */
  tsu?: boolean;
}

/** The logged-in user attached to each authenticated request. */
export interface CurrentUserContext {
  userId: string;
  tenantId: string;
  roles: Role[];
  permissions: Permissions;
  /** Branches the user is limited to; empty means all branches. */
  branchIds: string[];
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
