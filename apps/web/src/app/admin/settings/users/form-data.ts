import 'server-only';
import { type AccessRoleDto, type AgentDto, type BranchDto, can } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import type { UserFormProps } from './user-form';

/** Roles, agents, branches and what the person filling in the user form may give. */
export async function loadUserFormData(): Promise<Omit<UserFormProps, 'user'>> {
  const [{ user }, roles, agents, branches] = await Promise.all([
    requireAdminUser(),
    adminFetch<AccessRoleDto[]>('/roles'),
    adminFetch<AgentDto[]>('/agents'),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  return {
    roles,
    agents,
    branches: branches.filter((b) => b.isActive),
    actor: {
      isSuperAdmin: user.roles.includes('SUPER_ADMIN'),
      canOverride: can(user.permissions, 'users', 'FULL'),
      permissions: user.permissions,
      branchIds: user.branchIds,
    },
  };
}
