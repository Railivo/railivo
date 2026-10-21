import {
  type AgentAreaSummary,
  formatInr,
  type LoadDto,
  PAYMENT_TYPE_LABELS,
  type PhotoDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/app/admin/bilties/status-badge';
import { LoadStatusBadge } from '@/app/admin/loads/status-badge';
import { PhotoGrid, PhotoUploader } from '@/components/photos';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatDay } from '@/lib/dates';
import { requireAgentUser } from '@/lib/session';
import { checklistsFor } from '@/lib/workflow';
import { removeAgentPhotoAction, uploadAgentPhotoAction } from '../../photo-actions';
import { AgentStepForm } from './agent-load-forms';

export const metadata: Metadata = { title: 'Load' };

export default async function AgentLoadPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAgentUser()]);
  const [load, summary, photos] = await Promise.all([
    adminFetch<LoadDto>(`/agent/loads/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<AgentAreaSummary>('/agent/bilties'),
    adminFetch<PhotoDto[]>(`/agent/photos?loadId=${id}`).catch(() => [] as PhotoDto[]),
  ]);
  const myStationIds = new Set(summary.stations.map((s) => s.id));
  const myCodes = new Set(summary.stations.map((s) => s.code));
  const atOrigin = myStationIds.has(load.originStation.id);
  // At the destination, an agent sees only the bilties coming to their stations.
  const mine = atOrigin
    ? load.bilties
    : load.bilties.filter((b) => b.destinationCode && myCodes.has(b.destinationCode));
  const toReceive = mine.filter((b) => b.status === 'ARRIVED_AT_DESTINATION');
  const atDestination = mine.length > 0 && !atOrigin;

  let step: React.ReactNode = null;
  if (atOrigin && load.status === 'OPEN' && load.bilties.length) {
    step = (
      <>
        <p className="mb-3 text-sm text-slate-600">
          When all {load.totals.packages} packages are in the train, mark the load loaded.
        </p>
        <AgentStepForm
          loadId={id}
          step="loaded"
          label="Mark loaded"
          checklists={await checklistsFor('HANDED_TO_RAIL', 'AGENT')}
        />
      </>
    );
  } else if (atDestination && (load.status === 'LOADED' || load.status === 'IN_TRANSIT')) {
    // From "loaded", arriving also counts as departing, so both steps' checklists apply.
    const lists = await Promise.all(
      (load.status === 'LOADED'
        ? (['IN_TRANSIT', 'ARRIVED_AT_DESTINATION'] as const)
        : (['ARRIVED_AT_DESTINATION'] as const)
      ).map((s) => checklistsFor(s, 'AGENT')),
    );
    step = (
      <AgentStepForm
        loadId={id}
        step="arrived"
        label="Train has arrived"
        checklists={lists.flat()}
      />
    );
  } else if (atDestination && load.status === 'ARRIVED' && toReceive.length) {
    step = (
      <AgentStepForm
        loadId={id}
        step="receive"
        label="Mark ticked bilties received"
        bilties={toReceive}
        checklists={await checklistsFor('RECEIVED_AT_DESTINATION', 'AGENT')}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/agent/loads" className="text-sm text-slate-500 hover:text-slate-800">
        ← Loads
      </Link>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="font-mono text-lg font-semibold text-slate-900">{load.number}</h1>
          <p className="text-sm text-slate-600">
            {load.originStation.code} → {load.destinationStation?.code ?? 'several'}
            {load.trainNumber ? ` · Train ${load.trainNumber}` : ''}
            {load.departureDate ? ` · ${formatDay(load.departureDate)}` : ''}
          </p>
        </div>
        <LoadStatusBadge status={load.status} />
      </div>

      {step ? (
        <Card className="border-brand-200 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            Your next step
          </p>
          <div className="mt-2">{step}</div>
        </Card>
      ) : null}

      <Card className="p-4 text-sm">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
          <dt className="text-slate-500">Bilties</dt>
          <dd className="text-right">
            {mine.length} · {mine.reduce((n, b) => n + b.packages, 0)} pkg
          </dd>
          {load.loadedAt ? (
            <>
              <dt className="text-slate-500">Loaded</dt>
              <dd className="text-right">{formatDateTime(load.loadedAt)}</dd>
            </>
          ) : null}
          {load.arrivedAt ? (
            <>
              <dt className="text-slate-500">Arrived</dt>
              <dd className="text-right">{formatDateTime(load.arrivedAt)}</dd>
            </>
          ) : null}
        </dl>
      </Card>

      <div className="space-y-2">
        {mine.map((b) => (
          <Card key={b.id} className="p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono text-xs font-semibold">{b.number}</p>
              <StatusBadge status={b.status} />
            </div>
            <p className="mt-1 text-slate-600">
              {atOrigin ? b.consignorName : b.consigneeName} · {b.packages} pkg ·{' '}
              {formatKg(b.chargeableWeightGrams)}
            </p>
            {!atOrigin && b.paymentType === 'TO_PAY' && b.balancePaise > 0 ? (
              <p className="mt-1 font-semibold">Collect {formatInr(b.balancePaise)}</p>
            ) : !atOrigin ? (
              <p className="mt-1 text-slate-500">
                {PAYMENT_TYPE_LABELS[b.paymentType]}: nothing to collect
              </p>
            ) : null}
          </Card>
        ))}
      </div>
      <Card className="space-y-3 p-4">
        <p className="text-sm font-semibold text-slate-900">Load photos ({photos.length})</p>
        <p className="text-xs text-slate-500">
          Photos of the goods as loaded or as they arrived. The office sees them on this load.
        </p>
        {load.status !== 'CANCELLED' ? (
          <PhotoUploader
            target={{ kind: 'load', id }}
            defaultCategory={atOrigin ? 'LOADING' : 'ARRIVAL'}
            upload={uploadAgentPhotoAction}
          />
        ) : null}
        <PhotoGrid
          photos={photos}
          userId={user.id}
          remove={removeAgentPhotoAction}
          linkRecords={false}
        />
      </Card>
    </div>
  );
}
