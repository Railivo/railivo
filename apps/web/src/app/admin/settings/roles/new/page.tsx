import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { requirePermission } from '@/lib/session';
import { RoleForm } from '../role-form';

export const metadata: Metadata = { title: 'New role' };

export default async function NewRolePage() {
  const { user } = await requirePermission(['users', 'FULL']);
  return (
    <>
      <PageHeader title="New role" back={{ href: '/admin/settings/roles', label: 'Roles' }} />
      <RoleForm max={user.roles.includes('SUPER_ADMIN') ? undefined : user.permissions} />
    </>
  );
}
