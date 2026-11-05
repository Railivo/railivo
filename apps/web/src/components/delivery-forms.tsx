'use client';

import {
  formatInr,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  type PaymentType,
  paiseToRupeesInput,
  type ShipmentStatus,
  type WorkflowChecklistDto,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { WorkflowChecklists } from './action-forms';
import { FormAlert, SubmitButton, TextField } from './form';
import { Hint, WithHint } from './hint';
import { type PhotoUpload, PhotoUploader } from './photos';
import { buttonClass } from './ui';

interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  success?: string;
}
type Action = (prev: FormState, form: FormData) => Promise<FormState>;

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm';

function indiaToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function FieldError({ state, name }: { state: FormState; name: string }) {
  const message = state.fieldErrors?.[name];
  return message ? <p className="mt-1 text-sm text-red-600">{message}</p> : null;
}

/**
 * Amount, mode and reference of a payment. In the office it also asks who took the money
 * (office or agent) and, for agents, their service charge; agents always record their own.
 */
function PaymentFields({
  state,
  who,
  defaultRupees,
  agents,
  amountLabel = 'Amount received (₹)',
}: {
  state: FormState;
  who: 'office' | 'agent';
  defaultRupees?: string;
  agents?: { id: string; name: string }[];
  amountLabel?: string;
}) {
  const [collectedBy, setCollectedBy] = useState<'OFFICE' | 'AGENT'>(
    who === 'agent' ? 'AGENT' : 'OFFICE',
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor="amount" className="block text-sm font-medium text-slate-700">
          {amountLabel}
        </label>
        <input
          id="amount"
          name="amount"
          inputMode="decimal"
          defaultValue={defaultRupees}
          className={inputClass}
        />
        <FieldError state={state} name="collection.amountPaise" />
      </div>
      <div>
        <label htmlFor="mode" className="block text-sm font-medium text-slate-700">
          Paid by
        </label>
        <select id="mode" name="mode" defaultValue="CASH" className={inputClass}>
          {PAYMENT_MODES.map((m) => (
            <option key={m} value={m}>
              {PAYMENT_MODE_LABELS[m]}
            </option>
          ))}
        </select>
      </div>
      {who === 'office' ? (
        <div>
          <label htmlFor="collectedBy" className="block text-sm font-medium text-slate-700">
            Received by
          </label>
          <select
            id="collectedBy"
            name="collectedBy"
            value={collectedBy}
            onChange={(e) => setCollectedBy(e.target.value as 'OFFICE' | 'AGENT')}
            className={inputClass}
          >
            <option value="OFFICE">Office (customer paid us directly)</option>
            <option value="AGENT">Agent (agent collected it)</option>
          </select>
        </div>
      ) : null}
      {collectedBy === 'AGENT' && who === 'office' && agents && agents.length > 1 ? (
        <div>
          <label htmlFor="agentId" className="block text-sm font-medium text-slate-700">
            Agent
          </label>
          <select id="agentId" name="agentId" className={inputClass}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      ) : collectedBy === 'AGENT' && who === 'office' && agents?.length === 1 ? (
        <input type="hidden" name="agentId" value={agents[0]?.id} />
      ) : null}
      {collectedBy === 'AGENT' ? (
        <div>
          <label htmlFor="serviceCharge" className="block text-sm font-medium text-slate-700">
            {who === 'agent' ? 'Your service charge (₹)' : 'Agent’s service charge (₹)'}
          </label>
          <input
            id="serviceCharge"
            name="serviceCharge"
            inputMode="decimal"
            className={inputClass}
          />
          <p className="mt-1 text-xs text-slate-500">
            Deducted before the rest is sent to the office.
          </p>
          <FieldError state={state} name="collection.serviceChargePaise" />
        </div>
      ) : null}
      {collectedBy === 'OFFICE' ? (
        <div>
          <label
            htmlFor="tds"
            className="flex items-center gap-1 text-sm font-medium text-slate-700"
          >
            TDS deducted (₹)
            <Hint>
              If the customer deducted TDS (e.g. 1% or 2%), enter it here. It settles the bilty
              along with the money received and goes to the TDS register. Leave blank if none.
            </Hint>
          </label>
          <input id="tds" name="tds" inputMode="decimal" className={inputClass} />
          <FieldError state={state} name="collection.tdsPaise" />
        </div>
      ) : null}
      <div>
        <label htmlFor="reference" className="block text-sm font-medium text-slate-700">
          Reference (UPI / cheque no.)
        </label>
        <input id="reference" name="reference" maxLength={80} className={inputClass} />
      </div>
      <div>
        <label htmlFor="receivedOn" className="block text-sm font-medium text-slate-700">
          Received on
        </label>
        <input
          id="receivedOn"
          name="receivedOn"
          type="date"
          defaultValue={indiaToday()}
          className={inputClass}
        />
        <FieldError state={state} name="collection.receivedOn" />
      </div>
    </div>
  );
}

