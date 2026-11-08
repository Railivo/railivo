import { areasAbove, can, type UserDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { loadUserFormData } from '../form-data';
import { ResetPasswordForm } from '../reset-password-form';
import { ResetTwoStepButton } from '../security-forms';
import { UserForm } from '../user-form';

export const metadata: Metadata = { title: 'Edit user' };

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const back = { href: '/admin/settings/users', label: 'Users' };
  const [{ user: me }, target, data] = await Promise.all([
    requireAdminUser(),
    adminFetch<UserDto>(`/users/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    loadUserFormData(),
  ]);
  const isSuper = me.roles.includes('SUPER_ADMIN');
  const refusal = !can(me.permissions, 'users', 'EDIT')
    ? 'Changing users needs edit access to users.'
    : target.superAdmin && !isSuper
      ? 'Only a super admin can change a super admin account.'
      : !isSuper && target.id !== me.id && areasAbove(target.permissions, me.permissions).length
        ? 'This person has more access than you, so you cannot change their account.'
        : null;
  if (refusal) {
    return (
      <>
        <PageHeader title={target.name} description={target.email ?? undefined} back={back} />
        <NoPermission>{refusal}</NoPermission>
      </>
    );
  }
  return (
    <div className="space-y-6">
      <PageHeader title={target.name} description={target.email ?? undefined} back={back} />
      {target.id === me.id ? (
        <p className="max-w-4xl rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is your own account. You can change your name and contact details; someone else has
          to change your access.
        </p>
      ) : null}
      <UserForm user={target} {...data} />
      <ResetPasswordForm id={target.id} />
      {target.twoStepEnabled && target.id !== me.id && can(me.permissions, 'users', 'FULL') ? (
        <section className="mt-6 max-w-md">
          <h2 className="mb-2 font-semibold text-slate-900">Two-step sign-in</h2>
          <p className="mb-3 text-sm text-slate-500">On for this person.</p>
          <ResetTwoStepButton id={target.id} />
        </section>
      ) : null}
    </div>
  );
}
