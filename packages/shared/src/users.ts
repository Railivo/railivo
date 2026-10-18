import { z } from 'zod';
import { ROLES, type Role } from './roles';

export const MIN_PASSWORD_LENGTH = 10;

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(200);

/** Roles that log in to the agent area and must be linked to an agent. */
export const AGENT_AREA_ROLES: readonly Role[] = ['AGENT', 'WAREHOUSE_STAFF'];

/** Roles that can add staff and agents, change roles and reset passwords. */
export const USER_ADMIN_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];

/** Roles this milestone lets admins give to staff and agents (customer roles come later). */
export const ASSIGNABLE_ROLES: readonly Role[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'OPS',
  'AGENT',
  'WAREHOUSE_STAFF',
];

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
  roles: z.array(z.enum(ROLES)).min(1, 'Choose at least one role').max(ROLES.length),
  agentId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
};

function checkAgentLink(user: { roles: Role[]; agentId?: string | null }, ctx: z.RefinementCtx) {
  const needsAgent = user.roles.some((r) => AGENT_AREA_ROLES.includes(r));
  if (needsAgent && !user.agentId) {
    ctx.addIssue({
      code: 'custom',
      message: 'Choose the agent this person works for',
      path: ['agentId'],
    });
  }
  const unknown = user.roles.filter((r) => !ASSIGNABLE_ROLES.includes(r));
  if (unknown.length) {
    ctx.addIssue({
      code: 'custom',
      message: `These roles can't be given here yet: ${unknown.join(', ')}`,
      path: ['roles'],
    });
  }
}

export const userCreateSchema = z
  .object({ ...userFields, password: passwordSchema })
  .superRefine(checkAgentLink);
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({ ...userFields, isActive: z.boolean() })
  .superRefine(checkAgentLink);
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
  roles: Role[];
  isActive: boolean;
  mustChangePassword: boolean;
  agent: { id: string; name: string } | null;
  lastLoginAt: string | null;
  createdAt: string;
}

/**
 * Whether `actor` may create or change a user with `targetRoles`. Only super admins can give,
 * remove or manage the super admin role.
 */
export function canManageRoles(actorRoles: readonly Role[], targetRoles: readonly Role[]): boolean {
  if (!actorRoles.some((r) => USER_ADMIN_ROLES.includes(r))) return false;
  if (targetRoles.includes('SUPER_ADMIN') && !actorRoles.includes('SUPER_ADMIN')) return false;
  return true;
}
