import type { LoadDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { loadLoadFormData } from '../../form-data';
import { LoadForm } from '../../load-form';

export const metadata: Metadata = { title: 'Edit load' };

export default async function EditLoadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [load, data] = await Promise.all([
    adminFetch<LoadDto>(`/loads/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    loadLoadFormData(),
  ]);
  if (load.status === 'CANCELLED') notFound();
  return (
    <>
      <PageHeader
        title={`Edit ${load.number}`}
        back={{ href: `/admin/loads/${id}`, label: load.number }}
      />
      <LoadForm load={load} {...data} />
    </>
  );
}
