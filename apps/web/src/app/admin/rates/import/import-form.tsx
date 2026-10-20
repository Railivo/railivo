'use client';

import { formatInr, type RateImportPreview } from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { Badge, buttonClass, Card } from '@/components/ui';
import { type ImportState, rateImportAction } from '../actions';

function Summary({ result, done }: { result: RateImportPreview; done: boolean }) {
  const total = result.newRates + result.changedRates.length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['New stations', result.newStations.length],
          ['New rates', result.newRates],
          ['Changed rates', result.changedRates.length],
          ['Unchanged', result.unchangedRates],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
          </Card>
        ))}
      </div>

      {done ? (
        <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
          Imported. {total} rate{total === 1 ? '' : 's'} saved
          {result.newStations.length ? ` and ${result.newStations.length} stations created` : ''}.{' '}
          <Link href="/admin/rates" className="font-semibold underline">
            View rates
          </Link>
        </p>
      ) : null}

      {result.newStations.length > 0 ? (
        <details className="rounded-lg border border-slate-200 bg-white p-4" open={!done}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">
            Stations {done ? 'created' : 'to be created'} ({result.newStations.length})
          </summary>
          <p className="mt-2 text-xs text-slate-500">
            Names and cities are taken from the chart. You can correct them on the Stations page
            afterwards.
          </p>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {result.newStations.map((s) => (
              <li key={s.code}>
                <span className="font-mono font-semibold">{s.code}</span> {s.name}
                {s.city !== s.name ? <span className="text-slate-500">, {s.city}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {result.changedRates.length > 0 ? (
        <details className="rounded-lg border border-amber-200 bg-white p-4" open={!done}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">
            Rates {done ? 'changed' : 'that will change'} ({result.changedRates.length})
          </summary>
          <ul className="mt-2 space-y-1 text-sm">
            {result.changedRates.map((c) => (
              <li key={`${c.origin}-${c.destination}`} className="font-mono">
                {c.origin} → {c.destination}: {formatInr(c.fromPaise)} → {formatInr(c.toPaise)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {result.skipped.length > 0 ? (
        <details className="rounded-lg border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">
            Lines skipped ({result.skipped.length})
          </summary>
          <ul className="mt-2 space-y-1 text-sm">
            {result.skipped.map((s) => (
              <li key={s.lineNumber}>
                <Badge tone={s.reason === 'No rate given' ? 'amber' : 'slate'}>{s.reason}</Badge>{' '}
                <span className="text-slate-500">Line {s.lineNumber}:</span>{' '}
                <span className="font-mono text-xs">{s.text}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {result.warnings.length > 0 ? (
        <details className="rounded-lg border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">
            Warnings ({result.warnings.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function ImportForm() {
  const [state, action] = useActionState<ImportState, FormData>(rateImportAction, {});
  const [text, setText] = useState('');
  const [lastState, setLastState] = useState(state);

  // After "Import", clear the box; after "Preview", keep what was pasted.
  if (state !== lastState) {
    setLastState(state);
    if (state.text !== undefined) setText(state.text);
  }

  const preview = state.preview;
  const changes = preview ? preview.newRates + preview.changedRates.length : 0;

  return (
    <div className="max-w-5xl space-y-6">
      <Card className="p-6">
        <form action={action} className="space-y-4">
          <FormAlert state={state} />
          <div>
            <label htmlFor="text" className="block text-sm font-medium text-slate-700">
              Rate chart
            </label>
            <p className="mt-1 text-xs text-slate-500">
              Copy the rows from Excel or Google Sheets and paste them here. Columns: FROM, STN
              CODE, TO, STN CODE, RATE per kg. Optional extra columns: cost per kg, minimum charge.
              Several codes in one cell (e.g. HWH/SHM) each get the same rate.
            </p>
            <textarea
              id="text"
              name="text"
              rows={12}
              value={text}
              onChange={(event) => setText(event.target.value)}
              spellCheck={false}
              placeholder={'RAJKOT\tRJT\tAHMEDABAD\tADI\t5\nRAJKOT\tRJT\tKOLKATTA\tHWH/SHM\t25'}
              className="mt-2 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              name="intent"
              value="preview"
              variant="secondary"
              pendingText="Checking…"
              hint="Reads what you pasted and shows what would be added or changed. Nothing is saved yet."
            >
              Preview
            </SubmitButton>
            {preview && changes > 0 ? (
              <SubmitButton
                name="intent"
                value="apply"
                pendingText="Importing…"
                hint="Saves the rates shown in the preview. Existing rates for the same routes are updated; the change is recorded."
              >
                Import {changes} rate{changes === 1 ? '' : 's'}
              </SubmitButton>
            ) : null}
            <Link href="/admin/rates" className={buttonClass('secondary')}>
              Back to rates
            </Link>
          </div>
          {preview && changes === 0 ? (
            <p className="text-sm text-slate-500">
              Nothing to import: every rate is already up to date.
            </p>
          ) : null}
        </form>
      </Card>

      {preview ? <Summary result={preview} done={false} /> : null}
      {state.applied ? <Summary result={state.applied} done /> : null}
    </div>
  );
}
