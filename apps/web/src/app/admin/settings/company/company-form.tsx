'use client';

import {
  type CompanyProfileDto,
  financialYear,
  formatBiltyNumber,
  numberTemplateProblems,
  paiseToRupeesInput,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveCompanyAction } from '../actions';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-5 border-t border-slate-100 pt-6 first:border-0 first:pt-0">
      <legend className="text-sm font-semibold text-slate-900">{title}</legend>
      {children}
    </fieldset>
  );
}

export function CompanyForm({
  profile,
  sampleBranch,
  canEdit,
}: {
  profile: CompanyProfileDto;
  sampleBranch: string;
  canEdit: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveCompanyAction, {});
  const [template, setTemplate] = useState(profile.numberTemplate);
  const [tenantCode, setTenantCode] = useState(profile.tenantCode);
  const [padding, setPadding] = useState(String(profile.sequencePadding));

  const problems = numberTemplateProblems(template);
  const preview = formatBiltyNumber(template, {
    tenant: tenantCode.toUpperCase() || '?',
    branch: sampleBranch,
    mode: 'RAIL',
    fy: financialYear(new Date()),
    seq: 1,
    padding: Number(padding) || 1,
  });

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-8">
        <FormAlert state={state} />
        <fieldset disabled={!canEdit} className="space-y-8 disabled:opacity-90">
          <Section title="Company">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Legal name"
                name="legalName"
                state={state}
                defaultValue={profile.legalName}
                required
              />
              <TextField
                label="Brand name"
                name="brandName"
                state={state}
                defaultValue={profile.brandName}
                hint="Shown to customers, e.g. Railivo"
              />
              <TextField
                label="Tagline"
                name="tagline"
                state={state}
                defaultValue={profile.tagline}
                className="sm:col-span-2"
              />
              <TextField label="PAN" name="pan" state={state} defaultValue={profile.pan} />
              <TextField
                label="Phone"
                name="phone"
                type="tel"
                state={state}
                defaultValue={profile.phone}
              />
              <TextField
                label="Email"
                name="email"
                type="email"
                state={state}
                defaultValue={profile.email}
              />
              <TextField
                label="Website"
                name="website"
                state={state}
                defaultValue={profile.website}
              />
            </div>
          </Section>

          <Section title="Bank and payment (printed on bilties)">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Bank name"
                name="bankName"
                state={state}
                defaultValue={profile.bankName}
              />
              <TextField
                label="Account number"
                name="bankAccountNumber"
                inputMode="numeric"
                state={state}
                defaultValue={profile.bankAccountNumber}
              />
              <TextField
                label="IFSC"
                name="bankIfsc"
                state={state}
                defaultValue={profile.bankIfsc}
              />
              <TextField
                label="UPI ID"
                name="upiId"
                state={state}
                defaultValue={profile.upiId}
                placeholder="e.g. naadlogistics@sbi"
                hint="A payment QR for the balance due is printed on each bilty."
              />
            </div>
          </Section>

          <Section title="Bilty numbering">
            <div className="grid gap-5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="numberTemplate"
                  className="block text-sm font-medium text-slate-700"
                >
                  Number format
                </label>
                <input
                  id="numberTemplate"
                  name="numberTemplate"
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 font-mono text-sm"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Placeholders: {'{TENANT}'} {'{BRANCH}'} {'{MODE}'} {'{FY}'} {'{SEQ}'}
                </p>
                {state.fieldErrors?.numberTemplate ? (
                  <p className="mt-1 text-sm text-red-600">{state.fieldErrors.numberTemplate}</p>
                ) : null}
              </div>
              <div>
                <label htmlFor="tenantCode" className="block text-sm font-medium text-slate-700">
                  Company code
                </label>
                <input
                  id="tenantCode"
                  name="tenantCode"
                  value={tenantCode}
                  onChange={(e) => setTenantCode(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 font-mono text-sm uppercase"
                />
                {state.fieldErrors?.tenantCode ? (
                  <p className="mt-1 text-sm text-red-600">{state.fieldErrors.tenantCode}</p>
                ) : null}
              </div>
              <div>
                <label
                  htmlFor="sequencePadding"
                  className="block text-sm font-medium text-slate-700"
                >
                  Digits in running number
                </label>
                <input
                  id="sequencePadding"
                  name="sequencePadding"
                  inputMode="numeric"
                  value={padding}
                  onChange={(e) => setPadding(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 rounded-lg bg-slate-50 p-4">
                <p className="text-xs text-slate-500">First rail bilty this year will be</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900">{preview}</p>
                {[...problems.errors, ...problems.warnings].map((p) => (
                  <p
                    key={p}
                    className={`mt-1 text-xs ${problems.errors.includes(p) ? 'text-red-600' : 'text-amber-700'}`}
                  >
                    {p}
                  </p>
                ))}
                <p className="mt-2 text-xs text-slate-500">
                  Each branch and mode has its own series, restarting at 1 every 1 April. Changes
                  apply to new bilties only.
                </p>
              </div>
            </div>
          </Section>

          <Section title="Printing">
            <TextField
              label="Copies, in print order"
              name="printCopies"
              state={state}
              defaultValue={profile.printCopies.join(', ')}
              hint="Separate with commas, e.g. Shipper, Consignor, Consignee, Accounts"
            />
            <fieldset>
              <legend className="block text-sm font-medium text-slate-700">
                Copies printed without amounts
              </legend>
              <p className="text-xs text-slate-500">
                Ticked copies show “As agreed” instead of freight, charges and totals, e.g. the copy
                that travels with the goods. A single bilty can also hide amounts on every copy.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                {profile.printCopies.map((copy) => (
                  <label key={copy} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      name="hideAmountsOnCopies"
                      value={copy}
                      defaultChecked={profile.hideAmountsOnCopies.includes(copy)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    {copy}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="roundOffTotals"
                defaultChecked={profile.roundOffTotals}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                Round bilty totals to the nearest rupee
                <span className="block text-xs text-slate-500">
                  The difference (up to 50 paise) prints as a “Round off” line. Applies to bilties
                  created or edited from now on; issued bilties keep their numbers.
                </span>
              </span>
            </label>
            <TextField
              label="Floor: a fixed rail freight more than this % below the rate master needs a manager’s approval"
              name="floorDiscountPercent"
              inputMode="numeric"
              placeholder="e.g. 10 (empty: off)"
              state={state}
              defaultValue={profile.floorDiscountPercent}
              hint="Such a bilty is booked but held, so it can’t be loaded, until someone with full access to bilties approves it. Agreed quotation rates don’t need approval."
            />
            <TextField
              label="Loading charge types"
              name="loadingChargeTypes"
              state={state}
              defaultValue={profile.loadingChargeTypes.join(', ')}
              hint="What loading agents at hubs can charge for, separated by commas, e.g. Local cartage, Labour / hamali, Railway freight, Lease charge, Other"
            />
            <TextAreaField
              label="Terms and conditions"
              name="terms"
              rows={8}
              state={state}
              defaultValue={profile.terms}
              placeholder="One condition per line. They're printed as a numbered list."
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Jurisdiction city"
                name="jurisdictionCity"
                state={state}
                defaultValue={profile.jurisdictionCity}
                hint='Printed as "Subject to … jurisdiction only".'
              />
              <TextField
                label="E-way bill reminder from (₹)"
                name="ewayBillThreshold"
                errorKey="ewayBillThresholdPaise"
                inputMode="decimal"
                state={state}
                defaultValue={paiseToRupeesInput(profile.ewayBillThresholdPaise)}
                hint="Bilties at or above this declared value without an e-way bill show a warning. 0 turns it off."
              />
            </div>
          </Section>
        </fieldset>
        {canEdit ? (
          <SubmitButton>Save settings</SubmitButton>
        ) : (
          <p className="text-sm text-slate-500">Only admins can change company settings.</p>
        )}
      </form>
    </Card>
  );
}
