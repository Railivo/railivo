import {
  CLAIM_STATUS_LABELS,
  EXCEPTION_KIND_HINTS,
  EXCEPTION_KIND_LABELS,
  EXCEPTION_KINDS,
  type ExceptionKind,
  type ExceptionsDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';

export const metadata: Metadata = { title: 'Exceptions' };

/** How long it has waited, in hours or days. */
function waited(since: string) {
  const hours = Math.floor((Date.now() - new Date(since).getTime()) / 3_600_000);
  return hours >= 48 ? `${Math.floor(hours / 24)} days` : `${hours} h`;
}

export default async function ExceptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  const { kind: asked } = await searchParams;
  const kind: ExceptionKind = EXCEPTION_KINDS.includes(asked as ExceptionKind)
    ? (asked as ExceptionKind)
    : 'DELIVERY_FAILED';
  const { counts, rows } = await adminFetch<ExceptionsDto>(`/bilties/exceptions?kind=${kind}`);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Exceptions"
        description="Bilties that are stuck or have a problem, longest waiting first. Open one to act on it."
      />
      <div className="mb-2 flex flex-wrap gap-2">
        {EXCEPTION_KINDS.map((k) => (
          <Link
            key={k}
            href={`/admin/exceptions?kind=${k}`}
            aria-current={k === kind ? 'page' : undefined}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              k === kind
                ? 'bg-ink text-white shadow-float'
                : 'bg-white text-slate-700 shadow-soft hover:text-ink'
            }`}
          >
            {EXCEPTION_KIND_LABELS[k]}
            {counts[k] ? <span className="ml-1.5 tabular-nums opacity-75">{counts[k]}</span> : null}
          </Link>
        ))}
      </div>
      <p className="mb-4 text-sm text-slate-600">{EXCEPTION_KIND_HINTS[kind]}</p>
      {rows.length === 0 ? (
        <EmptyState title={`Nothing ${EXCEPTION_KIND_LABELS[kind].toLowerCase()}`}>
          Bilties show up here by themselves when they get into this state.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Bilty</Th>
              <Th>Route</Th>
              <Th>Sender → receiver</Th>
              <Th>Waiting</Th>
              <Th>Why</Th>
              <Th>Claim</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link
                    href={`/admin/bilties/${r.id}`}
                    className="font-mono font-semibold text-ink hover:underline"
                  >
                    {r.number}
                  </Link>
                  <div className="text-xs text-slate-500">{r.packages} pkgs</div>
                </Td>
                <Td>{r.route}</Td>
                <Td>
                  {r.consignorName} → {r.consigneeName}
                  {r.consigneeMobile ? (
                    <div className="text-xs text-slate-500">{r.consigneeMobile}</div>
                  ) : null}
                </Td>
                <Td>
                  {waited(r.since)}
                  <div className="text-xs text-slate-500">{formatDateTime(r.since)}</div>
                </Td>
                <Td>
                  {r.note ?? '—'}
                  {r.by ? <div className="text-xs text-slate-500">{r.by}</div> : null}
                </Td>
                <Td>
                  {r.claim ? (
                    <Link href={`/admin/claims/${r.claim.id}`} className="hover:underline">
                      <span className="font-mono text-xs">{r.claim.number}</span>
                      <div className="text-xs text-slate-500">
                        {CLAIM_STATUS_LABELS[r.claim.status]}
                      </div>
                    </Link>
                  ) : (
                    '—'
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
