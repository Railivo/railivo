import type { BiltyListItem, LoadListItem, PrintLayoutsDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { PrintDesigner } from './print-designer';
import { ResetPrintLayouts } from './reset-button';

export const metadata: Metadata = { title: 'Print designer' };

export default async function PrintDesignerPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const { reset } = await searchParams;
  const [layouts, canEdit, bilties, loads] = await Promise.all([
    adminFetch<PrintLayoutsDto>('/settings/print-layouts'),
    canEditSettings(),
    adminFetch<BiltyListItem[]>('/bilties').catch(() => [] as BiltyListItem[]),
    adminFetch<LoadListItem[]>('/loads').catch(() => [] as LoadListItem[]),
  ]);
  const bilty = bilties[0];
  const load = loads[0];
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Print designer"
        description="How your bilty and load manifest print: which sections and in what order, your own headings, what to leave off, a note, text size and copies per sheet."
      />
      {bilty || load ? (
        <p className="text-sm text-slate-600">
          See it on paper after saving:{' '}
          {bilty ? (
            <Link
              href={`/print/bilty/${bilty.id}`}
              target="_blank"
              className="font-medium text-brand-700 hover:underline"
            >
              bilty {bilty.number}
            </Link>
          ) : null}
          {bilty && load ? ' · ' : ''}
          {load ? (
            <Link
              href={`/print/load/${load.id}`}
              target="_blank"
              className="font-medium text-brand-700 hover:underline"
            >
              manifest {load.number}
            </Link>
          ) : null}
        </p>
      ) : null}
      <PrintDesigner key={reset ?? 'designer'} layouts={layouts} canEdit={canEdit} />
      {canEdit ? <ResetPrintLayouts /> : null}
    </div>
  );
}
