import type { Role } from '@railivo/shared';

/** Claims inside the access token. */
export interface AccessTokenPayload {
  sub: string;
  tid: string;
  roles: Role[];
}

/** The logged-in user attached to each authenticated request. */
export interface CurrentUserContext {
  userId: string;
  tenantId: string;
  roles: Role[];
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
