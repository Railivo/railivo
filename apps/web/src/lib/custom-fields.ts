import 'server-only';
import type { CustomFieldDto, CustomFieldEntity } from '@railivo/shared';
import { adminFetch } from './admin';

/** The company's active custom fields for one kind of record. */
export async function customFieldsFor(entity: CustomFieldEntity): Promise<CustomFieldDto[]> {
  const defs = await adminFetch<CustomFieldDto[]>(`/custom-fields?entity=${entity}`).catch(
    () => [] as CustomFieldDto[],
  );
  return defs.filter((d) => d.isActive);
}
