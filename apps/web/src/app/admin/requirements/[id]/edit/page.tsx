import type { RequirementDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requirePermission } from '@/lib/session';
import { loadRequirementFormData } from '../../form-data';
import { RequirementForm } from '../../requirement-form';

export const metadata: Metadata = { title: 'Edit requirement' };

export default async function EditRequirementPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission(['bilties', 'EDIT']);
  const { id } = await params;
  const [r, data] = await Promise.all([
    adminFetch<RequirementDto>(`/requirements/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    loadRequirementFormData(),
  ]);
  if (r.status === 'BOOKED' || r.status === 'DECLINED') redirect(`/admin/requirements/${id}`);
  return (
    <>
      <PageHeader
        title={`Edit ${r.number}`}
        back={{ href: `/admin/requirements/${id}`, label: r.number }}
      />
      <RequirementForm requirement={r} {...data} />
    </>
  );
}
