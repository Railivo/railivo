import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { requirePermission } from '@/lib/session';
import { loadHubFormData } from '../form-data';
import { HubForm } from '../hub-form';

export const metadata: Metadata = { title: 'Add loading hub' };

export default async function NewHubPage() {
  await requirePermission(['masters', 'EDIT']);
  const data = await loadHubFormData();
  return (
    <>
      <PageHeader title="Add loading hub" back={{ href: '/admin/hubs', label: 'Loading hubs' }} />
      <HubForm {...data} />
    </>
  );
}
