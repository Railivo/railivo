import type { BiltyDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { BiltyForm } from '../bilty-form';
import { loadBiltyFormData } from '../form-data';

export const metadata: Metadata = { title: 'New bilty' };

export default async function NewBiltyPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  const [data, template] = await Promise.all([
    loadBiltyFormData(),
    // "New bilty like this": start from an earlier bilty.
    from && /^[0-9a-f-]{36}$/i.test(from)
      ? adminFetch<BiltyDto>(`/bilties/${from}`).catch(() => undefined)
      : Promise.resolve(undefined),
  ]);
  const ready = data.branches.length > 0 && data.modes.some((m) => m.enabled);

  return (
    <>
      <PageHeader
        title="New bilty"
        description={
          template
            ? `A copy of ${template.number}: check the date, invoice and e-way bill.`
            : undefined
        }
        back={{ href: '/admin/bilties', label: 'Bilties' }}
      />
      {ready ? (
        <BiltyForm {...data} template={template} />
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
