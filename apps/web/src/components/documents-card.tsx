'use client';

import {
  DOCUMENT_KIND_LABELS,
  DOCUMENT_KINDS,
  type DocumentDto,
  type DocumentOwner,
} from '@railivo/shared';
import { FileText } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import { removeDocumentAction, uploadDocumentAction } from '@/app/admin/document-actions';
import { Hint } from './hint';
import { buttonClass, Card } from './ui';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';
const istDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const size = (bytes: number) =>
  bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

/** The documents on one record, and a form to add another. */
export function DocumentsCard({
  ownerType,
  ownerId,
  documents,
  canEdit,
  canRemoveAny,
  userId,
  revalidate,
}: {
  ownerType: DocumentOwner;
  ownerId: string;
  documents: DocumentDto[];
  canEdit: boolean;
  canRemoveAny: boolean;
  userId: string;
  revalidate: string;
}) {
  const [state, action, pending] = useActionState(uploadDocumentAction.bind(null, revalidate), {});
  const today = istDay(new Date().toISOString());

  return (
    <Card className="mt-6 space-y-4 p-5">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        Documents ({documents.length})
        <Hint>
          KYC and other papers: PAN, GST certificate, ID proof, agreements, cancelled cheque. They
          are private: only people who can see this record open them, through links that expire. For
          Aadhaar, keep only a masked copy (last 4 digits).
        </Hint>
      </p>
      {documents.length ? (
        <ul className="divide-y divide-slate-100">
          {documents.map((d) => (
            <DocumentRow
              key={d.id}
              d={d}
              canRemove={
                canEdit &&
                (canRemoveAny || (d.uploadedById === userId && istDay(d.createdAt) === today))
              }
              revalidate={revalidate}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No documents yet.</p>
      )}
      {canEdit ? (
        <form
          key={state.success}
          action={action}
          className="grid gap-3 rounded-xl border border-dashed border-slate-300 p-3 sm:grid-cols-2"
        >
          <input type="hidden" name="ownerType" value={ownerType} />
          <input type="hidden" name="ownerId" value={ownerId} />
          <label className="block text-sm font-medium text-slate-700">
            Document
            <select name="kind" defaultValue="PAN" className={input}>
              {DOCUMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {DOCUMENT_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Number on it (optional)
            <input name="number" maxLength={40} placeholder="e.g. PAN or GSTIN" className={input} />
          </label>
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            File
            <input
              name="file"
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              required
              className={`${input} file:mr-3 file:rounded-full file:border-0 file:bg-slate-100 file:px-3 file:py-1`}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            Note (optional)
            <input name="note" maxLength={200} className={input} />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={pending} className={buttonClass('primary')}>
              {pending ? 'Uploading…' : 'Add document'}
            </button>
            <span className="text-xs text-slate-500">PDF or photo, up to 10 MB.</span>
            {state.error ? <span className="text-sm text-red-700">{state.error}</span> : null}
            {state.success ? <span className="text-sm text-green-700">{state.success}</span> : null}
          </div>
        </form>
      ) : null}
    </Card>
  );
}

function DocumentRow({
  d,
  canRemove,
  revalidate,
}: {
  d: DocumentDto;
  canRemove: boolean;
  revalidate: string;
}) {
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [busy, start] = useTransition();
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <a
        href={d.url}
        target="_blank"
        rel="noreferrer"
        className="flex min-w-0 items-center gap-2 font-medium text-brand-700 hover:underline"
      >
        <FileText className="size-4 shrink-0" aria-hidden />
        <span className="truncate">
          {DOCUMENT_KIND_LABELS[d.kind]}
          {d.number ? ` · ${d.number}` : ''}
        </span>
      </a>
      <span className="text-xs text-slate-500">
        {size(d.sizeBytes)} · {d.uploadedByName ?? '–'} ·{' '}
        {new Date(d.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        {d.note ? ` · ${d.note}` : ''}
      </span>
      {canRemove ? (
        removing ? (
          <span className="flex w-full flex-wrap items-center gap-2">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why remove it?"
              aria-label="Reason for removing"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={busy || reason.trim().length < 3}
              onClick={() =>
                start(async () => {
                  const res = await removeDocumentAction(d.id, reason, revalidate);
                  if (res.error) setError(res.error);
                })
              }
              className={buttonClass('danger')}
            >
              Remove
            </button>
            <button type="button" onClick={() => setRemoving(false)} className="text-sm underline">
              Keep
            </button>
            {error ? <span className="text-red-700">{error}</span> : null}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setRemoving(true)}
            title="Takes it off this record. It is kept on file with your reason."
            className="text-xs text-red-600 underline"
          >
            Remove
          </button>
        )
      ) : null}
    </li>
  );
}
