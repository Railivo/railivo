import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_ENTITY_LABELS,
  type CustomFieldDto,
  type CustomFieldEntity,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../../settings-editor';
import { FieldForm } from '../field-form';

export const metadata: Metadata = { title: 'Add custom field' };

export default async function NewCustomFieldPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string }>;
}) {
  const raw = (await searchParams).entity;
  const entity: CustomFieldEntity = CUSTOM_FIELD_ENTITIES.includes(raw as CustomFieldEntity)
    ? (raw as CustomFieldEntity)
    : 'BILTY';
  if (!(await canEditSettings())) redirect(`/admin/settings/fields?entity=${entity}`);
  const others = await adminFetch<CustomFieldDto[]>(`/custom-fields?entity=${entity}`);
  return (
    <>
      <PageHeader
        title={`Add a field to ${CUSTOM_FIELD_ENTITY_LABELS[entity].toLowerCase()}`}
        back={{ href: `/admin/settings/fields?entity=${entity}`, label: 'Custom fields' }}
      />
      <FieldForm entity={entity} others={others} />
    </>
  );
}
