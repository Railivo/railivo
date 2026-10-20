import type { StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { StationForm } from '../station-form';

export const metadata: Metadata = { title: 'Edit station' };

export default async function EditStationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fields = await customFieldsFor('STATION');
  const station = await adminFetch<StationDto>(`/stations/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });

  return (
    <>
      <PageHeader
        title={`${station.code} · ${station.name}`}
        back={{ href: '/admin/stations', label: 'Stations' }}
      />
      <StationForm station={station} fields={fields} />
    </>
  );
}
