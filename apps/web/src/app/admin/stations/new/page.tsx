import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { customFieldsFor } from '@/lib/custom-fields';
import { StationForm } from '../station-form';

export const metadata: Metadata = { title: 'Add station' };

export default async function NewStationPage() {
  const fields = await customFieldsFor('STATION');
  return (
    <>
      <PageHeader title="Add station" back={{ href: '/admin/stations', label: 'Stations' }} />
      <StationForm fields={fields} />
    </>
  );
}
