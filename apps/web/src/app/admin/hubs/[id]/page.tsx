import type { HubDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requirePermission } from '@/lib/session';
import { loadHubFormData } from '../form-data';
import { HubForm } from '../hub-form';

export const metadata: Metadata = { title: 'Edit loading hub' };

export default async function EditHubPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission(['masters', 'EDIT']);
  const { id } = await params;
  const [hub, data] = await Promise.all([
    adminFetch<HubDto>(`/hubs/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    loadHubFormData(),
  ]);
  return (
    <>
      <PageHeader title={hub.name} back={{ href: '/admin/hubs', label: 'Loading hubs' }} />
      <HubForm hub={hub} {...data} />
    </>
  );
}
