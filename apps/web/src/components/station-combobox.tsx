'use client';

import type { StationRef } from '@railivo/shared';
import { Plus } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { moveFrom } from '@/components/enter-to-next';

const CODE = /^[A-Z]{1,8}$/;

function display(s: StationRef) {
  return `${s.code} · ${s.name}${s.city !== s.name ? `, ${s.city}` : ''}`;
}

/** Best matches first: exact code, code starting with, then name or city containing. */
function search(stations: StationRef[], query: string): StationRef[] {
  const q = query.trim().toLowerCase();
  if (!q) return stations.slice(0, 8);
  const score = (s: StationRef) => {
    const code = s.code.toLowerCase();
    if (code === q) return 0;
    if (code.startsWith(q)) return 1;
    if (s.name.toLowerCase().startsWith(q) || s.city.toLowerCase().startsWith(q)) return 2;
    if (`${s.name} ${s.city}`.toLowerCase().includes(q)) return 3;
    return 9;
  };
  return stations
    .map((s) => ({ s, rank: score(s) }))
    .filter((x) => x.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.s.code.localeCompare(b.s.code))
    .slice(0, 8)
    .map((x) => x.s);
}

export interface NewStation {
  code: string;
  name: string;
  cityName: string;
}

/**
 * Type a station code or name and pick it, or add a station that isn't in the master yet
 * (code in railway format, e.g. HWH, with its name and city).
 */
