import type { LeaseholderDto, StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { LeaseForm } from '../../../lease-form';

export const metadata: Metadata = { title: 'Add lease' };

export default async function NewLeasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [leaseholder, stations] = await Promise.all([
    adminFetch<LeaseholderDto>(`/leaseholders/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<StationDto[]>('/stations'),
  ]);

  return (
    <>
      <PageHeader
        title="Add lease"
        description={leaseholder.name}
        back={{ href: `/admin/leaseholders/${id}`, label: leaseholder.name }}
      />
      <LeaseForm leaseholderId={id} stations={stations} />
    </>
  );
}
