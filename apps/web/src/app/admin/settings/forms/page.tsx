import type { FormLayoutsDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { FormLayoutEditor } from './form-layout-editor';

export const metadata: Metadata = { title: 'Form layout' };

export default async function FormLayoutPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const [{ reset }, layouts, canEdit] = await Promise.all([
    searchParams,
    adminFetch<FormLayoutsDto>('/settings/form-layouts'),
    canEditSettings(),
  ]);
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Form layout"
        description="Shape the bilty form to how your office books: the order and names of its sections, which optional fields show, which must be filled in, and what a new bilty starts with."
      />
      <p className="text-sm text-slate-600">
        See it after saving:{' '}
        <Link
          href="/admin/bilties/new"
          target="_blank"
          className="font-medium text-brand-700 hover:underline"
        >
          new bilty
        </Link>
      </p>
      <FormLayoutEditor key={reset ?? 'layout'} layout={layouts.bilty} canEdit={canEdit} />
    </div>
  );
}
