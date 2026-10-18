import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { BiltyForm } from '../bilty-form';
import { loadBiltyFormData } from '../form-data';

export const metadata: Metadata = { title: 'New bilty' };

export default async function NewBiltyPage() {
  const data = await loadBiltyFormData();
  const ready = data.branches.length > 0 && data.modes.some((m) => m.enabled);

  return (
    <>
      <PageHeader title="New bilty" back={{ href: '/admin/bilties', label: 'Bilties' }} />
      {ready ? (
        <BiltyForm {...data} />
      ) : (
        <EmptyState title="Set up a branch first">
          Bilties are issued from a branch, under its GSTIN.{' '}
          <Link href="/admin/settings/branches/new" className="font-medium text-brand-700">
            Add a branch
          </Link>{' '}
          and check{' '}
          <Link href="/admin/settings/modes" className="font-medium text-brand-700">
            transport modes
          </Link>
          .
        </EmptyState>
      )}
    </>
  );
}
