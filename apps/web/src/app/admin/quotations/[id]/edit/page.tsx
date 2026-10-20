import type { QuotationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requirePermission } from '@/lib/session';
import { loadQuotationFormData } from '../../form-data';
import { QuotationForm } from '../../quotation-form';

export const metadata: Metadata = { title: 'Edit quotation' };

export default async function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission(['bilties', 'EDIT']);
  const { id } = await params;
  const [q, data] = await Promise.all([
    adminFetch<QuotationDto>(`/quotations/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    loadQuotationFormData(),
  ]);
  return (
    <>
      <PageHeader
        title={`Edit ${q.number}`}
        back={{ href: `/admin/quotations/${id}`, label: q.number }}
      />
      <QuotationForm quotation={q} {...data} />
    </>
  );
}
