import {
  REQUIREMENT_SOURCE_LABELS,
  REQUIREMENT_STATUS_LABELS,
  REQUIREMENT_STATUSES,
  type RequirementDto,
  type RequirementStatus,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDateTime, formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { RequirementStatusBadge } from './status-badge';

export const metadata: Metadata = { title: 'Requirements' };

const EMPTY: Record<RequirementStatus, string> = {
  NEW: 'Nothing waiting. New requests from the counter, phone or website land here first.',
  ASSIGNED: 'Nothing with a leaseholder or agent right now.',
  BOOKED: 'No requirement has become a bilty yet.',
  DECLINED: 'Nothing declined.',
};

export default async function RequirementsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: asked } = await searchParams;
  const status: RequirementStatus = REQUIREMENT_STATUSES.includes(asked as RequirementStatus)
    ? (asked as RequirementStatus)
    : 'NEW';
  const [rows, canEdit] = await Promise.all([
    adminFetch<RequirementDto[]>(`/requirements?status=${status}`),
    userCan('bilties', 'EDIT'),
  ]);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Requirements"
        description="Every request to move goods comes here first. Give each one to a leaseholder or agent, then book it as a bilty."
        actions={
          canEdit ? <LinkButton href="/admin/requirements/new">New requirement</LinkButton> : null
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {REQUIREMENT_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/requirements?status=${s}`}
            aria-current={s === status ? 'page' : undefined}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              s === status
                ? 'bg-ink text-white shadow-float'
                : 'bg-white text-slate-700 shadow-soft hover:text-ink'
            }`}
          >
            {REQUIREMENT_STATUS_LABELS[s]}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState title={`No ${REQUIREMENT_STATUS_LABELS[status].toLowerCase()} requirements`}>
          {EMPTY[status]}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Number</Th>
              <Th>Route</Th>
              <Th>Customer</Th>
              <Th>Goods</Th>
              <Th>{status === 'NEW' ? 'Came' : status === 'BOOKED' ? 'Bilty' : 'With'}</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link
                    href={`/admin/requirements/${r.id}`}
                    className="font-mono font-semibold text-ink hover:underline"
                  >
                    {r.number}
                  </Link>
                  <div className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</div>
                </Td>
                <Td>
                  {r.route}
                  {r.wantedBy ? (
                    <div className="text-xs text-slate-500">by {formatDay(r.wantedBy)}</div>
                  ) : null}
                </Td>
                <Td>
                  {r.customerName}
                  {r.pickup ? <div className="text-xs text-slate-500">Pickup</div> : null}
                </Td>
                <Td>
                  {[
                    r.packages ? `${r.packages} pkgs` : null,
                    r.weightGrams ? formatKg(r.weightGrams) : null,
                    r.goods,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </Td>
                <Td>
                  {status === 'NEW'
                    ? REQUIREMENT_SOURCE_LABELS[r.source]
                    : status === 'BOOKED' && r.bilty
                      ? r.bilty.number
                      : (r.assignee?.name ?? '—')}
                </Td>
                <Td>
                  <RequirementStatusBadge status={r.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
