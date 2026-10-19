import type { AgentDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import { canEditSettings } from '../../settings-editor';
import { UserForm } from '../user-form';

export const metadata: Metadata = { title: 'Add user' };

export default async function NewUserPage() {
  const back = { href: '/admin/settings/users', label: 'Users' };
  if (!(await canEditSettings())) {
    return (
      <>
        <PageHeader title="Add user" back={back} />
        <NoPermission>Only admins can add users.</NoPermission>
      </>
    );
  }
  const [{ user }, agents] = await Promise.all([
    requireAdminUser(),
    adminFetch<AgentDto[]>('/agents'),
  ]);
  return (
    <>
      <PageHeader title="Add user" back={back} />
      <UserForm agents={agents} canGrantSuperAdmin={user.roles.includes('SUPER_ADMIN')} />
    </>
  );
}
