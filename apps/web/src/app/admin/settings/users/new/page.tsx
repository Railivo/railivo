import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { requirePermission } from '@/lib/session';
import { loadUserFormData } from '../form-data';
import { UserForm } from '../user-form';

export const metadata: Metadata = { title: 'Add user' };

export default async function NewUserPage() {
  await requirePermission(['users', 'EDIT']);
  const data = await loadUserFormData();
  return (
    <>
      <PageHeader title="Add user" back={{ href: '/admin/settings/users', label: 'Users' }} />
      <UserForm {...data} />
    </>
  );
}
