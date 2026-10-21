'use client';

import {
  BILTY_PRINT_LABEL_NAMES,
  BILTY_PRINT_LABELS,
  BILTY_PRINT_OPTIONS,
  BILTY_PRINT_SECTIONS,
  type BiltyPrintLabel,
  type BiltyPrintOption,
  MANIFEST_COLUMNS,
  MANIFEST_DETAILS,
  type ManifestDetail,
  PRINT_FONT_SIZE_LABELS,
  PRINT_FONT_SIZES,
  type PrintLayoutsDto,
} from '@railivo/shared';
import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { Hint } from '@/components/hint';
import type { FormState } from '@/lib/forms';
import { savePrintLayoutsAction } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50';
const small = 'rounded-lg border border-slate-200 px-2 py-1 text-sm disabled:bg-slate-50';

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
      <legend className="px-1 text-sm font-semibold text-slate-900">{title}</legend>
      {children}
    </fieldset>
  );
}

/** Settings → Print designer: how the bilty and the load manifest print. */
export function PrintDesigner({
  layouts,
  canEdit,
}: {
  layouts: PrintLayoutsDto;
  canEdit: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(savePrintLayoutsAction, {});
  const b = layouts.bilty;
  const m = layouts.manifest;
  const off = !canEdit;

  return (
    <form action={action} className="space-y-5">
      <FormAlert state={state} />

      <Panel title="Bilty: sections">
        <p className="text-sm text-slate-500">
          The company heading always comes first. Number the sections to change their order; untick
          to leave one off. What a bilty must carry (GSTIN, number, parties, goods with charges and
          GST) can be moved but not left off.
        </p>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {b.sections.map((s, i) => {
            const def = BILTY_PRINT_SECTIONS.find((d) => d.key === s.key);
            return (
              <div
                key={s.key}
                className="grid grid-cols-[auto_1fr_4.5rem] items-center gap-3 px-3 py-2"
              >
                <input type="hidden" name="bSection" value={s.key} />
                {def?.required ? (
                  <>
                    <input type="hidden" name={`bShow:${s.key}`} value="on" />
                    <input
                      type="checkbox"
                      checked
                      disabled
                      aria-label={`${def.label} (always printed)`}
                      className="h-4 w-4"
                    />
                  </>
                ) : (
                  <input
                    type="checkbox"
                    name={`bShow:${s.key}`}
                    defaultChecked={s.show}
                    disabled={off}
                    aria-label={`Print ${def?.label}`}
                    className="h-4 w-4"
                  />
                )}
                <span className="text-sm text-slate-800">
                  {def?.label}
                  {def?.required ? (
                    <span className="ml-1 text-xs text-slate-500">(always printed)</span>
                  ) : null}
                </span>
                <input
                  name={`bOrder:${s.key}`}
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

      <Panel title="Bilty: details and names">
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {(Object.keys(BILTY_PRINT_OPTIONS) as BiltyPrintOption[]).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name={`bOpt:${k}`}
                defaultChecked={!b.hide.includes(k)}
                disabled={off}
                className="h-4 w-4"
              />
              {BILTY_PRINT_OPTIONS[k]}
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(BILTY_PRINT_LABELS) as BiltyPrintLabel[]).map((k) => (
            <label key={k} className="block text-sm font-medium text-slate-700">
              {BILTY_PRINT_LABEL_NAMES[k]}
              <input
                name={`bText:${k}`}
                defaultValue={b.labels[k] === BILTY_PRINT_LABELS[k] ? '' : b.labels[k]}
                placeholder={BILTY_PRINT_LABELS[k]}
                maxLength={40}
                disabled={off}
                className={input}
              />
            </label>
          ))}
        </div>
        <label className="block text-sm font-medium text-slate-700">
          <span className="flex items-center gap-1.5">
            Note on every copy (optional)
            <Hint>
              Printed in a box above the bank details and terms, e.g. a notice about delivery
              timings or claims.
            </Hint>
          </span>
          <textarea
            name="bNote"
            rows={2}
            maxLength={500}
            defaultValue={b.note ?? ''}
            disabled={off}
            className={input}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Text size
            <select name="bFont" defaultValue={b.fontSize} disabled={off} className={input}>
              {PRINT_FONT_SIZES.map((f) => (
                <option key={f} value={f}>
                  {PRINT_FONT_SIZE_LABELS[f]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            <span className="flex items-center gap-1.5">
              Copies per A4 sheet
              <Hint>
                Two copies share a sheet, each on half a page, to save paper. Choose small text and
                leave off what you don’t need so each copy fits.
              </Hint>
            </span>
            <select
              name="bPerPage"
              defaultValue={String(b.copiesPerPage)}
              disabled={off}
              className={input}
            >
              <option value="1">One (full page each)</option>
              <option value="2">Two (half page each)</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-slate-500">
          Copy names, terms, bank details and which copies hide amounts are set in Settings →
          Company.
        </p>
      </Panel>

      <Panel title="Load manifest">
        <label className="block text-sm font-medium text-slate-700">
          Title
          <input
            name="mTitle"
            defaultValue={m.title === 'Loading manifest' ? '' : m.title}
            placeholder="Loading manifest"
            maxLength={40}
            disabled={off}
            className={input}
          />
        </label>
        <p className="text-sm text-slate-500">
          Columns: untick to leave off, type a new heading, number them to change the order. The
          bilty number always prints.
        </p>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {m.columns.map((c, i) => {
            const def = MANIFEST_COLUMNS.find((d) => d.key === c.key);
            const fixed = c.key === 'number';
            return (
              <div
                key={c.key}
                className="grid grid-cols-[auto_1fr_4.5rem] items-center gap-3 px-3 py-1.5 sm:grid-cols-[auto_10rem_1fr_4.5rem]"
              >
                <input type="hidden" name="mColumn" value={c.key} />
                {fixed ? <input type="hidden" name={`mShow:${c.key}`} value="on" /> : null}
                <input
                  type="checkbox"
                  name={fixed ? undefined : `mShow:${c.key}`}
                  defaultChecked={c.show}
                  disabled={off || fixed}
                  aria-label={`Print ${def?.label}`}
                  className="h-4 w-4"
                />
                <span className="hidden text-sm text-slate-700 sm:block">{def?.label}</span>
                <input
                  name={`mLabel:${c.key}`}
                  defaultValue={c.label === def?.label ? '' : c.label}
                  placeholder={def?.label}
                  aria-label={`Heading for ${def?.label}`}
                  maxLength={40}
                  disabled={off}
                  className={small}
                />
                <input
                  name={`mOrder:${c.key}`}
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
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {(Object.keys(MANIFEST_DETAILS) as ManifestDetail[]).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name={`mOpt:${k}`}
                defaultChecked={!m.hide.includes(k)}
                disabled={off}
                className="h-4 w-4"
              />
              {MANIFEST_DETAILS[k]}
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Signature boxes, one per line (up to 4; empty for none)
            <textarea
              name="mSignatures"
              rows={4}
              defaultValue={m.signatures.join('\n')}
              disabled={off}
              className={input}
            />
          </label>
          <div className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              Note (optional)
              <textarea
                name="mNote"
                rows={2}
                maxLength={500}
                defaultValue={m.note ?? ''}
                disabled={off}
                className={input}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Text size
              <select name="mFont" defaultValue={m.fontSize} disabled={off} className={input}>
                {PRINT_FONT_SIZES.map((f) => (
                  <option key={f} value={f}>
                    {PRINT_FONT_SIZE_LABELS[f]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Panel>

      {canEdit ? (
        <SubmitButton
          pendingText="Saving…"
          hint="Every bilty and manifest printed from now on uses this design, including shared links. Amounts and GST never change; only how they are laid out."
        >
          Save print design
        </SubmitButton>
      ) : null}
    </form>
  );
}
