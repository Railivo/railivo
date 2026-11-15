'use client';

import {
  type BranchDto,
  type ModeSettingDto,
  type PartyAddressDto,
  type PartyDto,
  paiseToRupeesInput,
  REQUIREMENT_SOURCE_LABELS,
  REQUIREMENT_SOURCES,
  type RequirementDto,
  type StationRef,
  TRANSPORT_MODE_LABELS,
  type TransportMode,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { FormAlert, SelectField, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { StationCombobox } from '@/components/station-combobox';
import { buttonClass, Card } from '@/components/ui';
import { gramsToKgInput } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import { partyPlacesAction, saveRequirementAction } from './actions';

function partyLabel(p: PartyDto) {
  return [p.name, p.mobile, p.city].filter(Boolean).join(' · ');
}

/** A request to move goods, as the office takes it down: route, goods, customer, pickup. */
export function RequirementForm({
  requirement: r,
  branches,
  modes,
  stations,
  parties,
}: {
  requirement?: RequirementDto;
  branches: BranchDto[];
  modes: ModeSettingDto[];
  stations: StationRef[];
  /** The address book; a customer picked from it is linked to the requirement. */
  parties: PartyDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveRequirementAction.bind(null, r?.id ?? null),
    {},
  );
  const errors = state.fieldErrors ?? {};
  const [mode, setMode] = useState<TransportMode>(r?.mode ?? modes[0]?.mode ?? 'RAIL');
  const [origin, setOrigin] = useState(r?.originStation?.id ?? '');
  const [destination, setDestination] = useState(r?.destinationStation?.id ?? '');
  const [pickup, setPickup] = useState(r?.pickup ?? false);
  const [partyId, setPartyId] = useState(r?.partyId ?? '');
  const [customer, setCustomer] = useState({
    name: r?.customerName ?? '',
    mobile: r?.customerMobile ?? '',
    email: r?.customerEmail ?? '',
  });
  const [place, setPlace] = useState({
    address: r?.pickupAddress ?? '',
    pincode: r?.pickupPincode ?? '',
  });
  const [places, setPlaces] = useState<PartyAddressDto[]>([]);
  const linked = partyId ? parties.find((p) => p.id === partyId) : undefined;

  // The linked customer's saved pickup places (decision 0050).
  useEffect(() => {
    let live = true;
    if (!partyId) {
      setPlaces([]);
      return;
    }
    partyPlacesAction(partyId).then((rows) => {
      if (live) setPlaces(rows);
    });
    return () => {
      live = false;
    };
  }, [partyId]);

  function onName(value: string) {
    const match = parties.find((p) => partyLabel(p) === value);
    if (match) {
      setPartyId(match.id);
      setCustomer({ name: match.name, mobile: match.mobile ?? '', email: match.email ?? '' });
    } else {
      setCustomer({ ...customer, name: value });
    }
  }
  const rail = mode === 'RAIL';
  const noAdd = async () => ({ error: 'Add stations under Masters → Stations' });

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-6">
        <FormAlert state={state} />
        <section className="grid gap-5 sm:grid-cols-2">
          <h2 className="font-semibold text-slate-900 sm:col-span-2">How it came in</h2>
          <SelectField
            label="Came by"
            name="source"
            state={state}
            defaultValue={r?.source ?? 'WALK_IN'}
            options={REQUIREMENT_SOURCES.map((s) => ({
              value: s,
              label: REQUIREMENT_SOURCE_LABELS[s],
            }))}
          />
          <SelectField
            label="Office that handles it"
            name="branchId"
            hint="Leave empty if it isn't decided; everyone in the office sees it"
            state={state}
            defaultValue={r?.branch?.id}
            emptyLabel="Not decided"
            options={branches.map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` }))}
          />
        </section>

        <section className="grid gap-5 sm:grid-cols-2">
          <h2 className="font-semibold text-slate-900 sm:col-span-2">Route</h2>
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            By
            <select
              name="mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as TransportMode)}
              className="mt-1 block w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
            >
              {modes.map((m) => (
                <option key={m.mode} value={m.mode}>
                  {TRANSPORT_MODE_LABELS[m.mode]}
                </option>
              ))}
            </select>
          </label>
          {rail ? (
            <>
              <input type="hidden" name="originStationId" value={origin} />
              <input type="hidden" name="destinationStationId" value={destination} />
              <StationCombobox
                label="From station"
                stations={stations}
                value={origin}
                onChange={setOrigin}
                error={errors.originStationId}
                canAdd={false}
                onAdd={noAdd}
              />
              <StationCombobox
                label="To station"
                stations={stations}
                value={destination}
                onChange={setDestination}
                error={errors.destinationStationId}
                canAdd={false}
                onAdd={noAdd}
              />
            </>
          ) : (
            <>
              <TextField
                label="From city"
                name="originCity"
                errorKey="originStationId"
                state={state}
                defaultValue={r?.originCity}
              />
              <TextField
                label="To city"
                name="destinationCity"
                errorKey="destinationStationId"
                state={state}
                defaultValue={r?.destinationCity}
              />
            </>
          )}
          <TextField
            label="Wanted by"
            name="wantedBy"
            type="date"
            state={state}
            defaultValue={r?.wantedBy}
          />
        </section>

        <section className="grid gap-5 sm:grid-cols-3">
          <h2 className="font-semibold text-slate-900 sm:col-span-3">Goods</h2>
          <TextField
            label="Packages"
            name="packages"
            inputMode="numeric"
            state={state}
            defaultValue={r?.packages}
          />
          <TextField
            label="Weight (kg, about)"
            name="weightKg"
            errorKey="weightGrams"
            inputMode="decimal"
            state={state}
            defaultValue={r?.weightGrams ? gramsToKgInput(r.weightGrams) : ''}
          />
          <TextField label="What it is" name="goods" state={state} defaultValue={r?.goods} />
          <TextField
            label="Declared value (₹)"
            name="declaredValue"
            errorKey="declaredValuePaise"
            inputMode="decimal"
            state={state}
            defaultValue={
              r?.declaredValuePaise != null ? paiseToRupeesInput(r.declaredValuePaise) : ''
            }
          />
        </section>

        <section className="grid gap-5 sm:grid-cols-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 sm:col-span-3">
            <h2 className="font-semibold text-slate-900">Customer</h2>
            {linked ? (
              <span className="text-xs text-slate-500">
                From the address book ·{' '}
                <Link href={`/admin/parties/${linked.id}`} className="text-brand-700 underline">
                  {linked.name}
                </Link>{' '}
                ·{' '}
                <button
                  type="button"
                  className="text-brand-700 underline"
                  onClick={() => setPartyId('')}
                >
                  unlink
                </button>
              </span>
            ) : parties.length ? (
              <span className="text-xs text-slate-500">
                Type a saved customer’s name to link them and fill their details
              </span>
            ) : null}
          </div>
          <input type="hidden" name="partyId" value={partyId} />
          <datalist id="requirement-parties">
            {parties.map((p) => (
              <option key={p.id} value={partyLabel(p)} />
            ))}
          </datalist>
          <TextField
            label="Name"
            name="customerName"
            required
            list="requirement-parties"
            autoComplete="off"
            state={state}
            value={customer.name}
            onChange={(e) => onName(e.target.value)}
          />
          <TextField
            label="Mobile"
            name="customerMobile"
            type="tel"
            state={state}
            value={customer.mobile}
            onChange={(e) => setCustomer({ ...customer, mobile: e.target.value })}
          />
          <TextField
            label="Email"
            name="customerEmail"
            type="email"
            state={state}
            value={customer.email}
            onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
          />
          <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-3">
            <input
              type="checkbox"
              name="pickup"
              checked={pickup}
              onChange={(e) => setPickup(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              Pick up from the customer
              <span className="block text-xs text-slate-500">
                Otherwise they bring the goods to the station’s parcel office.
              </span>
            </span>
          </label>
          {pickup ? (
            <>
              {places.length ? (
                <div className="sm:col-span-3">
                  <p className="text-sm font-medium text-slate-700">Their saved places</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {places.map((p) => {
                      const on = place.address === p.address && place.pincode === p.pincode;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          title={`${p.address} · ${p.pincode}`}
                          aria-pressed={on}
                          onClick={() => setPlace({ address: p.address, pincode: p.pincode })}
                          className={`rounded-full border px-3 py-1 text-xs ${
                            on
                              ? 'border-brand-600 bg-brand-50 text-brand-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <TextAreaField
                  label="Pickup address"
                  name="pickupAddress"
                  rows={2}
                  state={state}
                  value={place.address}
                  onChange={(e) => setPlace({ ...place, address: e.target.value })}
                />
              </div>
              <TextField
                label="Pickup pincode"
                name="pickupPincode"
                inputMode="numeric"
                state={state}
                value={place.pincode}
                onChange={(e) => setPlace({ ...place, pincode: e.target.value })}
              />
            </>
          ) : null}
          <TextField
            label="Receiver"
            name="receiverName"
            state={state}
            defaultValue={r?.receiverName}
          />
          <TextField
            label="Receiver’s mobile"
            name="receiverMobile"
            type="tel"
            state={state}
            defaultValue={r?.receiverMobile}
          />
          <div className="sm:col-span-3">
            <TextAreaField
              label="Notes"
              name="notes"
              rows={2}
              state={state}
              defaultValue={r?.notes}
            />
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          <SubmitButton
            pendingText="Saving…"
            hint={
              r
                ? 'Saves your changes. Whoever it is assigned to sees them on their link.'
                : 'Adds it to the requirements list as New, for the office to assign to a leaseholder or agent.'
            }
          >
            {r ? 'Save changes' : 'Add requirement'}
          </SubmitButton>
          <Link
            href={r ? `/admin/requirements/${r.id}` : '/admin/requirements'}
            className={buttonClass('secondary')}
          >
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