export function StationCombobox({
  label,
  stations,
  value,
  onChange,
  error,
  canAdd,
  onAdd,
}: {
  label: string;
  stations: StationRef[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
  canAdd: boolean;
  /** Saves a new station; resolves to the station or field errors. */
  onAdd: (
    s: NewStation,
  ) => Promise<{ station?: StationRef; error?: string; fieldErrors?: Record<string, string> }>;
}) {
  const id = useId();
  const selected = stations.find((s) => s.id === value);
  const [query, setQuery] = useState(selected ? display(selected) : '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState<NewStation | null>(null);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Show the chosen station when it changes from outside (e.g. editing a bilty).
  useEffect(() => {
    if (selected) setQuery(display(selected));
  }, [selected]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) {
        setOpen(false);
        if (selected) setQuery(display(selected));
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open, selected]);

  const typed = selected && query === display(selected) ? '' : query;
  const matches = useMemo(() => search(stations, typed), [stations, typed]);
  const typedCode = typed.trim().toUpperCase();
  const exact = stations.some((s) => s.code === typedCode);
  const offerAdd = canAdd && typed.trim().length > 0 && !exact;

  const pick = (s: StationRef) => {
    onChange(s.id);
    setQuery(display(s));
    setOpen(false);
  };

  const startAdd = () => {
    setAdding({
      code: CODE.test(typedCode) ? typedCode : '',
      name: CODE.test(typedCode) ? '' : typed.trim(),
      cityName: '',
    });
    setAddErrors({});
    setOpen(false);
  };

  const saveNew = async () => {
    if (!adding) return;
    const code = adding.code.trim().toUpperCase();
    const errs: Record<string, string> = {};
    if (!CODE.test(code)) errs.code = 'Use the railway code: 1 to 8 letters, e.g. HWH';
    if (!adding.name.trim()) errs.name = 'Enter the station name';
    if (!adding.cityName.trim()) errs.cityName = 'Enter the city';
    if (stations.some((s) => s.code === code)) errs.code = `${code} is already in the master`;
    setAddErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const result = await onAdd({
      code,
      name: adding.name.trim(),
      cityName: adding.cityName.trim(),
    });
    setSaving(false);
    if (result.station) {
      setAdding(null);
      pick(result.station);
    } else {
      setAddErrors({ ...(result.fieldErrors ?? {}), _: result.error ?? '' });
    }
  };

  const options = matches.length + (offerAdd ? 1 : 0);
  const inputClass = `mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm shadow-soft focus:outline-none focus:ring-2 ${
    error
      ? 'border-red-400 focus:ring-red-100'
      : 'border-slate-200 focus:border-ink focus:ring-black/5'
  }`;

  return (
    <div ref={wrap} className="relative">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-invalid={error ? true : undefined}
        autoComplete="off"
        placeholder="Type code or name, e.g. HWH"
        value={query}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
          if (value) onChange('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, options - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && open) {
            e.preventDefault();
            const m = matches[active];
            if (m) {
              pick(m);
              // Fast booking: picking with Enter goes straight on to the next box.
              const field = e.currentTarget;
              requestAnimationFrame(() => moveFrom(field));
            } else if (offerAdd) startAdd();
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className={inputClass}
      />
      {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}

      {open && options > 0 ? (
        <div
          id={`${id}-list`}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-2xl border border-white bg-white p-1 shadow-float"
        >
          {matches.map((s, i) => (
            <div
              tabIndex={-1}
              key={s.id}
              role="option"
              aria-label={display(s)}
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline gap-2 rounded-xl px-3 py-2 text-sm ${
                i === active ? 'bg-canvas' : ''
              }`}
            >
              <span className="font-mono font-bold text-ink">{s.code}</span>
              <span className="truncate text-slate-600">
                {s.name}
                {s.city !== s.name ? `, ${s.city}` : ''}
              </span>
            </div>
          ))}
          {offerAdd ? (
            <div
              tabIndex={-1}
              role="option"
              aria-selected={active === matches.length}
              onMouseDown={(e) => {
                e.preventDefault();
                startAdd();
              }}
              onMouseEnter={() => setActive(matches.length)}
              className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-brand-700 ${
                active === matches.length ? 'bg-brand-50' : ''
              }`}
            >
              <Plus className="size-4" /> Add new station "{typed.trim()}"
            </div>
          ) : null}
        </div>
      ) : null}
      {open && !options && typed ? (
        <p className="absolute z-30 mt-1 w-full rounded-2xl bg-white p-3 text-sm text-slate-500 shadow-float">
          No station matches. Ask an admin to add it to the station master.
        </p>
      ) : null}

      {adding ? (
        <div className="mt-2 space-y-2 rounded-2xl border border-brand-200 bg-brand-50/50 p-3">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-800">New station</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-700">
              Code
              <input
                value={adding.code}
                onChange={(e) =>
                  setAdding({
                    ...adding,
                    code: e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z]/g, '')
                      .slice(0, 8),
                  })
                }
                placeholder="HWH"
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-sm uppercase"
              />
              {addErrors.code ? (
                <span className="mt-0.5 block text-red-600">{addErrors.code}</span>
              ) : null}
            </label>
            <label className="text-xs font-medium text-slate-700">
              Station name
              <input
                value={adding.name}
                onChange={(e) => setAdding({ ...adding, name: e.target.value })}
                placeholder="Howrah Jn"
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm"
              />
              {addErrors.name ? (
                <span className="mt-0.5 block text-red-600">{addErrors.name}</span>
              ) : null}
            </label>
            <label className="text-xs font-medium text-slate-700">
              City
              <input
                value={adding.cityName}
                onChange={(e) => setAdding({ ...adding, cityName: e.target.value })}
                placeholder="Kolkata"
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm"
              />
              {addErrors.cityName ? (
                <span className="mt-0.5 block text-red-600">{addErrors.cityName}</span>
              ) : null}
            </label>
          </div>
          {addErrors._ ? <p className="text-xs text-red-700">{addErrors._}</p> : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveNew}
              disabled={saving}
              className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {saving ? 'Adding…' : 'Add to station master'}
            </button>
            <button
              type="button"
              onClick={() => setAdding(null)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
            >
              Cancel
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Add a rate for the new route in Rates, or enter a fixed amount on this bilty.
          </p>
        </div>
      ) : null}
    </div>
  );
}
