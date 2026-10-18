import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { StationForm } from '../station-form';

export const metadata: Metadata = { title: 'Add station' };

export default function NewStationPage() {
  return (
    <>
      <PageHeader title="Add station" back={{ href: '/admin/stations', label: 'Stations' }} />
      <StationForm />
    </>
  );
}
