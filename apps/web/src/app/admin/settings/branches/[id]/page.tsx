import type { BranchDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { canEditSettings } from '../../settings-editor';
import { BranchForm } from '../branch-form';

export const metadata: Metadata = { title: 'Edit branch' };

export default async function EditBranchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const branch = await adminFetch<BranchDto>(`/branches/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  return (
    <>
      <PageHeader
        title={`${branch.code} · ${branch.name}`}
        description="GSTIN and state changes apply to new bilties; issued bilties keep what they were issued with."
        back={{ href: '/admin/settings/branches', label: 'Branches' }}
      />
      {(await canEditSettings()) ? (
        <BranchForm branch={branch} />
      ) : (
        <NoPermission>Only admins can change branches.</NoPermission>
      )}
    </>
  );
}
