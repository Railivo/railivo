'use client';

import {
  ACCESS_LEVEL_LABELS,
  type AccessLevel,
  atLeast,
  levelsFor,
  PERMISSION_AREA_INFO,
  PERMISSION_AREAS,
  type PermissionArea,
  type PermissionOverrides,
  type Permissions,
} from '@railivo/shared';

const LEVEL_TONE: Record<AccessLevel, string> = {
  NONE: 'peer-checked:bg-slate-600 peer-checked:text-white',
  VIEW: 'peer-checked:bg-sky-600 peer-checked:text-white',
  EDIT: 'peer-checked:bg-brand-600 peer-checked:text-white',
  FULL: 'peer-checked:bg-emerald-700 peer-checked:text-white',
};

function Choice({
  name,
  value,
  label,
  checked,
  disabled,
  onChange,
  title,
  ariaLabel,
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  title?: string;
  ariaLabel: string;
}) {
  return (
    <label className={disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'} title={title}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        aria-label={ariaLabel}
        className="peer sr-only"
      />
      <span
        className={`inline-flex min-w-14 justify-center rounded-xl border border-slate-200 bg-white shadow-soft px-2 py-1 text-xs font-medium text-slate-700 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-300 ${
          value === '' ? 'peer-checked:bg-slate-200' : LEVEL_TONE[value as AccessLevel]
        }`}
      >
        {label}
      </span>
    </label>
  );
}

/**
 * None / View / Edit / Full for each area. In "role" mode it edits a role; in "override" mode
 * each area can also follow the role ("As role"). Levels above `max` (what the person editing
 * has) are disabled, because nobody can give more than they have.
 * The form receives hidden fields `${prefix}.${area}` (blank = as role), which are submitted
 * even when a radio is disabled.
 */
export function PermissionGrid({
  mode,
  value,
  onChange,
  roleLevels,
  max,
  readOnly,
  prefix = 'perm',
}: {
  mode: 'role' | 'override';
  value: PermissionOverrides;
  onChange: (next: PermissionOverrides) => void;
  /** For override mode: the role's levels, shown as the default. */
  roleLevels?: Permissions;
  max?: Permissions;
  readOnly?: boolean;
  /** Hidden field names are `${prefix}.${area}`. */
  prefix?: string;
}) {
  const set = (area: PermissionArea, level: AccessLevel | undefined) => {
    const next = { ...value };
    if (level) next[area] = level;
    else delete next[area];
    onChange(next);
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Area</th>
            <th className="px-3 py-2">Access</th>
            <th className="px-3 py-2">What the chosen level allows</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {PERMISSION_AREAS.map((area) => {
            const info = PERMISSION_AREA_INFO[area];
            const chosen = value[area];
            const effective = chosen ?? roleLevels?.[area] ?? 'NONE';
            const allows = (['VIEW', 'EDIT', 'FULL'] as AccessLevel[])
              .filter((l) => atLeast(effective, l) && info.levels[l])
              .map((l) => info.levels[l]);
            return (
              <tr
                key={area}
                className={chosen && mode === 'override' ? 'bg-amber-50/60' : undefined}
              >
                <th scope="row" className="px-3 py-2 font-medium text-slate-900">
                  {info.label}
                </th>
                <td className="px-3 py-2">
                  <input type="hidden" name={`${prefix}.${area}`} value={chosen ?? ''} />
                  <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={info.label}>
                    {mode === 'override' ? (
                      <Choice
                        name={`${prefix}-choice.${area}`}
                        value=""
                        label={`As role (${ACCESS_LEVEL_LABELS[roleLevels?.[area] ?? 'NONE']})`}
                        checked={!chosen}
                        ariaLabel={`${info.label}: as role`}
                        disabled={readOnly}
                        onChange={() => set(area, undefined)}
                      />
                    ) : null}
                    {levelsFor(area).map((level) => {
                      const tooHigh = max ? !atLeast(max[area], level) : false;
                      return (
                        <Choice
                          key={level}
                          name={`${prefix}-choice.${area}`}
                          value={level}
                          label={ACCESS_LEVEL_LABELS[level]}
                          checked={
                            mode === 'role' ? (chosen ?? 'NONE') === level : chosen === level
                          }
                          disabled={readOnly || tooHigh}
                          ariaLabel={`${info.label}: ${ACCESS_LEVEL_LABELS[level]}`}
                          title={tooHigh ? 'More than you have yourself' : info.levels[level]}
                          onChange={() => set(area, level)}
                        />
                      );
                    })}
                  </div>
                </td>
                <td className="px-3 py-2 text-xs text-slate-500">
                  {allows.length ? allows.join(' · ') : 'No access'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
