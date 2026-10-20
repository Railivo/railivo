import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_ENTITY_LABELS,
  CUSTOM_FIELD_TYPE_LABELS,
  type CustomFieldDto,
  type CustomFieldEntity,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';

export const metadata: Metadata = { title: 'Custom fields' };

function entityFrom(value: string | undefined): CustomFieldEntity {
  return CUSTOM_FIELD_ENTITIES.includes(value as CustomFieldEntity)
    ? (value as CustomFieldEntity)
    : 'BILTY';
}

function where(f: CustomFieldDto) {
  return [
    f.showOnForm || f.type === 'FORMULA' ? 'Form' : null,
    f.showOnDetail ? 'Detail' : null,
    f.showOnPrint ? 'Print' : null,
    f.showOnReport ? 'Reports' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default async function CustomFieldsPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string }>;
}) {
  const entity = entityFrom((await searchParams).entity);
  const [fields, canEdit] = await Promise.all([
    adminFetch<CustomFieldDto[]>(`/custom-fields?entity=${entity}`),
    canEditSettings(),
  ]);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Custom fields"
        description="Add your own fields to bilties, customers, loads and other records: text, amounts, dates, choices or calculated formulas. Fields can appear only when a condition is true, or become required."
        actions={
          canEdit ? (
            <LinkButton href={`/admin/settings/fields/new?entity=${entity}`}>Add field</LinkButton>
          ) : null
        }
      />

      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Record type">
        {CUSTOM_FIELD_ENTITIES.map((e) => (
          <Link
            key={e}
            href={`/admin/settings/fields?entity=${e}`}
            aria-current={e === entity ? 'page' : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
              e === entity
                ? 'border-ink bg-ink text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {CUSTOM_FIELD_ENTITY_LABELS[e]}
          </Link>
        ))}
      </nav>

      {fields.length === 0 ? (
        <EmptyState
          title={`No custom fields on ${CUSTOM_FIELD_ENTITY_LABELS[entity].toLowerCase()} yet`}
        >
          {canEdit
            ? 'Add one to collect extra details, e.g. a PO number or insurance cover.'
            : null}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Field</Th>
              <Th>Type</Th>
              <Th>Rules</Th>
              <Th>Shown on</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => (
              <tr key={f.id} className="hover:bg-slate-50">
                <Td>
                  {canEdit ? (
                    <Link
                      href={`/admin/settings/fields/${f.id}`}
                      className="font-medium text-ink hover:underline"
                    >
                      {f.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{f.label}</span>
                  )}
                  <span className="block font-mono text-xs text-slate-500">{f.key}</span>
                </Td>
                <Td>
                  {CUSTOM_FIELD_TYPE_LABELS[f.type]}
                  {f.type === 'FORMULA' ? (
                    <span className="block max-w-xs truncate font-mono text-xs text-slate-500">
                      {f.formula}
                    </span>
                  ) : null}
                </Td>
                <Td className="text-xs text-slate-600">
                  {f.required ? <span className="block">Required</span> : null}
                  {f.showWhen ? (
                    <span className="block font-mono">show if {f.showWhen}</span>
                  ) : null}
                  {f.requiredWhen ? (
                    <span className="block font-mono">required if {f.requiredWhen}</span>
                  ) : null}
                  {!f.required && !f.showWhen && !f.requiredWhen ? '–' : null}
                </Td>
                <Td className="text-xs text-slate-600">{where(f) || '–'}</Td>
                <Td>{f.isActive ? <Badge tone="green">Active</Badge> : <Badge>Off</Badge>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
