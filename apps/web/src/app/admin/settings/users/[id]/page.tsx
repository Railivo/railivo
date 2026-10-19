import type { AgentDto, UserDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { canEditSettings } from '../../settings-editor';
import { ResetPasswordForm } from '../reset-password-form';
import { UserForm } from '../user-form';

export const metadata: Metadata = { title: 'Edit user' };

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const back = { href: '/admin/settings/users', label: 'Users' };
  if (!(await canEditSettings())) {
    return (
      <>
        <PageHeader title="Edit user" back={back} />
        <NoPermission>Only admins can manage users.</NoPermission>
      </>
    );
  }
  const [{ user: me }, target, agents] = await Promise.all([
    requireAdminUser(),
    adminFetch<UserDto>(`/users/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<AgentDto[]>('/agents'),
  ]);
  const isSuper = me.roles.includes('SUPER_ADMIN');
  if (target.roles.includes('SUPER_ADMIN') && !isSuper) {
    return (
      <>
        <PageHeader title={target.name} back={back} />
        <NoPermission>Only a super admin can change a super admin account.</NoPermission>
      </>
    );
  }
  return (
    <div className="space-y-6">
      <PageHeader title={target.name} description={target.email ?? undefined} back={back} />
      <UserForm user={target} agents={agents} canGrantSuperAdmin={isSuper} />
      <ResetPasswordForm id={target.id} />
    </div>
  );
}
