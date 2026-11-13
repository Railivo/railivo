import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { requirePermission } from '@/lib/session';
import { loadRequirementFormData } from '../form-data';
import { RequirementForm } from '../requirement-form';

export const metadata: Metadata = { title: 'New requirement' };

export default async function NewRequirementPage() {
  await requirePermission(['bilties', 'EDIT']);
  const data = await loadRequirementFormData();
  return (
    <>
      <PageHeader
        title="New requirement"
        description="A customer wants goods moved. Take it down here; the office then gives it to a leaseholder or agent and books it."
        back={{ href: '/admin/requirements', label: 'Requirements' }}
      />
      <RequirementForm {...data} />
    </>
  );
}
