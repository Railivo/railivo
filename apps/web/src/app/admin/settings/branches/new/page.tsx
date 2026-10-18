import type { Metadata } from 'next';
import { NoPermission, PageHeader } from '@/components/ui';
import { canEditSettings } from '../../settings-editor';
import { BranchForm } from '../branch-form';

export const metadata: Metadata = { title: 'Add branch' };

export default async function NewBranchPage() {
  return (
    <>
      <PageHeader
        title="Add branch"
        back={{ href: '/admin/settings/branches', label: 'Branches' }}
      />
      {(await canEditSettings()) ? (
        <BranchForm />
      ) : (
        <NoPermission>Only admins can add branches.</NoPermission>
      )}
    </>
  );
}
