import type { RateDto, StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { canEditRates } from '../rate-editor';
import { RateForm } from '../rate-form';

export const metadata: Metadata = { title: 'Edit rate' };

export default async function EditRatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await canEditRates())) {
    return (
      <>
        <PageHeader title="Edit rate" back={{ href: '/admin/rates', label: 'Rates' }} />
        <NoPermission>Only admins can add or change rates.</NoPermission>
      </>
    );
  }
  const [rate, stations] = await Promise.all([
    adminFetch<RateDto>(`/rates/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<StationDto[]>('/stations'),
  ]);

  return (
    <>
      <PageHeader
        title={`${rate.origin.code} → ${rate.destination.code}`}
        description="Every change is recorded with the old and new value."
        back={{ href: '/admin/rates', label: 'Rates' }}
      />
      <RateForm rate={rate} stations={stations} />
    </>
  );
}
