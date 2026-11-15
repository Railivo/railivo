'use client';

import {
  type BulkParseResult,
  bulkTemplateCsv,
  parseBulkBooking,
  type StationRef,
} from '@railivo/shared';
import { useState, useTransition } from 'react';
import { buttonClass, Card } from '@/components/ui';
import { portalBulkAction } from './actions';

/** Choose a CSV file, see each row checked, then send the good ones (decision 0055). */
export function BulkUpload({ stations }: { stations: StationRef[] }) {
  const [result, setResult] = useState<BulkParseResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const good = result?.rows.filter((r) => r.input) ?? [];
  const bad = result?.rows.filter((r) => !r.input) ?? [];

  async function read(file: File | undefined) {
    setError(undefined);
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setResult({ fileError: 'The file is too large. Keep it under 1 MB.', rows: [] });
      return;
    }
    setFileName(file.name);
    setResult(parseBulkBooking(await file.text(), stations));
  }

  function template() {
    const url = URL.createObjectURL(new Blob([bulkTemplateCsv()], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'railivo-bulk-booking.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function send() {
    start(async () => {
      const res = await portalBulkAction(good.map((r) => r.input));
      if (res?.error) setError(res.error);
    });
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={template} className={buttonClass('secondary')}>
          Download template
        </button>
        <label className={`${buttonClass('primary')} cursor-pointer`}>
          Choose CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => read(e.target.files?.[0])}
          />
        </label>
        {fileName ? <span className="text-sm text-slate-600">{fileName}</span> : null}
      </div>
      <p className="text-sm text-slate-600">
        Fill the template in Excel or Google Sheets, one row per shipment, and save it as CSV.
      </p>

      {result?.fileError ? (
        <p role="alert" className="text-sm text-red-600">
          {result.fileError}
        </p>
      ) : null}

      {result && !result.fileError ? (
        <>
          <p className="text-sm font-medium text-ink">
            {good.length} ready to send
            {bad.length ? `, ${bad.length} need fixing (they are left out)` : ''}.
          </p>
          <div className="max-h-96 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Line</th>
                  <th className="px-3 py-2">Booking</th>
                  <th className="px-3 py-2">Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.rows.map((r) => (
                  <tr key={r.line}>
                    <td className="px-3 py-2 tabular-nums text-slate-500">{r.line}</td>
                    <td className="px-3 py-2">{r.summary}</td>
                    <td className="px-3 py-2">
                      {r.input ? (
                        <span className="text-green-700">Ready</span>
                      ) : (
                        <span className="text-red-600">{r.errors.join('; ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {good.length ? (
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>I confirm none of these goods are on the prohibited list.</span>
              </label>
              <button
                type="button"
                disabled={!agreed || pending}
                onClick={send}
                className={buttonClass('primary')}
              >
                {pending
                  ? 'Sending…'
                  : `Send ${good.length} booking${good.length === 1 ? '' : 's'}`}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
