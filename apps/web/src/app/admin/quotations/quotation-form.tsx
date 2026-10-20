'use client';

import {
  type BranchDto,
  type ModeSettingDto,
  type PartyDto,
  paiseToRupeesInput,
  type QuotationDto,
  type RateBasis,
  type StationRef,
  TRANSPORT_MODE_LABELS,
  type TransportMode,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { Hint } from '@/components/hint';
import { StationCombobox } from '@/components/station-combobox';
import { buttonClass, Card } from '@/components/ui';
import { readRupees } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import { saveQuotationAction } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-black/5';

interface Line {
  key: string;
  originStationId: string;
  destinationStationId: string;
  originCity: string;
  destinationCity: string;
  rateBasis: RateBasis;
  rate: string;
  min: string;
  fixed: string;
  description: string;
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
function plusDays(days: number) {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const rupees = (p: number | null | undefined) => (p == null ? '' : paiseToRupeesInput(p));
const blankLine = (): Line => ({
  key: `l-${Math.random().toString(36).slice(2)}`,
  originStationId: '',
  destinationStationId: '',
  originCity: '',
  destinationCity: '',
  rateBasis: 'PER_KG',
  rate: '',
  min: '',
  fixed: '',
  description: '',
});

export function QuotationForm({
  quotation,
  branches,
  modes,
  stations,
  parties,
}: {
  quotation?: QuotationDto;
  branches: BranchDto[];
  modes: ModeSettingDto[];
  stations: StationRef[];
  parties: PartyDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveQuotationAction.bind(null, quotation?.id ?? null),
    {},
  );
  const errors = state.fieldErrors ?? {};
  const enabled = modes.filter((m) => m.enabled || m.mode === quotation?.mode);
  const [branchId, setBranchId] = useState(quotation?.branch.id ?? branches[0]?.id ?? '');
  const [mode, setMode] = useState<TransportMode>(quotation?.mode ?? enabled[0]?.mode ?? 'RAIL');
  const [partyId, setPartyId] = useState(quotation?.partyId ?? '');
  const [customer, setCustomer] = useState({
    name: quotation?.customerName ?? '',
    mobile: quotation?.customerMobile ?? '',
    email: quotation?.customerEmail ?? '',
    address: quotation?.customerAddress ?? '',
  });
  const [quoteDate, setQuoteDate] = useState(quotation?.quoteDate ?? today());
  const [validUntil, setValidUntil] = useState(quotation?.validUntil ?? plusDays(30));
  const [notes, setNotes] = useState(quotation?.notes ?? '');
  const [lines, setLines] = useState<Line[]>(
    quotation?.lines.map((l) => ({
      key: l.id,
      originStationId: l.originStation?.id ?? '',
      destinationStationId: l.destinationStation?.id ?? '',
      originCity: l.originStation ? '' : l.originCity,
      destinationCity: l.destinationStation ? '' : l.destinationCity,
      rateBasis: l.rateBasis,
      rate: rupees(l.ratePerKgPaise),
      min: rupees(l.minChargePaise),
      fixed: rupees(l.fixedAmountPaise),
      description: l.description ?? '',
    })) ?? [blankLine()],
  );
  const set = (key: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const payload = JSON.stringify({
    branchId,
    mode,
    partyId: partyId || null,
    customerName: customer.name,
    customerMobile: customer.mobile,
    customerEmail: customer.email,
    customerAddress: customer.address,
    quoteDate,
    validUntil,
    notes,
    lines: lines.map((l) => ({
      originStationId: mode === 'RAIL' ? l.originStationId || null : null,
      destinationStationId: mode === 'RAIL' ? l.destinationStationId || null : null,
      originCity: mode === 'RAIL' ? '' : l.originCity,
      destinationCity: mode === 'RAIL' ? '' : l.destinationCity,
      rateBasis: l.rateBasis,
      ratePerKgPaise: l.rateBasis === 'PER_KG' ? readRupees(l.rate).paise : null,
      minChargePaise: l.rateBasis === 'PER_KG' ? readRupees(l.min).paise : null,
      fixedAmountPaise: l.rateBasis === 'FIXED' ? readRupees(l.fixed).paise : null,
      description: l.description,
    })),
  });
  const err = (i: number, k: string) => errors[`lines.${i}.${k}`];

  return (
    <form action={action} className="max-w-5xl space-y-6">
      <input type="hidden" name="payload" value={payload} />
      <FormAlert state={state} />
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-4">
          <label className="block text-sm font-medium text-slate-700">
            Branch
            <select
              value={branchId}
              disabled={Boolean(quotation)}
              onChange={(e) => setBranchId(e.target.value)}
              className={input}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Mode
            <select
              value={mode}
              disabled={Boolean(quotation)}
              onChange={(e) => setMode(e.target.value as TransportMode)}
              className={input}
            >
              {enabled.map((m) => (
                <option key={m.mode} value={m.mode}>
                  {TRANSPORT_MODE_LABELS[m.mode]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Quote date
            <input
              type="date"
              value={quoteDate}
              onChange={(e) => setQuoteDate(e.target.value)}
              className={input}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Valid until
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className={input}
            />
            {errors.validUntil ? (
              <span className="mt-1 block text-sm text-red-600">{errors.validUntil}</span>
            ) : null}
          </label>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="flex items-center gap-1 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Customer
          <Hint>
            Pick a saved customer, or type the details of someone new. New contacts are not saved as
            customers until they book.
          </Hint>
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Saved customer
            <select
              value={partyId}
              onChange={(e) => {
                const p = parties.find((x) => x.id === e.target.value);
                setPartyId(e.target.value);
                if (p) {
                  setCustomer({
                    name: p.name,
                    mobile: p.mobile ?? '',
                    email: p.email ?? '',
                    address: p.address ?? '',
                  });
                }
              }}
              className={input}
            >
              <option value="">New / not saved</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Name
            <input
              value={customer.name}
              onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
              className={input}
            />
            {errors.customerName ? (
              <span className="mt-1 block text-sm text-red-600">{errors.customerName}</span>
            ) : null}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Mobile
            <input
              value={customer.mobile}
              inputMode="tel"
              onChange={(e) => setCustomer({ ...customer, mobile: e.target.value })}
              className={input}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Email
            <input
              value={customer.email}
              onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
              className={input}
            />
            {errors.customerEmail ? (
              <span className="mt-1 block text-sm text-red-600">{errors.customerEmail}</span>
            ) : null}
          </label>
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            Address
            <textarea
              rows={2}
              value={customer.address}
              onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
              className={input}
            />
          </label>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Routes and rates
        </h2>
        {lines.map((l, i) => (
          <div key={l.key} className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {mode === 'RAIL' ? (
                <>
                  <StationCombobox
                    label="From station"
                    stations={stations}
                    value={l.originStationId}
                    onChange={(id) => set(l.key, { originStationId: id })}
                    error={err(i, 'originStationId')}
                    canAdd={false}
                    onAdd={async () => ({ error: 'Add stations under Masters → Stations' })}
                  />
                  <StationCombobox
                    label="To station"
                    stations={stations}
                    value={l.destinationStationId}
                    onChange={(id) => set(l.key, { destinationStationId: id })}
                    error={err(i, 'destinationStationId')}
                    canAdd={false}
                    onAdd={async () => ({ error: 'Add stations under Masters → Stations' })}
                  />
                </>
              ) : (
                <>
                  <label className="block text-sm font-medium text-slate-700">
                    From city
                    <input
                      value={l.originCity}
                      onChange={(e) => set(l.key, { originCity: e.target.value })}
                      className={input}
                    />
                    {err(i, 'originCity') ? (
                      <span className="text-sm text-red-600">{err(i, 'originCity')}</span>
                    ) : null}
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    To city
                    <input
                      value={l.destinationCity}
                      onChange={(e) => set(l.key, { destinationCity: e.target.value })}
                      className={input}
                    />
                    {err(i, 'destinationCity') ? (
                      <span className="text-sm text-red-600">{err(i, 'destinationCity')}</span>
                    ) : null}
                  </label>
                </>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-[auto_1fr_1fr_2fr] sm:items-end">
              <div className="flex gap-1" role="radiogroup" aria-label="Rate basis">
                {(['PER_KG', 'FIXED'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={l.rateBasis === b}
                    onClick={() => set(l.key, { rateBasis: b })}
                    className={`rounded-xl border px-3 py-2 text-sm font-medium ${
                      l.rateBasis === b
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-slate-300 text-slate-700'
                    }`}
                  >
                    {b === 'PER_KG' ? 'Per kg' : 'Fixed'}
                  </button>
                ))}
              </div>
              {l.rateBasis === 'PER_KG' ? (
                <>
                  <label className="block text-sm font-medium text-slate-700">
                    Rate per kg (₹)
                    <input
                      value={l.rate}
                      inputMode="decimal"
                      onChange={(e) => set(l.key, { rate: e.target.value })}
                      className={input}
                    />
                    {err(i, 'ratePerKgPaise') ? (
                      <span className="text-sm text-red-600">{err(i, 'ratePerKgPaise')}</span>
                    ) : null}
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Minimum (₹)
                    <input
                      value={l.min}
                      inputMode="decimal"
                      onChange={(e) => set(l.key, { min: e.target.value })}
                      className={input}
                    />
                  </label>
                </>
              ) : (
                <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
                  Fixed amount (₹)
                  <input
                    value={l.fixed}
                    inputMode="decimal"
                    onChange={(e) => set(l.key, { fixed: e.target.value })}
                    className={input}
                  />
                  {err(i, 'fixedAmountPaise') ? (
                    <span className="text-sm text-red-600">{err(i, 'fixedAmountPaise')}</span>
                  ) : null}
                </label>
              )}
              <label className="block text-sm font-medium text-slate-700">
                Details (optional)
                <input
                  value={l.description}
                  placeholder="e.g. Hardware, about 500 kg a week"
                  onChange={(e) => set(l.key, { description: e.target.value })}
                  className={input}
                />
              </label>
            </div>
            {lines.length > 1 ? (
              <button
                type="button"
                onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
                className="text-sm font-medium text-red-700 hover:underline"
              >
                Remove this route
              </button>
            ) : null}
          </div>
        ))}
        {errors.lines ? <p className="text-sm text-red-600">{errors.lines}</p> : null}
        <button
          type="button"
          onClick={() => setLines([...lines, blankLine()])}
          className="rounded-xl border border-dashed border-slate-400 px-3 py-2 text-sm text-slate-700"
        >
          + Add a route
        </button>
      </Card>

      <Card className="p-5">
        <label className="block text-sm font-medium text-slate-700">
          Notes (printed)
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={input}
          />
        </label>
      </Card>

      <div className="flex gap-2">
        <SubmitButton
          hint={
            quotation
              ? 'Saves the changes. The quotation number stays the same.'
              : 'Saves the quotation with the next number for this branch and year. You can then print it or send it by WhatsApp.'
          }
        >
          {quotation ? 'Save quotation' : 'Make quotation'}
        </SubmitButton>
        <Link
          href={quotation ? `/admin/quotations/${quotation.id}` : '/admin/quotations'}
          className={buttonClass('secondary')}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
