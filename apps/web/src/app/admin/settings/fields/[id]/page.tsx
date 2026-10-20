import type { CustomFieldDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../../settings-editor';
import { FieldForm } from '../field-form';

export const metadata: Metadata = { title: 'Edit custom field' };

export default async function EditCustomFieldPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const all = await adminFetch<CustomFieldDto[]>('/custom-fields');
  const field = all.find((f) => f.id === id);
  if (!field) notFound();
  if (!(await canEditSettings())) redirect(`/admin/settings/fields?entity=${field.entity}`);
  return (
    <>
      <PageHeader
        title={field.label}
        back={{ href: `/admin/settings/fields?entity=${field.entity}`, label: 'Custom fields' }}
      />
      <FieldForm
        entity={field.entity}
        field={field}
        others={all.filter((f) => f.entity === field.entity && f.id !== field.id)}
      />
    </>
  );
}
