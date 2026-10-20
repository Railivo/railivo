import type { DispatchDto, HubDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requirePermission } from '@/lib/session';
import { EditDispatchForm } from '../../dispatch-form';

export const metadata: Metadata = { title: 'Edit dispatch' };

export default async function EditDispatchPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission(['loads', 'EDIT']);
  const { id } = await params;
  const [dispatch, hubs] = await Promise.all([
    adminFetch<DispatchDto>(`/hub-dispatches/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<HubDto[]>('/hubs'),
  ]);
  return (
    <>
      <PageHeader
        title={`Edit ${dispatch.number}`}
        back={{ href: `/admin/dispatches/${id}`, label: dispatch.number }}
      />
      <EditDispatchForm dispatch={dispatch} hubs={hubs} />
    </>
  );
}
