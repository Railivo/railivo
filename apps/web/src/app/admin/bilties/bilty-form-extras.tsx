'use client';

import {
  calculateDemurrage,
  DEMURRAGE_UNITS,
  type DemurrageUnit,
  formatInr,
  paiseToRupeesInput,
} from '@railivo/shared';
import { useState } from 'react';
import { Hint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import { readKg, readRupees } from '@/lib/amounts';

/** Goods lines as typed: weight in kg. */
export interface GoodsRow {
  key: string;
  description: string;
  packing: string;
  packages: string;
  weightKg: string;
  hsnCode: string;
}

const input =
  'block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-black/5';

export function goodsPayload(rows: GoodsRow[]) {
  return rows
    .filter((r) => r.description.trim())
    .map((r) => ({
      description: r.description.trim(),
      packing: r.packing.trim() || undefined,
      packages: r.packages.trim() ? Number(r.packages) : undefined,
      weightGrams: readKg(r.weightKg).grams ?? undefined,
      hsnCode: r.hsnCode.trim() || undefined,
    }));
}

/**
 * Several kinds of goods on one bilty, each with an HSN code. The bilty's packages and weights
 * above stay the totals freight is worked out on.
 */
export function GoodsLines({
  rows,
  onChange,
  error,
  totalPackages,
}: {
  rows: GoodsRow[];
  onChange: (rows: GoodsRow[]) => void;
  error?: string;
  totalPackages: number;
}) {
  const set = (key: string, patch: Partial<GoodsRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const counted = rows.filter((r) => r.packages.trim());
  const sum = counted.reduce((s, r) => s + (Number(r.packages) || 0), 0);
  const mismatch = counted.length === rows.length && rows.length > 0 && sum !== totalPackages;

  return (
    <div className="mt-5">
      <p className="flex items-center gap-1 text-sm font-medium text-slate-700">
        Goods lines
        <Hint>
          Use when one consignment has different goods, e.g. hardware and paint, each with its own
          HSN code. They print on the bilty. If every line has a package count, they must add up to
          the packages above.
        </Hint>
      </p>
      {rows.length ? (
        <div className="mt-2 space-y-2">
          <div className="hidden grid-cols-[1fr_8rem_5rem_6rem_6rem_auto] gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid">
            <span>Description</span>
            <span>Packing</span>
            <span>Pkgs</span>
            <span>Weight kg</span>
            <span>HSN</span>
            <span />
          </div>
          {rows.map((r) => (
            <div key={r.key} className="grid gap-2 sm:grid-cols-[1fr_8rem_5rem_6rem_6rem_auto]">
              <input
                value={r.description}
                onChange={(e) => set(r.key, { description: e.target.value })}
                placeholder="e.g. Hardware fittings"
                aria-label="Goods description"
                className={input}
              />
              <input
                value={r.packing}
                onChange={(e) => set(r.key, { packing: e.target.value })}
                placeholder="Box"
                aria-label="Packing"
                className={input}
              />
              <input
                value={r.packages}
                inputMode="numeric"
                onChange={(e) => set(r.key, { packages: e.target.value.replace(/\D/g, '') })}
                aria-label="Packages"
                className={input}
              />
              <input
                value={r.weightKg}
                inputMode="decimal"
                onChange={(e) => set(r.key, { weightKg: e.target.value })}
                aria-label="Weight in kg"
                className={input}
              />
              <input
                value={r.hsnCode}
                inputMode="numeric"
                onChange={(e) => set(r.key, { hsnCode: e.target.value.replace(/\D/g, '') })}
                placeholder="7318"
                aria-label="HSN code"
                className={input}
              />
              <button
                type="button"
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                className={buttonClass('secondary')}
                aria-label={`Remove ${r.description || 'line'}`}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {mismatch ? (
        <p className="mt-1 text-xs text-amber-800">
          Lines add up to {sum} packages; the bilty says {totalPackages}.
        </p>
      ) : null}
      {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}
      <button
        type="button"
        onClick={() =>
          onChange([
            ...rows,
            {
              key: `g-${Date.now()}`,
              description: '',
              packing: '',
              packages: '',
              weightKg: '',
              hsnCode: '',
            },
          ])
        }
        className="mt-2 rounded-xl border border-dashed border-slate-400 px-3 py-2 text-sm text-slate-700"
      >
        + Add a goods line
      </button>
    </div>
  );
}

/** Works out a waiting charge and adds it as an extra charge the user can still change. */
export function DemurrageCalculator({
  onAdd,
}: {
  onAdd: (charge: { amount: string; note: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState('');
  const [unit, setUnit] = useState<DemurrageUnit>('HOUR');
  const [free, setFree] = useState('24');
  const [reportedAt, setReportedAt] = useState('');
  const [loadedAt, setLoadedAt] = useState('');

  if (!open) {
    return (
      <span className="ml-2 inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-xl border border-dashed border-slate-400 px-3 py-2 text-sm text-slate-700"
        >
          Demurrage calculator
        </button>
        <Hint>
          Works out a waiting charge from the time the vehicle reported to the time it was loaded,
          after the free time, and adds it as a charge you can still change.
        </Hint>
      </span>
    );
  }
  const ratePaise = readRupees(rate).paise ?? 0;
  const result =
    reportedAt && loadedAt && ratePaise
      ? calculateDemurrage({
          ratePaise,
          unit,
          freeHours: Number(free) || 0,
          reportedAt: new Date(reportedAt).toISOString(),
          loadedAt: new Date(loadedAt).toISOString(),
        })
      : null;

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-canvas/60 p-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm font-medium text-slate-700">
          Rate (₹)
          <input
            value={rate}
            inputMode="decimal"
            onChange={(e) => setRate(e.target.value)}
            className={`${input} mt-1`}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Per
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value as DemurrageUnit)}
            className={`${input} mt-1`}
          >
            {DEMURRAGE_UNITS.map((u) => (
              <option key={u} value={u}>
                {u === 'HOUR' ? 'Hour' : 'Day (started)'}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Free hours
          <input
            value={free}
            inputMode="numeric"
            onChange={(e) => setFree(e.target.value)}
            className={`${input} mt-1`}
          />
        </label>
        <span />
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">
          Reported at
          <input
            type="datetime-local"
            value={reportedAt}
            onChange={(e) => setReportedAt(e.target.value)}
            className={`${input} mt-1`}
          />
        </label>
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">
          Loaded at
          <input
            type="datetime-local"
            value={loadedAt}
            onChange={(e) => setLoadedAt(e.target.value)}
            className={`${input} mt-1`}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-700">
          {result
            ? `Waited ${result.waitedHours} h → ${result.units} ${unit === 'HOUR' ? 'hour' : 'day'}${result.units === 1 ? '' : 's'} × ${formatInr(ratePaise)} = ${formatInr(result.amountPaise)}`
            : 'Enter the rate and both times.'}
        </span>
        <button
          type="button"
          disabled={!result?.amountPaise}
          onClick={() => {
            if (!result) return;
            onAdd({
              amount: paiseToRupeesInput(result.amountPaise),
              note: `${result.units} ${unit === 'HOUR' ? 'h' : 'day'} × ${formatInr(ratePaise)} after ${free} h free`,
            });
            setOpen(false);
          }}
          className={buttonClass('primary')}
        >
          Add as charge
        </button>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass('secondary')}>
          Close
        </button>
      </div>
    </div>
  );
}
