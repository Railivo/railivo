import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { loadLoadFormData } from '../form-data';
import { LoadForm } from '../load-form';

export const metadata: Metadata = { title: 'New load' };

export default async function NewLoadPage() {
  const data = await loadLoadFormData();
  return (
    <>
      <PageHeader
        title="New load"
        description="A load is one consignment handed to the railway: bilties going on the same train."
        back={{ href: '/admin/loads', label: 'Loads' }}
      />
      {data.branches.length && data.stations.length ? (
        <LoadForm {...data} />
      ) : (
        <EmptyState title="Set up a branch and stations first">
          <Link href="/admin/settings/branches" className="font-medium text-brand-700">
            Branches
          </Link>{' '}
          ·{' '}
          <Link href="/admin/stations" className="font-medium text-brand-700">
            Stations
          </Link>
        </EmptyState>
      )}
    </>
  );
}
