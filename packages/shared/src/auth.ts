import { z } from 'zod';
import type { Permissions } from './permissions';
import type { BrandDto, PlanFeature } from './plans';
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
  /** The customer record a portal login belongs to (decision 0038). */
  partyId: string | null;
  /** The leaseholder a partner login belongs to (decision 0041). */
  leaseholderId: string | null;
  /** The user must set their own password before doing anything else. */
  mustChangePassword: boolean;
  /** Two-step sign-in (docs/PLAN.md 10): set up or not, and whether they must set it up now. */
  twoStep: { enabled: boolean; setupRequired: boolean };
  /** Their role, e.g. "Operations"; null for super admins. */
  roleId: string | null;
  roleName: string | null;
  /** What they can do in each area (role plus their own overrides). */
  permissions: Permissions;
  /** A super admin of the company that runs Railivo: sees the Platform area (decision 0072). */
  platform: boolean;
  /** What the company's plan includes; null when it has no plan, so everything (decision 0075). */
  features: PlanFeature[] | null;
  /** The company's own name and logo, when its plan includes own brand (decision 0076). */
  brand: BrandDto | null;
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

/* ---------- Two-step sign-in (docs/decisions/0027-two-step-sign-in.md) ---------- */

/** A code from an authenticator app (6 digits) or a one-time recovery code (xxxx-xxxx). */
const signInCode = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(\d{6}|[a-z0-9]{4}-?[a-z0-9]{4})$/, 'Enter the 6-digit code from your app');

export const twoStepCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from your app'),
});
export type TwoStepCodeInput = z.infer<typeof twoStepCodeSchema>;

/** The second step of signing in: the challenge from the first step, and a code. */
export const twoStepLoginSchema = z.object({
  challenge: z.string().min(20).max(2000),
  code: signInCode,
});
export type TwoStepLoginInput = z.infer<typeof twoStepLoginSchema>;

export const twoStepDisableSchema = z.object({
  password: z.string().min(1).max(200),
  code: signInCode,
});
export type TwoStepDisableInput = z.infer<typeof twoStepDisableSchema>;

/** Whether admin staff must use two-step sign-in (Settings → Users). */
export const securitySettingsSchema = z.object({ twoStepRequired: z.boolean() });
export type SecuritySettings = z.infer<typeof securitySettingsSchema>;

/** The password was right; a code is needed to finish signing in. */
export interface TwoStepChallenge {
  twoStepRequired: true;
  /** Short-lived; proves the password was right, nothing more. */
  challenge: string;
}
export type LoginResult = LoginResponse | TwoStepChallenge;

export function isTwoStepChallenge(r: LoginResult): r is TwoStepChallenge {
  return 'twoStepRequired' in r && r.twoStepRequired === true;
}

export interface TwoStepStatus {
  enabled: boolean;
  /** The company requires it and it isn't set up: nothing else works until it is. */
  setupRequired: boolean;
  /** The company requires it of admin staff. */
  companyRequires: boolean;
  recoveryCodesLeft: number;
}

/** Shown once while setting up: the secret for the authenticator app, also as a link for a QR code. */
export interface TwoStepSetupDto {
  secret: string;
  uri: string;
}

/** Set up: a fresh session and recovery codes, shown once. */
export interface TwoStepEnabledDto {
  session: LoginResponse;
  recoveryCodes: string[];
}
