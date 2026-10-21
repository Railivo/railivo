'use client';

import {
  STICKER_EXAMPLE_VALUES,
  STICKER_FIELDS,
  STICKER_LINE_SIZE_LABELS,
  type StickerLine,
  type StickerLineSize,
  type StickerSettings,
  type StickerTemplate,
  stickerLayout,
  unknownStickerFields,
} from '@railivo/shared';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { Hint } from '@/components/hint';
import { StickerFace } from '@/components/sticker-face';
import { buttonClass, Card } from '@/components/ui';
import { saveStickersAction } from './actions';

const input =
  'block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm shadow-soft disabled:bg-slate-50';
const small = 'rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-soft';

const newLine = (): StickerLine => ({
  text: '',
  size: 'M',
  style: 'bold',
  upper: false,
  place: 'top',
});

/** Previews at two common sizes, with example values. */
const PREVIEWS = [
  { label: '20 on a page', layout: stickerLayout(20) },
  { label: '6 on a page', layout: stickerLayout(6) },
];

export function StickerEditor({
  initial,
  canEdit,
  companyCode,
}: {
  initial: StickerSettings;
  canEdit: boolean;
  /** Used for {mark} when no marking code is set. */
  companyCode: string;
}) {
  const [settings, setSettings] = useState(initial);
  const [current, setCurrent] = useState(initial.defaultId);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [saving, startSave] = useTransition();
  // The line whose text box was used last, so "Add field" knows where to put the field.
  const focused = useRef<{ index: number; el: HTMLInputElement | null }>({ index: 0, el: null });

  const t = settings.templates.find((x) => x.id === current) ?? settings.templates[0];
  if (!t) return null;

  const update = (patch: Partial<StickerTemplate>) => {
    setMessage({});
    setSettings((s) => ({
      ...s,
      templates: s.templates.map((x) => (x.id === t.id ? { ...x, ...patch } : x)),
    }));
  };
  const setLine = (i: number, patch: Partial<StickerLine>) =>
    update({ lines: t.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const moveLine = (i: number, by: number) => {
    const lines = [...t.lines];
    const [l] = lines.splice(i, 1);
    if (l) lines.splice(i + by, 0, l);
    update({ lines });
  };
  const insertField = (key: string) => {
    const { index, el } = focused.current;
    const line = t.lines[index];
    if (!line) return;
    const token = `{${key}}`;
    const at = el?.selectionStart ?? line.text.length;
    setLine(index, { text: line.text.slice(0, at) + token + line.text.slice(at) });
  };
  const addLayout = () => {
    const id = `layout-${Date.now().toString(36)}`;
    setSettings((s) => ({
      ...s,
      templates: [...s.templates, { ...t, id, name: `${t.name} (copy)` }],
    }));
    setCurrent(id);
  };
  const removeLayout = () => {
    setSettings((s) => {
      const templates = s.templates.filter((x) => x.id !== t.id);
      const first = templates[0]?.id ?? '';
      setCurrent(first);
      return { templates, defaultId: s.defaultId === t.id ? first : s.defaultId };
    });
  };
  const preview = {
    ...STICKER_EXAMPLE_VALUES,
    mark: settings.markCode?.trim() || companyCode,
  };
  const unknown = [...new Set(t.lines.flatMap((l) => unknownStickerFields(l.text)))];

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <label className="block text-sm font-medium text-slate-700">
          Your marking code
          <input
            value={settings.markCode ?? ''}
            onChange={(e) => {
              setMessage({});
              setSettings((s) => ({ ...s, markCode: e.target.value.toUpperCase() }));
            }}
            disabled={!canEdit}
            maxLength={12}
            placeholder={companyCode}
            className={`mt-1 w-40 font-mono uppercase ${input}`}
          />
        </label>
        <p className="max-w-xl text-sm text-slate-500">
          Your short name on parcels, printed wherever a layout has <code>{'{mark}'}</code>, so the
          destination knows whose parcels they are, e.g. NS in MAS/NS/12/AJIT. Left empty, it is{' '}
          <strong>{companyCode}</strong>, the code in your bilty numbers.
        </p>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {settings.templates.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setCurrent(x.id)}
            aria-pressed={x.id === t.id}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
              x.id === t.id
                ? 'bg-ink text-white shadow-float'
                : 'bg-white text-slate-700 shadow-soft'
            }`}
          >
            {x.name}
            {x.id === settings.defaultId ? ' ★' : ''}
          </button>
        ))}
        {canEdit && settings.templates.length < 10 ? (
          <button type="button" onClick={addLayout} className={buttonClass('secondary')}>
            <Plus className="size-4" aria-hidden /> New layout
          </button>
        ) : null}
        <Hint>
          Make a layout for each way you mark parcels, e.g. one for the consignee’s parcels and one
          for marking loads by destination. ★ is the one the print page opens with.
        </Hint>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <Card className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <label className="block text-sm font-medium text-slate-700">
              Layout name
              <input
                value={t.name}
                onChange={(e) => update({ name: e.target.value })}
                disabled={!canEdit}
                maxLength={60}
                className={`mt-1 ${input}`}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={t.showQr}
                onChange={(e) => update({ showQr: e.target.checked })}
                disabled={!canEdit}
                className="size-4"
              />
              QR code
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="radio"
                checked={settings.defaultId === t.id}
                onChange={() => setSettings((s) => ({ ...s, defaultId: t.id }))}
                disabled={!canEdit}
                className="size-4"
              />
              Open with this one ★
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Lines, top to bottom</p>
            {t.lines.map((l, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: lines have no id; they move with their index
                key={i}
                className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2 md:grid-cols-[1fr_auto]"
              >
                <input
                  value={l.text}
                  onChange={(e) => setLine(i, { text: e.target.value })}
                  onFocus={(e) => {
                    focused.current = { index: i, el: e.currentTarget };
                  }}
                  onSelect={(e) => {
                    focused.current = { index: i, el: e.currentTarget };
                  }}
                  disabled={!canEdit}
                  placeholder="Text and {fields}, e.g. {to_code}/NS/{dest_pkgs}/{agent}"
                  aria-label={`Line ${i + 1}`}
                  className={`${input} font-mono`}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={l.size}
                    onChange={(e) => setLine(i, { size: e.target.value as StickerLineSize })}
                    disabled={!canEdit}
                    aria-label="Size"
                    className={small}
                  >
                    {Object.entries(STICKER_LINE_SIZE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    value={l.style}
                    onChange={(e) => setLine(i, { style: e.target.value as StickerLine['style'] })}
                    disabled={!canEdit}
                    aria-label="Style"
                    className={small}
                  >
                    <option value="bold">Bold</option>
                    <option value="normal">Normal</option>
                    <option value="box">White on black</option>
                  </select>
                  <select
                    value={l.place}
                    onChange={(e) => setLine(i, { place: e.target.value as StickerLine['place'] })}
                    disabled={!canEdit}
                    aria-label="Where"
                    className={small}
                  >
                    <option value="top">Top</option>
                    <option value="bottom">Bottom</option>
                  </select>
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={l.upper}
                      onChange={(e) => setLine(i, { upper: e.target.checked })}
                      disabled={!canEdit}
                      className="size-3.5"
                    />
                    CAPS
                  </label>
                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={() => moveLine(i, -1)}
                        aria-label="Move up"
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                      >
                        <ArrowUp className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        disabled={i === t.lines.length - 1}
                        onClick={() => moveLine(i, 1)}
                        aria-label="Move down"
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                      >
                        <ArrowDown className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        disabled={t.lines.length === 1}
                        onClick={() => update({ lines: t.lines.filter((_, j) => j !== i) })}
                        aria-label="Remove line"
                        className="rounded-md p-1 text-red-600 hover:bg-red-50 disabled:opacity-30"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
            {canEdit && t.lines.length < 10 ? (
              <button
                type="button"
                onClick={() => update({ lines: [...t.lines, newLine()] })}
                className={buttonClass('secondary')}
              >
                <Plus className="size-4" aria-hidden /> Add line
              </button>
            ) : null}
            {unknown.length ? (
              <p className="text-sm text-red-700">
                Not a field: {unknown.map((k) => `{${k}}`).join(', ')}. Check the spelling against
                the list below; it would print as typed.
              </p>
            ) : null}
          </div>

          <div>
            <p className="text-sm font-medium text-slate-700">
              Fields{' '}
              <span className="font-normal text-slate-500">
                (click one to put it in the line you were typing in)
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {STICKER_FIELDS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  disabled={!canEdit}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertField(f.key)}
                  title={`${f.label}, e.g. ${f.example}`}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs shadow-soft hover:border-brand-600 disabled:opacity-60"
                >
                  <span className="font-mono text-brand-700">{`{${f.key}}`}</span>{' '}
                  <span className="text-slate-600">{f.label}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {'{dest_pkgs}'} counts every package on the load going to that destination, across
              bilties; {'{dest_pkg}'} numbers them 1, 2, 3… The agent is the load’s destination
              agent, or the agent set up for that station under Masters → Agents.
            </p>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  startSave(async () => {
                    setMessage(await saveStickersAction(settings));
                  })
                }
                className={buttonClass('primary')}
              >
                {saving ? 'Saving…' : 'Save layouts'}
              </button>
              {settings.templates.length > 1 ? (
                <button type="button" onClick={removeLayout} className={buttonClass('danger')}>
                  Delete this layout
                </button>
              ) : null}
              {message.error ? <span className="text-sm text-red-700">{message.error}</span> : null}
              {message.success ? (
                <span className="text-sm text-green-700">{message.success}</span>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Only people who can change settings can edit these.
            </p>
          )}
        </Card>

        <div className="space-y-4">
          <p className="text-sm font-medium text-slate-700">Preview, with example values</p>
          {PREVIEWS.map((p) => (
            <figure key={p.label} className="space-y-1">
              <div
                className="shadow-soft"
                style={{ width: `${p.layout.widthMm}mm`, height: `${p.layout.heightMm}mm` }}
              >
                <StickerFace
                  template={t}
                  values={preview}
                  scale={p.layout.scale}
                  widthMm={p.layout.widthMm}
                  qrSvg={null}
                />
              </div>
              <figcaption className="text-xs text-slate-500">{p.label}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
