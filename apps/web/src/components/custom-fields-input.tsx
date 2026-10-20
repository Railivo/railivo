'use client';

import {
  type CustomFieldDto,
  type FormulaScope,
  runFormula,
  type StoredCustomValues,
} from '@railivo/shared';
import { useEffect, useMemo, useState } from 'react';

const inputClass = (error?: string) =>
  `mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm shadow-soft focus:outline-none focus:ring-2 ${
    error
      ? 'border-red-400 focus:ring-red-100'
      : 'border-slate-200 focus:border-ink focus:ring-black/5'
  }`;

/** A stored value as it is typed: money in rupees, weight in kg. */
function toTyped(def: CustomFieldDto, v: StoredCustomValues[string] | undefined): unknown {
  if (v === undefined || v === null)
    return def.type === 'MULTI_SELECT'
      ? []
      : def.type === 'BOOLEAN'
        ? false
        : (def.defaultValue ?? '');
  if (def.type === 'MONEY' && typeof v === 'number') return String(v / 100);
  if (def.type === 'WEIGHT' && typeof v === 'number') return String(v / 1000);
  if (def.type === 'NUMBER' && typeof v === 'number') return String(v);
  return v;
}

/** A typed value as formulas see it (same units as the API). */
function toScope(def: CustomFieldDto, v: unknown): FormulaScope[string] {
  if (v === '' || v === undefined || v === null) return null;
  if (def.type === 'BOOLEAN') return Boolean(v);
  if (['MONEY', 'WEIGHT', 'NUMBER'].includes(def.type)) {
    const n = Number(String(v).replace(/[₹,\s]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return Array.isArray(v) ? v.join(',') : (v as string);
}

/**
 * The company's custom fields for a form. Shows or hides fields as their conditions change,
 * marks "required when" fields, and previews formulas. The API checks everything again.
 * Either reports values with `onChange` or submits them as JSON in a hidden `customFields` field.
 */
export function CustomFieldsInput({
  defs,
  values,
  scope,
  errors,
  onChange,
  title = 'More details',
}: {
  defs: CustomFieldDto[];
  values?: StoredCustomValues;
  /** The record's own fields, for conditions and formulas. */
  scope?: FormulaScope;
  errors?: Record<string, string>;
  onChange?: (values: Record<string, unknown>) => void;
  title?: string;
}) {
  const active = useMemo(() => defs.filter((d) => d.isActive), [defs]);
  const [typed, setTyped] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      active.filter((d) => d.type !== 'FORMULA').map((d) => [d.key, toTyped(d, values?.[d.key])]),
    ),
  );

  // Work through fields in order so later conditions and formulas see earlier fields.
  const view = useMemo(() => {
    const s: FormulaScope = { ...(scope ?? {}) };
    return active.map((d) => {
      const visible = !d.showWhen || Boolean(runFormula(d.showWhen, s));
      const required =
        d.required || (d.requiredWhen ? Boolean(runFormula(d.requiredWhen, s)) : false);
      let preview: string | null = null;
      if (d.type === 'FORMULA') {
        const r = visible && d.formula ? runFormula(d.formula, s) : null;
        const n = typeof r === 'number' && Number.isFinite(r) ? Math.round(r * 100) / 100 : null;
        s[d.key] = n;
        preview =
          n === null
            ? '–'
            : d.formulaFormat === 'MONEY'
              ? `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : n.toLocaleString('en-IN');
      } else {
        s[d.key] = visible ? toScope(d, typed[d.key]) : null;
      }
      return { d, visible, required, preview };
    });
  }, [active, scope, typed]);

  const submitted = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const { d, visible } of view)
      if (visible && d.type !== 'FORMULA') out[d.key] = typed[d.key];
    return out;
  }, [view, typed]);

  useEffect(() => {
    onChange?.(submitted);
  }, [submitted, onChange]);

  const shown = view.filter((v) => v.visible && (v.d.showOnForm || v.d.type === 'FORMULA'));
  if (!shown.length)
    return onChange ? null : <input type="hidden" name="customFields" value="{}" />;
  const set = (key: string, v: unknown) => setTyped((t) => ({ ...t, [key]: v }));

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold text-ink">{title}</legend>
      {onChange ? null : (
        <input type="hidden" name="customFields" value={JSON.stringify(submitted)} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {shown.map(({ d, required, preview }) => {
          const error = errors?.[`customFields.${d.key}`];
          const id = `cf-${d.key}`;
          const label = (
            <label htmlFor={id} className="block text-sm font-medium text-slate-700">
              {d.label}
              {required ? <span className="text-red-600"> *</span> : null}
            </label>
          );
          const help = error ? (
            <p className="mt-1 text-sm text-red-600">{error}</p>
          ) : d.helpText ? (
            <p className="mt-1 text-xs text-slate-500">{d.helpText}</p>
          ) : null;
          const v = typed[d.key];
          let control: React.ReactNode;
          switch (d.type) {
            case 'FORMULA':
              control = (
                <p
                  id={id}
                  className="mt-1 rounded-xl bg-canvas px-3 py-2 text-sm font-semibold tabular-nums text-ink"
                >
                  {preview} <span className="font-normal text-slate-500">(calculated)</span>
                </p>
              );
              break;
            case 'LONG_TEXT':
              control = (
                <textarea
                  id={id}
                  rows={2}
                  value={String(v ?? '')}
                  onChange={(e) => set(d.key, e.target.value)}
                  className={inputClass(error)}
                />
              );
              break;
            case 'BOOLEAN':
              control = (
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <input
                    id={id}
                    type="checkbox"
                    checked={Boolean(v)}
                    onChange={(e) => set(d.key, e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Yes
                </label>
              );
              break;
            case 'SELECT':
              control = (
                <select
                  id={id}
                  value={String(v ?? '')}
                  onChange={(e) => set(d.key, e.target.value)}
                  className={inputClass(error)}
                >
                  <option value="">Choose…</option>
                  {d.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              );
              break;
            case 'MULTI_SELECT': {
              const list = Array.isArray(v) ? (v as string[]) : [];
              control = (
                <div id={id} className="mt-1 flex flex-wrap gap-1.5">
                  {d.options.map((o) => {
                    const on = list.includes(o);
                    return (
                      <button
                        key={o}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set(d.key, on ? list.filter((x) => x !== o) : [...list, o])}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          on
                            ? 'border-ink bg-ink text-white'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {o}
                      </button>
                    );
                  })}
                </div>
              );
              break;
            }
            default:
              control = (
                <input
                  id={id}
                  type={
                    d.type === 'DATE'
                      ? 'date'
                      : d.type === 'EMAIL'
                        ? 'email'
                        : d.type === 'PHONE'
                          ? 'tel'
                          : 'text'
                  }
                  inputMode={['NUMBER', 'MONEY', 'WEIGHT'].includes(d.type) ? 'decimal' : undefined}
                  placeholder={d.type === 'MONEY' ? '₹' : d.type === 'WEIGHT' ? 'kg' : undefined}
                  value={String(v ?? '')}
                  onChange={(e) => set(d.key, e.target.value)}
                  className={inputClass(error)}
                />
              );
          }
          return (
            <div key={d.key} className={d.type === 'LONG_TEXT' ? 'sm:col-span-2' : undefined}>
              {label}
              {control}
              {help}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