/** Hand over a bilty, taking any To Pay due at the same time. */
export function DeliverForm({
  action,
  who,
  paymentType,
  outstandingPaise,
  podRequired,
  canOverride,
  agents,
  podPhotos = 0,
  photos,
  checklists,
  otp,
}: {
  action: Action;
  who: 'office' | 'agent';
  paymentType: PaymentType;
  outstandingPaise: number;
  podRequired: boolean;
  /** deliveries:FULL: may deliver with To Pay still due. */
  canOverride?: boolean;
  agents?: { id: string; name: string }[];
  /** Proof-of-delivery photos already on the bilty. */
  podPhotos?: number;
  /** Where POD photos taken here go: the bilty, through the office or agent upload. */
  photos?: { biltyId: string; upload?: PhotoUpload };
  /** The company's checklists to tick before delivering. */
  checklists?: WorkflowChecklistDto[];
  /** Delivery needs the code sent to the consignee (docs/PLAN.md 5.6). */
  otp?: {
    sentAt: string | null;
    /** Ops or an admin in the office: may deliver without the code, saying why. */
    canSkip: boolean;
    /** Sends the consignee a new code. */
    resend: Action;
  };
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const [resendState, resendAction] = useActionState<FormState, FormData>(
    otp?.resend ?? (async () => ({})),
    {},
  );
  const [skipCode, setSkipCode] = useState(false);
  const due = outstandingPaise > 0;
  if (state.success) {
    return (
      <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
        {state.success}
      </p>
    );
  }
  return (
    <form action={formAction} className="space-y-4">
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={podRequired ? 'Receiver’s name (required here)' : 'Receiver’s name'}
          name="receiverName"
          state={state}
          required={podRequired}
        />
        <TextField
          label={podRequired ? 'Receiver’s mobile (required here)' : 'Receiver’s mobile'}
          name="receiverMobile"
          type="tel"
          inputMode="tel"
          state={state}
          required={podRequired}
        />
      </div>
      {photos ? (
        <fieldset
          className={`space-y-2 rounded-xl border p-3 ${
            podRequired && podPhotos < 1 ? 'border-red-200 bg-red-50/40' : 'border-slate-200'
          }`}
        >
          <legend className="px-1 text-sm font-semibold text-slate-800">
            Proof-of-delivery photo {podRequired ? '(required here)' : '(optional)'}
          </legend>
          <p className="text-sm text-slate-600">
            {podPhotos > 0
              ? `✓ ${podPhotos} POD photo${podPhotos === 1 ? '' : 's'} added.`
              : 'Photograph the parcels with the receiver, or the signed delivery slip.'}
          </p>
          <PhotoUploader
            target={{ kind: 'bilty', id: photos.biltyId }}
            defaultCategory="POD"
            upload={photos.upload}
          />
        </fieldset>
      ) : null}
      {due ? (
        <fieldset className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
          <legend className="px-1 text-sm font-semibold text-amber-900">
            {paymentType === 'TO_PAY' ? 'To Pay' : 'Balance'} due: {formatInr(outstandingPaise)}
          </legend>
          <PaymentFields
            state={state}
            who={who}
            agents={agents}
            defaultRupees={paiseToRupeesInput(outstandingPaise)}
            amountLabel="Collected now (₹)"
          />
          {canOverride && paymentType === 'TO_PAY' ? (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" name="allowBalanceDue" className="mt-0.5 h-4 w-4" />
              <span>
                Deliver even though To Pay is still due
                <span className="block text-xs text-slate-500">
                  Office only, after speaking to the agent and customer. Say why in the note.
                </span>
              </span>
            </label>
          ) : null}
          <FieldError state={state} name="allowBalanceDue" />
        </fieldset>
      ) : null}
      {otp ? (
        <fieldset className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-800">Delivery code</legend>
          <p className="text-sm text-slate-600">
            {otp.sentAt
              ? `Sent to the consignee ${new Date(otp.sentAt).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}. Ask the receiver for it.`
              : 'No code sent yet. Mark it ready for collection or out for delivery, which sends the consignee a code.'}
          </p>
          {skipCode ? null : (
            <TextField
              label="Code from the consignee"
              name="otp"
              inputMode="numeric"
              placeholder="4 digits"
              state={state}
            />
          )}
          {resendState.error || resendState.success ? <FormAlert state={resendState} /> : null}
          <div className="flex flex-wrap items-center gap-3">
            <WithHint hint="Sends the consignee a new code by WhatsApp, SMS or a voice call. The earlier code stops working. Up to three times an hour.">
              <button
                type="submit"
                formAction={resendAction}
                formNoValidate
                className={buttonClass('secondary')}
              >
                Send a new code
              </button>
            </WithHint>
            {otp.canSkip ? (
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="withoutOtp"
                  checked={skipCode}
                  onChange={(e) => setSkipCode(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Deliver without the code
                  <span className="block text-xs text-slate-500">
                    Office only, after speaking to the agent and the customer. Say why in the note;
                    it is recorded.
                  </span>
                </span>
              </label>
            ) : null}
          </div>
        </fieldset>
      ) : null}
      <WorkflowChecklists lists={checklists} />
      <div>
        <label htmlFor="note" className="block text-sm font-medium text-slate-700">
          Note
        </label>
        <input id="note" name="note" maxLength={500} className={inputClass} />
        <FieldError state={state} name="note" />
      </div>
      <SubmitButton
        pendingText="Saving…"
        hint="Closes the bilty as delivered to the person named above. Any To Pay money entered here is recorded at the same time."
      >
        Mark delivered
      </SubmitButton>
    </form>
  );
}

/** Ready for collection / out for delivery / back from a failed attempt. */
export function DeliveryStepButtons({
  action,
  status,
  deliveryType,
  checklists = {},
}: {
  action: Action;
  status: ShipmentStatus;
  deliveryType: 'STATION' | 'DOOR';
  /** The company's checklists, by the step they come before. */
  checklists?: Partial<Record<ShipmentStatus, WorkflowChecklistDto[]>>;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const steps: { step: ShipmentStatus; label: string; hint: string }[] = [];
  if (status === 'RECEIVED_AT_DESTINATION') {
    steps.push(
      deliveryType === 'DOOR'
        ? {
            step: 'OUT_FOR_DELIVERY',
            label: 'Out for delivery',
            hint: 'The parcel has left with the delivery person for the door address.',
          }
        : {
            step: 'READY_FOR_COLLECTION',
            label: 'Ready for collection',
            hint: 'The parcel is at the parcel office and the receiver can come and collect it.',
          },
    );
  }
  if (status === 'READY_FOR_COLLECTION')
    steps.push({
      step: 'OUT_FOR_DELIVERY',
      label: 'Send out for delivery',
      hint: 'Use when the receiver asks for it to be brought to them instead of collecting.',
    });
  if (status === 'OUT_FOR_DELIVERY')
    steps.push({
      step: 'RECEIVED_AT_DESTINATION',
      label: 'Delivery failed, back with agent',
      hint: 'The receiver could not be reached or refused it; the parcel is back at the parcel office. Add the reason in the note.',
    });
  if (!steps.length) return null;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <FormAlert state={state} />
      {steps.map((s) =>
        checklists[s.step]?.length ? (
          <div key={s.step} className="basis-full">
            <WorkflowChecklists lists={checklists[s.step]} before={s.label} />
          </div>
        ) : null,
      )}
      <input
        name="note"
        placeholder="Note (optional)"
        aria-label="Note"
        maxLength={300}
        className="rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
      />
      {steps.map((s) => (
        <SubmitButton
          key={s.step}
          name="step"
          value={s.step}
          variant="secondary"
          pendingText="Saving…"
          hint={s.hint}
        >
          {s.label}
        </SubmitButton>
      ))}
    </form>
  );
}

/** Record money received outside delivery, e.g. paid at the office in advance. */
export function PaymentForm({
  action,
  outstandingPaise,
  agents,
}: {
  action: Action;
  outstandingPaise: number;
  agents?: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  if (!open) {
    return (
      <WithHint hint="For money received before or without delivery, e.g. paid at the office. It can't be more than what is still due.">
        <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(true)}>
          Record a payment
        </button>
      </WithHint>
    );
  }
  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-slate-200 p-3">
      <FormAlert state={state} />
      <PaymentFields
        state={state}
        who="office"
        agents={agents}
        defaultRupees={paiseToRupeesInput(outstandingPaise)}
      />
      <div className="flex gap-2">
        <SubmitButton pendingText="Saving…">Save payment</SubmitButton>
        <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </form>
  );
}

/** Cancel a payment entered by mistake, with a reason. */
export function CancelPaymentButton({ action }: { action: Action }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  if (state.success) return <span className="text-xs text-slate-500">{state.success}</span>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Cancel a payment entered by mistake. Not possible once it is part of an agent remittance."
        className="text-xs font-medium text-red-700 hover:underline"
      >
        Cancel
      </button>
    );
  }
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input
        name="reason"
        required
        placeholder="Why?"
        aria-label="Reason for cancelling"
        className="rounded-xl border border-slate-200 bg-white shadow-soft px-2 py-1 text-xs"
      />
      <SubmitButton variant="danger" pendingText="…">
        Confirm cancel
      </SubmitButton>
      {state.error || state.fieldErrors?.reason ? (
        <span className="text-xs text-red-700">{state.error ?? state.fieldErrors?.reason}</span>
      ) : null}
    </form>
  );
}
