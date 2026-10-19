import { z } from 'zod';
import type { Permissions } from './permissions';
import type { Role } from './roles';

export const loginSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(64),
  // Trim and lowercase before checking, so "Name@Example.com " from a phone keyboard works.
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).max(200),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export interface AuthUser {
  id: string;
  tenantId: string;
  name: string;
  email: string | null;
  phone: string | null;
  roles: Role[];
  /** Set for agent and station-staff logins: the agent whose stations they see. */
  agentId: string | null;
  /** The user must set their own password before doing anything else. */
  mustChangePassword: boolean;
  /** Their role, e.g. "Operations"; null for super admins. */
  roleId: string | null;
  roleName: string | null;
  /** What they can do in each area (role plus their own overrides). */
  permissions: Permissions;
  /** Branches they are limited to; empty means all. */
  branchIds: string[];
}

export interface AuthTokens {
  accessToken: string;
  /** Seconds until the access token expires. */
  accessTokenExpiresIn: number;
  refreshToken: string;
  /** Seconds until the refresh token expires. */
  refreshTokenExpiresIn: number;
}

export interface LoginResponse extends AuthTokens {
  user: AuthUser;
}
