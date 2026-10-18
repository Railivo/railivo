import type { LeaseholderDto, StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { LeaseForm } from '../../../lease-form';

export const metadata: Metadata = { title: 'Edit lease' };

export default async function EditLeasePage({
  params,
}: {
  params: Promise<{ id: string; leaseId: string }>;
}) {
  const { id, leaseId } = await params;
  const [leaseholder, stations] = await Promise.all([
    adminFetch<LeaseholderDto>(`/leaseholders/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<StationDto[]>('/stations'),
  ]);
  const lease = leaseholder.leases.find((l) => l.id === leaseId);
  if (!lease) notFound();

  return (
    <>
      <PageHeader
        title={`Train ${lease.trainNumber}`}
        description={leaseholder.name}
        back={{ href: `/admin/leaseholders/${id}`, label: leaseholder.name }}
      />
      <LeaseForm leaseholderId={id} lease={lease} stations={stations} />
    </>
  );
}
