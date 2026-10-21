'use client';

import {
  isNumberColumn,
  REPORT_PERIOD_LABELS,
  REPORT_PERIODS,
  type ReportColumn,
  type ReportPeriod,
  type SavedReportDto,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { Hint } from '@/components/hint';
import type { FormState } from '@/lib/forms';
import { saveReportAction } from './saved-actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm text-slate-900';

/**
 * "Customise and save": a report's columns (show, order, rename), which rows, grouping and
 * sorting, and its filters with a rolling period. Opens closed unless editing.
 */
export function ReportBuilder({
  reportKey,
  columns,
  filters,
  saved,
  canShare,
}: {
  reportKey: string;
  /** The report's own columns, as it runs without a layout. */
  columns: ReportColumn[];
  /** The filters on screen now (or the saved ones), kept with the report. */
  filters: Record<string, string | undefined>;
  saved?: SavedReportDto;
  canShare: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveReportAction.bind(null, saved?.id ?? null, reportKey),
    {},
  );
  const [period, setPeriod] = useState<ReportPeriod>(saved?.filters.period ?? 'this_month');
  const [groupBy, setGroupBy] = useState(saved?.layout.groupBy ?? '');
  const layoutCols = saved?.layout.columns ?? [];
  const chosen = new Map(layoutCols.map((c, i) => [c.key, { ...c, order: i + 1 }]));
  // Saved order first, then the rest as the report has them.
  const ordered = layoutCols.length
    ? [
        ...layoutCols
          .map((c) => columns.find((x) => x.key === c.key))
          .filter((c): c is ReportColumn => Boolean(c)),
        ...columns.filter((c) => !chosen.has(c.key)),
      ]
    : columns;
  const groupable = columns.filter((c) => !isNumberColumn(c));
  const group = columns.find((c) => c.key === groupBy);
  const passOn = ['branchId', 'mode', 'stationId', 'partyId', 'agentId', 'groupBy', 'side'];

  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      {passOn.map((k) =>
        filters[k] ? <input key={k} type="hidden" name={k} value={filters[k]} /> : null,
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Name
          <input
            name="name"
            required
            defaultValue={saved?.name}
            placeholder="e.g. Howrah bookings this month"
            className={input}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Description (optional)
          <input name="description" defaultValue={saved?.description} className={input} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          <span className="flex items-center gap-1.5">
            Period
            <Hint>
              A rolling period moves with the calendar: “This month” always shows the current month.
              Choose fixed dates to keep exactly the period you picked.
            </Hint>
          </span>
          <select
            name="period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
            className={input}
          >
            {REPORT_PERIODS.map((p) => (
              <option key={p} value={p}>
                {REPORT_PERIOD_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        {period === 'custom' ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm font-medium text-slate-700">
              From
              <input
                type="date"
                name="from"
                defaultValue={saved?.filters.from ?? filters.from}
                className={input}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              To
              <input
                type="date"
                name="to"
                defaultValue={saved?.filters.to ?? filters.to}
                className={input}
              />
            </label>
          </div>
        ) : (
          <div />
        )}
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-slate-800">Columns</legend>
        <p className="text-xs text-slate-500">
          Untick to hide, type a new heading to rename, and number them to change the order.
          {groupBy ? ' When grouped, only the group, Rows and number columns show.' : ''}
        </p>
        <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {ordered.map((col, i) => {
            const c = chosen.get(col.key);
            return (
              <div
                key={col.key}
                className="grid grid-cols-[auto_1fr_4.5rem] items-center gap-2 px-3 py-1.5 sm:grid-cols-[auto_12rem_1fr_4.5rem]"
              >
                <input type="hidden" name="columnKey" value={col.key} />
                <input
                  type="checkbox"
                  name={`show:${col.key}`}
                  defaultChecked={layoutCols.length ? Boolean(c) : true}
                  aria-label={`Show ${col.label}`}
                  className="h-4 w-4"
                />
                <span className="hidden text-sm text-slate-700 sm:block">{col.label}</span>
                <input
                  name={`label:${col.key}`}
                  defaultValue={c?.label ?? ''}
                  placeholder={col.label}
                  aria-label={`Heading for ${col.label}`}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                />
                <input
                  name={`order:${col.key}`}
                  defaultValue={c?.order ?? i + 1}
                  inputMode="numeric"
                  aria-label={`Order of ${col.label}`}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
          <span className="flex items-center gap-1.5">
            Only rows where (optional)
            <Hint>
              A condition on the columns, by their names below, e.g. <code>total &gt; 5000</code> or{' '}
              <code>payment = &apos;To Pay&apos;</code>. Money is in rupees and weight in kg.
            </Hint>
          </span>
          <input
            name="where"
            defaultValue={saved?.layout.where ?? ''}
            placeholder="e.g. total > 5000"
            className={`${input} font-mono`}
          />
          <span className="mt-1 block text-xs text-slate-500">
            Column names:{' '}
            {columns.map((c, i) => (
              <span key={c.key}>
                {i ? ', ' : ''}
                <code className="text-brand-700">{c.key}</code>
              </span>
            ))}
          </span>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Group rows by (optional)
          <select
            name="groupByColumn"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value)}
            className={input}
          >
            <option value="">No grouping</option>
            {groupable.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {group && (group.type === 'date' || group.type === 'datetime') ? (
          <label className="block text-sm font-medium text-slate-700">
            One row per
            <select
              name="groupDate"
              defaultValue={saved?.layout.groupDate ?? 'day'}
              className={input}
            >
              <option value="day">Day</option>
              <option value="month">Month</option>
            </select>
          </label>
        ) : (
          <div />
        )}
        <label className="block text-sm font-medium text-slate-700">
          Sort by
          <select name="sortBy" defaultValue={saved?.layout.sortBy ?? ''} className={input}>
            <option value="">As the report comes</option>
            {groupBy ? <option value="_count">Rows</option> : null}
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Order
          <select name="sortDir" defaultValue={saved?.layout.sortDir ?? 'asc'} className={input}>
            <option value="asc">Smallest / A first</option>
            <option value="desc">Largest / Z first</option>
          </select>
        </label>
      </div>

      {canShare || saved?.isShared ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="isShared"
            defaultChecked={saved?.isShared}
            disabled={!canShare}
            className="h-4 w-4"
          />
          Share with everyone who can see this report
          {/* A disabled box isn't sent: keep a shared report shared. */}
          {!canShare && saved?.isShared ? <input type="hidden" name="isShared" value="on" /> : null}
        </label>
      ) : null}

      <SubmitButton
        pendingText="Saving…"
        hint={
          saved
            ? 'Keeps these settings under this name. Everyone it is shared with sees the change.'
            : 'Keeps these columns, filters and period under a name, in Reports → Saved reports, to open again any time.'
        }
      >
        {saved ? 'Save changes' : 'Save report'}
      </SubmitButton>
    </form>
  );
}
