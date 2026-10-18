import type { StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { NoPermission, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditRates } from '../rate-editor';
import { RateForm } from '../rate-form';

export const metadata: Metadata = { title: 'Add rate' };

export default async function NewRatePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { from, to } = await searchParams;
  if (!(await canEditRates())) {
    return (
      <>
        <PageHeader title="Add rate" back={{ href: '/admin/rates', label: 'Rates' }} />
        <NoPermission>Only admins can add or change rates.</NoPermission>
      </>
    );
  }
  const stations = await adminFetch<StationDto[]>('/stations');
  // Rate lookup links here with station codes when a route has no rate yet.
  const idFor = (code?: string) => stations.find((s) => s.code === code?.toUpperCase())?.id;

  return (
    <>
      <PageHeader title="Add rate" back={{ href: '/admin/rates', label: 'Rates' }} />
      <RateForm
        stations={stations}
        defaultOriginId={idFor(from)}
        defaultDestinationId={idFor(to)}
      />
    </>
  );
}
