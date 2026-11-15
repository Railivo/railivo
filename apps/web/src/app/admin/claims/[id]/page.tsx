import {
  CLAIM_KIND_LABELS,
  type ClaimDto,
  can,
  formatInr,
  paiseToRupeesInput,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ClaimStatusBadge } from '@/components/claim-status-badge';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { InvestigateForm, RejectForm, SettleForm } from '../claim-forms';

export const metadata: Metadata = { title: 'Claim' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const c = await adminFetch<ClaimDto>(`/claims/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const closed = c.status === 'SETTLED' || c.status === 'REJECTED';
  const canEdit = can(user.permissions, 'bilties', 'EDIT');
  const canClose = can(user.permissions, 'bilties', 'FULL');
  return (
    <div className="max-w-5xl">
      <PageHeader
        title={`Claim ${c.number}`}
        description={`${CLAIM_KIND_LABELS[c.kind]} · raised ${formatDateTime(c.createdAt)}`}
        back={{ href: `/admin/claims?status=${c.status}`, label: 'Claims' }}
        actions={<ClaimStatusBadge status={c.status} />}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="p-6">
          <dl className="divide-y divide-slate-100">
            <Row label="Bilty">
              <Link
                href={`/admin/bilties/${c.bilty.id}`}
                className="font-mono font-semibold text-brand-700 hover:underline"
              >
                {c.bilty.number}
              </Link>
            </Row>
            <Row label="Customer">
              {c.party ? (
                <Link href={`/admin/parties/${c.party.id}`} className="hover:underline">
                  {c.party.name}
                </Link>
              ) : (
                '—'
              )}
            </Row>
            <Row label="Raised by">
              {c.raisedBy === 'CUSTOMER' ? 'The customer, from their portal' : 'The office'}
              {c.raisedByName ? ` · ${c.raisedByName}` : ''}
            </Row>
            <Row label="What happened">{CLAIM_KIND_LABELS[c.kind]}</Row>
            <Row label="Details">
              <span className="whitespace-pre-line">{c.description}</span>
            </Row>
            <Row label="Asked for">
              {c.claimedPaise != null ? formatInr(c.claimedPaise) : 'Not said'}
            </Row>
            {c.investigationNote ? <Row label="Office note">{c.investigationNote}</Row> : null}
            {c.status === 'SETTLED' ? (
              <Row label="Settled">
                {formatInr(c.settledPaise ?? 0)} · {c.resolution}
              </Row>
            ) : null}
            {c.status === 'REJECTED' ? <Row label="Rejected">{c.resolution}</Row> : null}
            {c.resolvedAt ? <Row label="Closed">{formatDateTime(c.resolvedAt)}</Row> : null}
          </dl>
        </Card>
        {closed ? null : (
          <div className="space-y-4">
            {c.status === 'OPEN' && canEdit ? <InvestigateForm id={c.id} /> : null}
            {canClose ? (
              <>
                <SettleForm
                  id={c.id}
                  claimedRupees={c.claimedPaise != null ? paiseToRupeesInput(c.claimedPaise) : ''}
                />
                <RejectForm id={c.id} />
              </>
            ) : (
              <p className="text-sm text-slate-500">
                Settling or rejecting a claim needs Bilties: Full access.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
