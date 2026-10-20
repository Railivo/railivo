import { type CustomFieldDto, displayCustomValue, type StoredCustomValues } from '@railivo/shared';
import { Card } from './ui';

/** A record's custom field values for its detail page (fields marked "show on detail"). */
export function CustomFieldValues({
  defs,
  values,
  title = 'More details',
}: {
  defs: CustomFieldDto[];
  values: StoredCustomValues;
  title?: string;
}) {
  const shown = defs.filter(
    (d) => d.isActive && d.showOnDetail && values[d.key] !== undefined && values[d.key] !== null,
  );
  if (!shown.length) return null;
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">
        {shown.map((d) => (
          <div
            key={d.key}
            className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm"
          >
            <dt className="text-slate-500">{d.label}</dt>
            <dd className="text-right text-ink">{displayCustomValue(d, values[d.key])}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
