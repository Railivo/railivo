import { BILTY_EDITABLE_STATUSES, type BiltyDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { BiltyForm } from '../../bilty-form';
import { loadBiltyFormData } from '../../form-data';

export const metadata: Metadata = { title: 'Edit bilty' };

export default async function EditBiltyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [bilty, data] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    loadBiltyFormData(),
  ]);

  return (
    <>
      <PageHeader
        title={`Edit ${bilty.number}`}
        back={{ href: `/admin/bilties/${id}`, label: bilty.number }}
      />
      {BILTY_EDITABLE_STATUSES.includes(bilty.status) ? (
        <BiltyForm {...data} bilty={bilty} />
      ) : (
        <NoPermission>This bilty can no longer be edited.</NoPermission>
      )}
    </>
  );
}
