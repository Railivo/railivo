'use client';

import {
  formatInr,
  type PartyAddressDto,
  type PortalBookAgainDto,
  type PublicQuoteDto,
  paiseToRupeesInput,
  type StationRef,
} from '@railivo/shared';
import { Bike, Store } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { FormAlert, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { StationCombobox } from '@/components/station-combobox';
import { Card } from '@/components/ui';
import { gramsToKgInput } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import { portalBookAction, portalQuoteAction } from '../portal/actions';
import { bookAction, quoteAction } from './actions';

// Chosen here rather than passed in: server actions passed as props break hydration.
const ACTIONS = {
  public: { book: bookAction, quote: quoteAction },
  portal: { book: portalBookAction, quote: portalQuoteAction },
};

const noAdd = async () => ({ error: 'Choose a station from the list' });

function Section({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold text-ink">
        <span className="grid size-6 place-items-center rounded-full bg-ink text-xs text-white">
          {step}
        </span>
        {title}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

/**
 * Online booking (decision 0037): route, handover, goods and contacts on one page, with a price
 * estimate as you type. Sending it reaches the office first, which calls to confirm.
 * In the customer portal (decision 0039) the sender is known from the login, so their own name
 * and number aren't asked.
 */
export function BookingForm({
  stations,
  variant = 'public',
  places = [],
  initial,
}: {
  stations: StationRef[];
  /** A portal customer's saved pickup places (decision 0040). */
  places?: PartyAddressDto[];
  /** "Book again" from a past request (decision 0047): it starts filled, all still editable. */
  initial?: PortalBookAgainDto;
  /** The public website, or a signed-in customer's portal (sender known). */
  variant?: keyof typeof ACTIONS;
}) {
  const { book, quote } = ACTIONS[variant];
  const knownSender = variant === 'portal';
  const [state, action] = useActionState<FormState, FormData>(book, {});
  const errors = state.fieldErrors ?? {};
  const [origin, setOrigin] = useState(initial?.originStationId ?? '');
  const [destination, setDestination] = useState(initial?.destinationStationId ?? '');
  const [weight, setWeight] = useState(
    initial?.weightGrams ? gramsToKgInput(initial.weightGrams) : '',
  );
  const [handover, setHandover] = useState<'drop' | 'pickup'>(initial?.pickup ? 'pickup' : 'drop');
  const [place, setPlace] = useState<PartyAddressDto>();
  const [estimate, setEstimate] = useState<PublicQuoteDto['estimate'] | 'none' | null>(null);

  // A fresh estimate shortly after the route or weight stops changing.
  useEffect(() => {
    if (!origin || !destination || !weight) {
      setEstimate(null);
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      const e = await quote(origin, destination, weight);
      if (live) setEstimate(e ?? 'none');
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [origin, destination, weight, quote]);

  return (
    <form action={action} className="space-y-5">
      <FormAlert state={state} />
      {knownSender ? null : (
        // Left empty by people; bots fill every field.
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      )}
      <input type="hidden" name="originStationId" value={origin} />
      <input type="hidden" name="destinationStationId" value={destination} />

      <Section step={1} title="Where">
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
        <TextField
          label="When (optional)"
          name="wantedBy"
          type="date"
          state={state}
          hint="The day you'd like it sent"
        />
      </Section>

      <Section step={2} title="Handing it over">
        <fieldset className="sm:col-span-2">
          <legend className="sr-only">Pickup or drop</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                [
                  'drop',
                  Store,
                  'I’ll drop it at the station',
                  'At the parcel office; we share the address and timing',
                ],
                ['pickup', Bike, 'Pick it up from me', 'From your door or shop'],
              ] as const
            ).map(([value, Icon, label, sub]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${
                  handover === value
                    ? 'border-ink bg-ink/[0.03] shadow-soft'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="handover"
                  value={value}
                  checked={handover === value}
                  onChange={() => setHandover(value)}
                  className="sr-only"
                />
                <Icon className="mt-0.5 size-5 shrink-0 text-ink" />
                <span>
                  <span className="block font-semibold text-ink">{label}</span>
                  <span className="text-xs text-slate-500">{sub}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {handover === 'pickup' ? (
          <>
            {knownSender && places.length ? (
              <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
                Saved place
                <select
                  value={place?.id ?? ''}
                  onChange={(e) => setPlace(places.find((p) => p.id === e.target.value))}
                  className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
                >
                  <option value="">Somewhere else</option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} · {p.pincode}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {/* Keyed by the chosen place, so choosing one fills both boxes, which stay editable. */}
            <div key={`address-${place?.id ?? ''}`} className="sm:col-span-2">
              <TextAreaField
                label="Pickup address"
                name="pickupAddress"
                rows={2}
                state={state}
                defaultValue={
                  place
                    ? [
                        place.address,
                        place.contactName || place.contactMobile
                          ? `Contact: ${[place.contactName, place.contactMobile].filter(Boolean).join(', ')}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join('. ')
                    : (initial?.pickupAddress ?? undefined)
                }
              />
            </div>
            <TextField
              key={`pincode-${place?.id ?? ''}`}
              label="Pincode"
              name="pickupPincode"
              inputMode="numeric"
              autoComplete="postal-code"
              state={state}
              defaultValue={place?.pincode ?? initial?.pickupPincode}
            />
            {knownSender ? (
              <p className="self-end text-xs text-slate-500">
                <Link href="/portal/addresses" className="font-medium text-brand-700">
                  Manage saved places
                </Link>
              </p>
            ) : null}
          </>
        ) : null}
      </Section>

      <Section step={3} title="What you're sending">
        <TextField
          label="Packages"
          name="packages"
          inputMode="numeric"
          required
          state={state}
          defaultValue={initial?.packages}
        />
        <label className="block text-sm font-medium text-slate-700">
          Total weight (kg)<span className="text-red-600"> *</span>
          <input
            name="weightKg"
            inputMode="decimal"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            required
            aria-invalid={errors.weightGrams ? true : undefined}
            className={`mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm shadow-soft ${
              errors.weightGrams ? 'border-red-400' : 'border-slate-200'
            }`}
          />
          {errors.weightGrams ? (
            <span className="mt-1 block text-sm text-red-600">{errors.weightGrams}</span>
          ) : null}
        </label>
        <TextField
          label="What it is"
          name="goods"
          required
          placeholder="e.g. Machine parts in cartons"
          state={state}
          defaultValue={initial?.goods}
        />
        <TextField
          label="Value (₹, optional)"
          name="declaredValue"
          errorKey="declaredValuePaise"
          inputMode="decimal"
          state={state}
          hint="Goods worth ₹50,000 or more need an e-way bill"
          defaultValue={
            initial?.declaredValuePaise != null
              ? paiseToRupeesInput(initial.declaredValuePaise)
              : undefined
          }
        />
      </Section>

      <Section step={4} title={knownSender ? 'Receiver' : 'Who'}>
        {knownSender ? null : (
          <>
            <TextField label="Your name" name="name" required autoComplete="name" state={state} />
            <TextField
              label="Your mobile"
              name="mobile"
              type="tel"
              inputMode="tel"
              required
              autoComplete="tel"
              state={state}
              hint="We call you on this number to confirm"
            />
          </>
        )}
        <TextField
          label="Receiver's name"
          name="receiverName"
          required
          state={state}
          defaultValue={initial?.receiverName}
        />
        <TextField
          label="Receiver's mobile (optional)"
          name="receiverMobile"
          type="tel"
          inputMode="tel"
          state={state}
          defaultValue={initial?.receiverMobile}
        />
        {knownSender ? null : (
          <TextField
            label="Email (optional)"
            name="email"
            type="email"
            autoComplete="email"
            state={state}
          />
        )}
        <div className="sm:col-span-2">
          <TextAreaField label="Anything else (optional)" name="notes" rows={2} state={state} />
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" name="acceptTerms" className="mt-0.5 h-4 w-4" required />
          <span>
            The goods aren’t prohibited: no explosives, inflammables, narcotics, cash or jewellery.
            {errors.acceptTerms ? (
              <span className="block text-red-600">{errors.acceptTerms}</span>
            ) : null}
          </span>
        </label>
      </Section>

      {/* A slim bar that follows the page: the price so far and the one button. */}
      <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 shadow-float backdrop-blur-xl">
        <div aria-live="polite" className="min-w-0">
          {estimate && estimate !== 'none' ? (
            <>
              <p className="text-xl font-extrabold leading-tight tracking-tight text-ink tabular-nums">
                ≈ {formatInr(estimate.freightPaise)}
              </p>
              <p className="truncate text-xs text-slate-500">
                {estimate.chargeableKg} kg{estimate.minChargeApplied ? ', minimum charge' : ''} ·
                plus GST · confirmed when we call
              </p>
            </>
          ) : (
            <p className="text-xs text-slate-600">
              {estimate === 'none'
                ? 'We’ll quote this route when we call.'
                : 'Choose stations and weight for a price.'}
            </p>
          )}
        </div>
        <div className="shrink-0 [&_button]:whitespace-nowrap">
          <SubmitButton
            pendingText="Sending…"
            hint="Sends your request to our office. Nothing is charged now; we call you to confirm the price and pickup."
          >
            Request booking
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
