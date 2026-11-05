'use client';

import {
  BILTY_FORM_FIELDS,
  BILTY_FORM_SECTIONS,
  type BiltyFormLayout,
  DELIVERY_TYPE_LABELS,
  DELIVERY_TYPES,
  PAYMENT_TYPE_LABELS,
  PAYMENT_TYPES,
  RISK_TYPES,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { ActionForm, ConfirmSubmit } from '@/components/action-forms';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { resetFormLayoutsAction, saveFormLayoutsAction } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50';
const small = 'rounded-lg border border-slate-200 px-2 py-1 text-sm disabled:bg-slate-50';
const RISK_LABELS = { OWNER: "Owner's risk", INSURED: 'Insured' } as const;

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
      <legend className="px-1 text-sm font-semibold text-slate-900">{title}</legend>
      {children}
    </fieldset>
  );
}

/** One optional field: its name, and whether it is hidden or must be filled in. */
function FieldRow({
  def,
  current,
  off,
}: {
  def: (typeof BILTY_FORM_FIELDS)[number];
  current: BiltyFormLayout['fields'][keyof BiltyFormLayout['fields']];
  off: boolean;
}) {
  const [hidden, setHidden] = useState(current.hidden);
  const [required, setRequired] = useState(current.required);
  const canRequire = !('require' in def && def.require === false);
  return (
    <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3 py-2 sm:grid-cols-[12rem_1fr_auto_auto]">
      <span className="hidden text-sm text-slate-700 sm:block">{def.label}</span>
      <input
        name={`label:${def.key}`}
        defaultValue={current.label === def.label ? '' : current.label}
        placeholder={def.label}
        aria-label={`Name for ${def.label}`}
        maxLength={60}
        disabled={off}
        className={small}
      />
      <label className="flex items-center gap-1.5 text-sm text-slate-700">
        <input
          type="checkbox"
          name={`hidden:${def.key}`}
          checked={hidden}
          onChange={(e) => {
            setHidden(e.target.checked);
            if (e.target.checked) setRequired(false);
          }}
          disabled={off}
          className="h-4 w-4"
        />
        Hide
      </label>
      <label
        className={`flex items-center gap-1.5 text-sm ${canRequire ? 'text-slate-700' : 'text-slate-400'}`}
        title={canRequire ? undefined : 'This field can’t be made compulsory'}
      >
        <input
          type="checkbox"
          name={`required:${def.key}`}
          checked={required}
          onChange={(e) => {
            setRequired(e.target.checked);
            if (e.target.checked) setHidden(false);
          }}
          disabled={off || !canRequire}
          className="h-4 w-4"
        />
        Required
      </label>
    </div>
  );
}

/** Settings → Form layout: the bilty form's sections, optional fields and starting values. */
export function FormLayoutEditor({
  layout,
  canEdit,
}: {
  layout: BiltyFormLayout;
  canEdit: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveFormLayoutsAction, {});
  const off = !canEdit;
  return (
    <div className="space-y-5">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />

        <Panel title="Sections">
          <p className="text-sm text-slate-500">
            Number the sections to change their order, and give them your own names. The summary
            with the total stays on the side.
          </p>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {layout.sections.map((s, i) => {
              const def = BILTY_FORM_SECTIONS.find((d) => d.key === s.key);
              return (
                <div
                  key={s.key}
                  className="grid grid-cols-[1fr_4.5rem] items-center gap-3 px-3 py-2 sm:grid-cols-[12rem_1fr_4.5rem]"
                >
                  <input type="hidden" name="section" value={s.key} />
                  <span className="hidden text-sm text-slate-700 sm:block">{def?.label}</span>
                  <input
                    name={`sectionLabel:${s.key}`}
                    defaultValue={s.label === def?.label ? '' : s.label}
                    placeholder={def?.label}
                    aria-label={`Name for ${def?.label}`}
                    maxLength={60}
                    disabled={off}
                    className={small}
                  />
                  <input
                    name={`sectionOrder:${s.key}`}
                    defaultValue={i + 1}
                    inputMode="numeric"
                    aria-label={`Order of ${def?.label}`}
                    disabled={off}
                    className={small}
                  />
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="Optional fields">
          <p className="text-sm text-slate-500">
            Rename a field, hide what your office never uses, or make one compulsory. A required
            field is checked whenever a bilty is saved, also on edits. Route, parties’ names,
            packages, weight and rate are always on the form.
          </p>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {BILTY_FORM_FIELDS.map((def) => (
              <FieldRow key={def.key} def={def} current={layout.fields[def.key]} off={off} />
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Your own fields are set in Settings → Custom fields. A hidden field keeps any value a
            bilty already has.
          </p>
        </Panel>

        <Panel title="A new bilty starts with">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-sm font-medium text-slate-700">
              Mode
              <select
                name="default:mode"
                defaultValue={layout.defaults.mode ?? ''}
                disabled={off}
                className={input}
              >
                <option value="">Standard (first switched on)</option>
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {TRANSPORT_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Payment
              <select
                name="default:paymentType"
                defaultValue={layout.defaults.paymentType ?? ''}
                disabled={off}
                className={input}
              >
                <option value="">Standard (To Pay)</option>
                {PAYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PAYMENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Delivery
              <select
                name="default:deliveryType"
                defaultValue={layout.defaults.deliveryType ?? ''}
                disabled={off}
                className={input}
              >
                <option value="">Standard ({DELIVERY_TYPE_LABELS.STATION})</option>
                {DELIVERY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {DELIVERY_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Risk
              <select
                name="default:riskType"
                defaultValue={layout.defaults.riskType ?? ''}
                disabled={off}
                className={input}
              >
                <option value="">Standard ({RISK_LABELS.OWNER})</option>
                {RISK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RISK_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Edits and “New bilty like this” keep the bilty’s own values.
          </p>
        </Panel>

        {canEdit ? (
          <SubmitButton
            pendingText="Saving…"
            hint="The bilty form uses this layout from now on, for everyone who books. Required fields are checked on every bilty saved."
          >
            Save form layout
          </SubmitButton>
        ) : null}
      </form>

      {canEdit ? (
        <ActionForm action={resetFormLayoutsAction}>
          {() => (
            <ConfirmSubmit
              variant="danger"
              confirm="Go back to the standard bilty form? Your layout here is cleared."
              hint="Clears every change on this page: all fields show, none are compulsory beyond the standard ones, and new bilties start with the standard choices."
            >
              Back to standard form
            </ConfirmSubmit>
          )}
        </ActionForm>
      ) : null}
    </div>
  );
}
