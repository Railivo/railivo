import { z } from 'zod';
import {
  type AccessRoleDto,
  type PermissionOverrides,
  type Permissions,
  permissionOverridesSchema,
} from './permissions';
import type { Role } from './roles';

export const MIN_PASSWORD_LENGTH = 10;

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(200);

/** Roles that log in to the agent area and must be linked to an agent. */
export const AGENT_AREA_ROLES: readonly Role[] = ['AGENT', 'WAREHOUSE_STAFF'];

function blankToUndefined(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}

const userFields = {
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  phone: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .regex(/^\+?[0-9][0-9 -]{6,18}$/, 'Enter a valid phone number')
      .optional(),
  ),
  /** Super admins can do everything and have no role. Only a super admin can set this. */
  superAdmin: z.boolean().default(false),
  accessRoleId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
  agentId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
  /** Areas where this user differs from their role. */
  permissionOverrides: permissionOverridesSchema.default({}),
  /** Branches this user is limited to. Empty means all branches. */
  branchIds: z.array(z.uuid()).max(200).default([]),
};

function checkRole(
  user: { superAdmin: boolean; accessRoleId?: string | null },
  ctx: z.RefinementCtx,
) {
  if (!user.superAdmin && !user.accessRoleId) {
    ctx.addIssue({ code: 'custom', message: 'Choose a role', path: ['accessRoleId'] });
  }
}

export const userCreateSchema = z
  .object({ ...userFields, password: passwordSchema })
  .superRefine(checkRole);
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({ ...userFields, isActive: z.boolean() })
  .superRefine(checkRole);
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const passwordResetSchema = z.object({ password: passwordSchema });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(200),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Choose a password different from the current one',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface UserDto {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  superAdmin: boolean;
  accessRole: Pick<AccessRoleDto, 'id' | 'name' | 'kind'> | null;
  permissionOverrides: PermissionOverrides;
  /** The role's permissions with the overrides applied: what the person can actually do. */
  permissions: Permissions;
  branchIds: string[];
  isActive: boolean;
  mustChangePassword: boolean;
  /** Two-step sign-in is set up (decision 0027). */
  twoStepEnabled: boolean;
  agent: { id: string; name: string } | null;
  lastLoginAt: string | null;
  createdAt: string;
}
