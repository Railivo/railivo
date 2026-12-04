'use client';

import { formatInr, PLAN_FEATURE_LABELS, type PublicPlanDto } from '@railivo/shared';
import { useActionState, useState } from 'react';
import { SubmitButton, TextAreaField, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import { type SignupState, signupAction } from './actions';

/** Choose a plan and tell us about the company (decision 0074). */
export function SignupForm({ plans }: { plans: PublicPlanDto[] }) {
  const [state, action] = useActionState<SignupState, FormData>(signupAction, {});
  const [plan, setPlan] = useState(
    state.values?.planCode ?? plans[1]?.code ?? plans[0]?.code ?? '',
  );
  const fe = { fieldErrors: state.fieldErrors };

  if (state.done) {
    return (
      <Card className="p-6">
        <div role="status">
          <h2 className="text-xl font-semibold text-ink">Thank you</h2>
          <p className="mt-2 text-slate-600">
            We have your request. We will call you, and once it is approved you will get your
            sign-in details by email. Your free trial starts then.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <form action={action} className="space-y-6">
      <fieldset className="grid gap-3 md:grid-cols-3">
        <legend className="mb-2 text-sm font-medium text-slate-700">Choose a plan</legend>
        {plans.map((p) => (
          <label
            key={p.code}
            className={`cursor-pointer rounded-3xl border bg-white p-5 shadow-soft transition ${
              plan === p.code ? 'border-brand-600 ring-2 ring-brand-100' : 'border-white/80'
            }`}
          >
            <input
              type="radio"
              name="planCode"
              value={p.code}
              checked={plan === p.code}
              onChange={() => setPlan(p.code)}
              className="sr-only"
            />
            <span className="block text-lg font-semibold text-ink">{p.name}</span>
            <span className="mt-1 block text-2xl font-bold text-ink">
              {formatInr(p.monthlyFeePaise)}
              <span className="text-sm font-normal text-slate-500"> a month + 18% GST</span>
            </span>
            {p.description ? (
              <span className="mt-2 block text-sm text-slate-600">{p.description}</span>
            ) : null}
            <ul className="mt-3 space-y-1 text-sm text-slate-700">
              <li>
                {p.includedBilties.toLocaleString('en-IN')} bilties a month, then{' '}
                {formatInr(p.extraBiltyPaise)} each
              </li>
              <li>
                {p.maxBranches
                  ? `${p.maxBranches} branch${p.maxBranches === 1 ? '' : 'es'}`
                  : 'Any number of branches'}
              </li>
              <li>{p.maxUsers ? `${p.maxUsers} logins` : 'Any number of logins'}</li>
              {p.features.map((f) => (
                <li key={f}>✓ {PLAN_FEATURE_LABELS[f]}</li>
              ))}
            </ul>
          </label>
        ))}
      </fieldset>

      <Card className="space-y-4 p-6">
        {state.error ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {state.error}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Company name"
            name="companyName"
            required
            state={fe}
            defaultValue={state.values?.companyName}
          />
          <TextField
            label="Company code"
            name="companyCode"
            required
            state={fe}
            defaultValue={state.values?.companyCode}
            placeholder="e.g. shah-cargo"
            hint="Short, in small letters. Your staff type it when they sign in."
          />
          <TextField
            label="Your name"
            name="contactName"
            required
            state={fe}
            defaultValue={state.values?.contactName}
          />
          <TextField
            label="Email"
            name="email"
            type="email"
            required
            state={fe}
            defaultValue={state.values?.email}
            hint="Your sign-in details are sent here."
          />
          <TextField
            label="Mobile"
            name="mobile"
            type="tel"
            inputMode="tel"
            required
            state={fe}
            defaultValue={state.values?.mobile}
          />
          <TextField label="City" name="city" state={fe} defaultValue={state.values?.city} />
        </div>
        <TextAreaField
          label="Anything we should know? (optional)"
          name="message"
          rows={3}
          state={fe}
          defaultValue={state.values?.message}
          placeholder="e.g. We book about 40 parcels a day from Surat and Ahmedabad."
        />
        <SubmitButton
          pendingText="Sending…"
          hint="Sends your request to Railivo. Nothing is charged: you start with a free 14-day trial once it is approved."
        >
          Ask to join
        </SubmitButton>
      </Card>
    </form>
  );
}
