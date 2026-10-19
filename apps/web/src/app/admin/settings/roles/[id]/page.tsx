import { type AccessRoleDto, can } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { RoleForm } from '../role-form';

export const metadata: Metadata = { title: 'Role' };

export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const role = await adminFetch<AccessRoleDto>(`/roles/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const isSuper = user.roles.includes('SUPER_ADMIN');
  const ownRole = !isSuper && user.roleId === role.id;
  const readOnly = !can(user.permissions, 'users', 'FULL') || ownRole;
  return (
    <>
      <PageHeader
        title={role.name}
        description={`${role.userCount} ${role.userCount === 1 ? 'user has' : 'users have'} this role.`}
        back={{ href: '/admin/settings/roles', label: 'Roles' }}
      />
      <RoleForm
        role={role}
        readOnly={readOnly}
        readOnlyReason={
          ownRole ? 'This is your own role, so someone else has to change it.' : undefined
        }
        max={isSuper ? undefined : user.permissions}
      />
    </>
  );
}
