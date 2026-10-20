'use client';

import {
  BUILT_IN_FIELDS,
  CUSTOM_FIELD_TYPE_LABELS,
  CUSTOM_FIELD_TYPES,
  type CustomFieldDto,
  type CustomFieldEntity,
  type CustomFieldType,
  formulaProblem,
  knownNames,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  CheckboxField,
  FormAlert,
  SelectField,
  SubmitButton,
  TextAreaField,
  TextField,
} from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { deleteCustomFieldAction, saveCustomFieldAction } from './actions';

const inputClass = (error?: string | null) =>
  `mt-1 block w-full rounded-xl border bg-white px-3 py-2 font-mono text-sm shadow-soft focus:outline-none focus:ring-2 ${
    error
      ? 'border-red-400 focus:ring-red-100'
      : 'border-slate-200 focus:border-ink focus:ring-black/5'
  }`;

/** "Insurance cover (₹)" → "insurance_cover". */
function keyFromLabel(label: string) {
  const k = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[0-9_]+/, '')
    .slice(0, 40);
  return k;
}

/** A formula or condition box that checks itself as it is typed. */
function ExpressionField({
  label,
  name,
  value,
  onChange,
  known,
  serverError,
  hint,
  placeholder,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (v: string) => void;
  known: string[];
  serverError?: string;
  hint: string;
  placeholder: string;
}) {
  const problem = value.trim() ? formulaProblem(value, known) : null;
  const error = problem ?? serverError;
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={name}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        className={inputClass(error)}
      />
      {error ? (
        <p className="mt-1 text-sm text-red-600">{error}</p>
      ) : value.trim() ? (
        <p className="mt-1 text-xs text-rail">Looks good.</p>
      ) : (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

export function FieldForm({
  entity,
  field,
  others,
}: {
  entity: CustomFieldEntity;
  field?: CustomFieldDto;
  /** The other fields on the same records, which formulas and conditions may use. */
  others: CustomFieldDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveCustomFieldAction.bind(null, field?.id ?? null),
    {},
  );
  const [deleteState, deleteAction] = useActionState<FormState, FormData>(
    field ? deleteCustomFieldAction.bind(null, field.id, entity) : async () => ({}),
    {},
  );
  const errors = state.fieldErrors ?? {};

  const [label, setLabel] = useState(field?.label ?? '');
  const [key, setKey] = useState(field?.key ?? '');
  const [keyTouched, setKeyTouched] = useState(Boolean(field));
  const [type, setType] = useState<CustomFieldType>(field?.type ?? 'TEXT');
  const [formula, setFormula] = useState(field?.formula ?? '');
  const [showWhen, setShowWhen] = useState(field?.showWhen ?? '');
  const [requiredWhen, setRequiredWhen] = useState(field?.requiredWhen ?? '');

  const known = knownNames(
    entity,
    others.map((o) => o.key),
  ).filter((k) => k !== key);
  const choices = type === 'SELECT' || type === 'MULTI_SELECT';

  return (
    <div className="grid max-w-6xl gap-6 lg:grid-cols-[1fr_20rem]">
      <form action={action} className="min-w-0 space-y-6">
        <FormAlert state={state} />
        <input type="hidden" name="entity" value={entity} />

        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="label" className="block text-sm font-medium text-slate-700">
                Label <span className="text-red-600">*</span>
              </label>
              <input
                id="label"
                name="label"
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  if (!keyTouched) setKey(keyFromLabel(e.target.value));
                }}
                placeholder="e.g. Insurance cover"
                className={inputClass(errors.label).replace('font-mono ', '')}
              />
              {errors.label ? <p className="mt-1 text-sm text-red-600">{errors.label}</p> : null}
            </div>
            <div>
              <label htmlFor="key" className="block text-sm font-medium text-slate-700">
                Key <span className="text-red-600">*</span>
              </label>
              <input
                id="key"
                name="key"
                value={key}
                readOnly={Boolean(field)}
                onChange={(e) => {
                  setKeyTouched(true);
                  setKey(e.target.value.toLowerCase());
                }}
                placeholder="insurance_cover"
                className={`${inputClass(errors.key)} ${field ? 'bg-canvas text-slate-500' : ''}`}
              />
              {errors.key ? (
                <p className="mt-1 text-sm text-red-600">{errors.key}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  {field
                    ? 'The key cannot change once saved; values are stored under it.'
                    : 'Used in formulas and exports. Cannot change later.'}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="type" className="block text-sm font-medium text-slate-700">
                Type
              </label>
              <select
                id="type"
                name="type"
                value={type}
                onChange={(e) => setType(e.target.value as CustomFieldType)}
                className={inputClass(errors.type).replace('font-mono ', '')}
              >
                {CUSTOM_FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CUSTOM_FIELD_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <TextField
              label="Order"
              name="sortOrder"
              state={state}
              defaultValue={field?.sortOrder ?? (others.length + 1) * 10}
              inputMode="numeric"
              hint="Lower numbers come first."
            />
          </div>

          {choices ? (
            <TextAreaField
              label="Choices"
              name="options"
              state={state}
              rows={3}
              defaultValue={field?.options.join('\n')}
              placeholder={'One per line, e.g.\nFragile\nPerishable'}
            />
          ) : null}

          {type === 'FORMULA' ? (
            <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
              <ExpressionField
                label="Formula"
                name="formula"
                value={formula}
                onChange={setFormula}
                known={known}
                serverError={errors.formula}
                placeholder="max(50, round(declared_value * 0.002, 2))"
                hint="Uses the names on the right. + − × ÷, min, max, round, if(…)."
              />
              <SelectField
                label="Show as"
                name="formulaFormat"
                state={state}
                defaultValue={field?.formulaFormat ?? 'NUMBER'}
                options={[
                  { value: 'NUMBER', label: 'Number' },
                  { value: 'MONEY', label: 'Amount (₹)' },
                ]}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Help text"
                name="helpText"
                state={state}
                defaultValue={field?.helpText}
                hint="Shown under the field."
              />
              <TextField
                label="Default value"
                name="defaultValue"
                state={state}
                defaultValue={field?.defaultValue}
                hint="Filled in on new records."
              />
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Rules</h2>
          {type === 'FORMULA' ? null : (
            <CheckboxField
              label="Always required"
              name="required"
              defaultChecked={field?.required}
            />
          )}
          <ExpressionField
            label="Show only when"
            name="showWhen"
            value={showWhen}
            onChange={setShowWhen}
            known={known}
            serverError={errors.showWhen}
            placeholder="mode == 'AIR'"
            hint="Leave blank to always show."
          />
          {type === 'FORMULA' ? null : (
            <ExpressionField
              label="Required when"
              name="requiredWhen"
              value={requiredWhen}
              onChange={setRequiredWhen}
              known={known}
              serverError={errors.requiredWhen}
              placeholder="declared_value >= 50000"
              hint="Leave blank if it is never required, or always (tick above)."
            />
          )}
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Where it appears
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <CheckboxField
              label="On the form"
              name="showOnForm"
              defaultChecked={field?.showOnForm ?? true}
            />
            <CheckboxField
              label="On the detail page"
              name="showOnDetail"
              defaultChecked={field?.showOnDetail ?? true}
            />
            {entity === 'BILTY' ? (
              <>
                <CheckboxField
                  label="On the printed bilty"
                  name="showOnPrint"
                  defaultChecked={field?.showOnPrint}
                />
                <CheckboxField
                  label="In the bilty register report"
                  name="showOnReport"
                  defaultChecked={field?.showOnReport}
                />
              </>
            ) : null}
            <CheckboxField
              label="Active"
              name="isActive"
              defaultChecked={field?.isActive ?? true}
              hint="Turn off to hide it everywhere; stored values are kept."
            />
          </div>
        </Card>

        <div className="flex gap-2">
          <SubmitButton>{field ? 'Save field' : 'Add field'}</SubmitButton>
          <Link
            href={`/admin/settings/fields?entity=${entity}`}
            className={buttonClass('secondary')}
          >
            Cancel
          </Link>
        </div>
      </form>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Names you can use
          </h2>
          <dl className="mt-3 space-y-1.5 text-sm">
            {BUILT_IN_FIELDS[entity].map((b) => (
              <div key={b.name}>
                <dt className="font-mono text-xs font-semibold text-ink">{b.name}</dt>
                <dd className="text-xs text-slate-500">{b.label}</dd>
              </div>
            ))}
            {others.map((o) => (
              <div key={o.key}>
                <dt className="font-mono text-xs font-semibold text-ink">{o.key}</dt>
                <dd className="text-xs text-slate-500">
                  {o.label} ({CUSTOM_FIELD_TYPE_LABELS[o.type].toLowerCase()})
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-500">
            Amounts are in rupees and weights in kg. Compare with == != &lt; &gt; and join with and
            / or. Text goes in quotes: <span className="font-mono">mode == &apos;AIR&apos;</span>. A
            formula sees custom fields that come before it in the order.
          </p>
        </Card>

        {field ? (
          <form
            action={deleteAction}
            onSubmit={(e) => {
              if (
                !window.confirm(
                  `Delete "${field.label}"? Values already saved on records are kept but no longer shown.`,
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            <FormAlert state={deleteState} />
            <SubmitButton variant="danger" pendingText="Deleting…">
              Delete field
            </SubmitButton>
          </form>
        ) : null}
      </aside>
    </div>
  );
}
