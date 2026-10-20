'use client';

import type { StationRef } from '@railivo/shared';
import { useMemo, useState } from 'react';

/** Searchable checklist of stations. Submits each ticked station as `name`. */
export function StationPicker({
  stations,
  name,
  defaultSelected = [],
  label,
}: {
  stations: StationRef[];
  name: string;
  defaultSelected?: string[];
  label: string;
}) {
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(() => new Set(defaultSelected));

  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    if (!term) return stations;
    return stations.filter((s) => `${s.code} ${s.name} ${s.city}`.toLowerCase().includes(term));
  }, [filter, stations]);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <fieldset>
      <legend className="block text-sm font-medium text-slate-700">
        {label} <span className="font-normal text-slate-500">({selected.size} selected)</span>
      </legend>
      {/* Hidden inputs keep ticked stations that are filtered out of view. */}
      {[...selected].map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
      {stations.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">Add stations first.</p>
      ) : (
        <>
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter stations"
            aria-label="Filter stations"
            className="mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
          />
          <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
            {visible.map((station) => (
              <label
                key={station.id}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={selected.has(station.id)}
                  onChange={() => toggle(station.id)}
                  aria-label={`${station.code} ${station.name}`}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                <span className="font-mono font-semibold">{station.code}</span>
                <span className="truncate text-slate-600">
                  {station.name}
                  {station.city !== station.name ? `, ${station.city}` : ''}
                </span>
              </label>
            ))}
            {visible.length === 0 ? (
              <p className="px-2 py-1 text-sm text-slate-500">No stations match.</p>
            ) : null}
          </div>
        </>
      )}
    </fieldset>
  );
}
