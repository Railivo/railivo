import { BULK_COLUMNS, MAX_BULK_ROWS, type StationRef } from '@railivo/shared';
import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { BulkUpload } from './bulk-upload';

export const metadata: Metadata = { title: 'Book many' };

export default async function PortalBulkBook() {
  const stations = await adminFetch<StationRef[]>('/portal/stations');
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Book many at once"
        description={`Send up to ${MAX_BULK_ROWS} bookings in one file. Each becomes its own request; the office confirms the price and pickup for each.`}
        back={{ href: '/portal/book', label: 'Book one' }}
      />
      <BulkUpload stations={stations} />
      <Card className="p-5">
        <h2 className="mb-2 font-semibold text-ink">Columns</h2>
        <p className="mb-3 text-sm text-slate-600">
          Keep the template’s first row. The first six columns are needed; the rest are optional.
          Station codes:{' '}
          <span className="font-mono">{stations.map((s) => s.code).join(', ') || '—'}</span>.
        </p>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {BULK_COLUMNS.map((c, i) => (
            <li key={c.key}>
              <span className="font-mono text-xs text-slate-500">{c.key}</span> · {c.label}
              {i < 6 ? <span className="text-red-600"> *</span> : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
