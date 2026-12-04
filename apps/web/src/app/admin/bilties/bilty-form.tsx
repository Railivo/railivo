'use client';

import {
  applyChargeRules,
  BILTY_FORM_FIELDS,
  type BiltyDto,
  type BiltyFormField,
  type BiltyFormLayout,
  type BiltyFormSection,
  type BranchDto,
  belowFloor,
  billedPartyRole,
  type ChargeTypeDto,
  type CustomFieldDto,
  calculateBiltyTotals,
  calculateFreight,
  DELIVERY_TYPE_LABELS,
  DELIVERY_TYPES,
  formatGstRate,
  formatInr,
  type ModeSettingDto,
  PAYMENT_TYPE_LABELS,
  PAYMENT_TYPES,
  type PartyDto,
  type PartyRole,
  type PaymentType,
  paiseToRupeesInput,
  type RateBasis,
  type RequirementDto,
  type RiskType,
  resolveBiltyFormLayout,
  type StationRef,
  stateByCode,
  TRANSPORT_MODE_LABELS,
  type TransportMode,
} from '@railivo/shared';
import Link from 'next/link';
import {
  cloneElement,
  Fragment,
  useActionState,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { CustomFieldsInput } from '@/components/custom-fields-input';
import { FormAlert, SubmitButton } from '@/components/form';
import { Hint } from '@/components/hint';
import { type NewStation, StationCombobox } from '@/components/station-combobox';
import { buttonClass, Card } from '@/components/ui';
import { gramsToKgInput, readKg, readRupees } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import {
  agreedRateAction,
  quickAddStationAction,
  railRateAction,
  saveBiltyAction,
} from './actions';
import { DemurrageCalculator, GoodsLines, type GoodsRow, goodsPayload } from './bilty-form-extras';

/* ---------- small building blocks ---------- */

const inputClass =
  'mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm text-ink shadow-soft focus:outline-none focus:ring-2';
function cls(error?: string) {
  return `${inputClass} ${error ? 'border-red-400 focus:ring-red-100' : 'border-slate-300 focus:border-brand-600 focus:ring-brand-100'}`;
}

function Field({
  label,
  error,
  hint,
  children,
  className = '',
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactElement<{
    id?: string;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
  }>;
  className?: string;
}) {
  // Link the label and message to the control explicitly, so screen readers announce them.
  const id = useId();
  const messageId = `${id}-message`;
  const control = cloneElement(children, {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hint ? messageId : undefined,
  });
  return (
    <div className={`block ${className}`}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {control}
      {error ? (
        <span id={messageId} className="mt-1 block text-sm text-red-600">
          {error}
        </span>
      ) : hint ? (
        <span id={messageId} className="mt-1 block text-xs text-slate-500">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  /** What this part of the bilty is for, behind a ⓘ. */
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-1 text-sm font-semibold uppercase tracking-wide text-slate-500">
        {title}
        {hint ? <Hint>{hint}</Hint> : null}
      </h2>
      {children}
    </Card>
  );
}

function Choice<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  /** A hint per option explains the chosen one underneath. */
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
}) {
  const chosen = options.find((o) => o.value === value)?.hint;
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={name}>
        {options.map((o) => (
          <label
            key={o.value}
            className={`cursor-pointer rounded-xl border px-3 py-1.5 text-sm font-medium ${
              value === o.value
                ? 'border-brand-600 bg-brand-50 text-brand-700'
                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
      {chosen ? <p className="mt-1.5 text-xs text-slate-500">{chosen}</p> : null}
    </div>
  );
}

const PAYMENT_HINTS: Record<PaymentType, string> = {
  TO_PAY: 'The consignee pays at delivery. GST is billed to the consignee.',
  PAID: 'The consignor pays now, at booking. GST is billed to the consignor.',
  TBB: 'To be billed: a credit customer pays later on their billing cycle (weekly, monthly…).',
};

/* ---------- parties ---------- */

export interface PartyState {
  partyId: string | null;
  name: string;
  address: string;
  gstin: string;
  mobile: string;
}

function partyLabel(p: PartyDto) {
  return [p.name, p.mobile, p.gstin ?? p.city].filter(Boolean).join(' · ');
}

function PartyFields({
  title,
  prefix,
  party,
  onChange,
  parties,
  errors,
  fields,
}: {
  title: string;
  prefix: 'consignor' | 'consignee';
  party: PartyState;
  onChange: (party: PartyState) => void;
  parties: PartyDto[];
  errors: Record<string, string>;
  /** Names and visibility from the company's form layout. */
  fields: Record<'gstin' | 'mobile' | 'address', { label: string; shown: boolean }>;
}) {
  const listId = `${prefix}-parties`;
  const picked = party.partyId ? parties.find((p) => p.id === party.partyId) : undefined;

  function onName(value: string) {
    const match = parties.find((p) => partyLabel(p) === value);
    if (match) {
      onChange({
        partyId: match.id,
        name: match.name,
        address: match.address ?? '',
        gstin: match.gstin ?? '',
        mobile: match.mobile ?? '',
      });
    } else {
      onChange({ ...party, name: value, partyId: null });
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-slate-900">{title}</h3>
        {picked ? (
          <span className="text-xs text-slate-500">
            From address book
            {picked.isCreditCustomer ? ' · credit customer' : ''} ·{' '}
            <button
              type="button"
              className="text-brand-700 underline"
              onClick={() => onChange({ ...party, partyId: null })}
            >
              unlink
            </button>
          </span>
        ) : null}
      </div>
      <datalist id={listId}>
        {parties.map((p) => (
          <option key={p.id} value={partyLabel(p)} />
        ))}
      </datalist>
      <Field label="Name" error={errors[`${prefix}.name`]}>
        <input
          list={listId}
          value={party.name}
          onChange={(e) => onName(e.target.value)}
          placeholder="Type to search saved parties"
          autoComplete="off"
          required
          className={cls(errors[`${prefix}.name`])}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.gstin.shown ? (
          <Field label={fields.gstin.label} error={errors[`${prefix}.gstin`]}>
            <input
              value={party.gstin}
              onChange={(e) => onChange({ ...party, gstin: e.target.value.toUpperCase() })}
              className={`${cls(errors[`${prefix}.gstin`])} font-mono uppercase`}
            />
          </Field>
        ) : null}
        {fields.mobile.shown ? (
          <Field label={fields.mobile.label} error={errors[`${prefix}.mobile`]}>
            <input
              type="tel"
              value={party.mobile}
              onChange={(e) => onChange({ ...party, mobile: e.target.value })}
              className={cls(errors[`${prefix}.mobile`])}
            />
          </Field>
        ) : null}
      </div>
      {fields.address.shown ? (
        <Field label={fields.address.label} error={errors[`${prefix}.address`]}>
          <textarea
            rows={2}
            value={party.address}
            onChange={(e) => onChange({ ...party, address: e.target.value })}
            className={cls(errors[`${prefix}.address`])}
          />
        </Field>
      ) : null}
    </div>
  );
}

/* ---------- the form ---------- */

interface ChargeRow {
  key: string;
  chargeTypeId: string | null;
  name: string;
  amount: string;
  note: string;
  /** A worked-out amount changed by hand. */
  overridden: boolean;
  /** Worked out by its charge type's formula or added by itself (docs/PLAN.md 9d). */
  calculated: boolean;
}

function toPartyState(p?: BiltyDto['consignor']): PartyState {
  return {
    partyId: p?.partyId ?? null,
    name: p?.name ?? '',
    address: p?.address ?? '',
    gstin: p?.gstin ?? '',
    mobile: p?.mobile ?? '',
  };
}
function rupeesInput(paise: number | null | undefined) {
  return paise == null ? '' : paiseToRupeesInput(paise);
}

export interface BiltyFormProps {
  bilty?: BiltyDto;
  branches: BranchDto[];
  modes: ModeSettingDto[];
  stations: StationRef[];
  chargeTypes: ChargeTypeDto[];
  parties: PartyDto[];
  ewayThresholdPaise: number;
  /** Can add a missing station to the master from the form (masters:EDIT). */
  canAddStations: boolean;
  /** The company's custom fields for bilties (Settings → Custom fields). */
  customFieldDefs?: CustomFieldDto[];
  /** Round grand totals to the rupee (Settings → Company). */
  roundOff?: boolean;
  /** A fixed rail freight this % below the rate master waits for approval (decision 0031). */
  floorDiscountPercent?: number | null;
  /** A new bilty starts as a copy of this one ("New bilty like this"). */
  template?: BiltyDto;
  /** A new bilty made from an accepted quotation route, at its agreed rate. */
  quoted?: QuotedRate;
  /** The company's form layout (Settings → Form layout). */
  layout?: BiltyFormLayout;
  /** Quick bilty (decision 0033): the cursor starts on packages, and saving opens the print. */
  quick?: boolean;
  /** Booked from this requirement (decision 0036): it fills the route, customer and goods. */
  requirement?: RequirementDto;
}

/** The agreed rate of one quotation route (docs/PLAN.md 5.11). */
export interface QuotedRate {
  lineId: string;
  number: string;
  branchId: string;
  mode: TransportMode;
  rateBasis: RateBasis;
  originStationId: string | null;
  destinationStationId: string | null;
  originCity: string;
  destinationCity: string;
  ratePerKgPaise: number | null;
  minChargePaise: number | null;
  fixedAmountPaise: number | null;
  /** The customer, who becomes the consignor. */
  customer?: PartyState;
}

/** On an edit, the bilty's own numbers are the agreed rate it was booked at. */
function quotedFromBilty(b: BiltyDto): QuotedRate | undefined {
  if (!b.quotation?.lineId) return undefined;
  return {
    lineId: b.quotation.lineId,
    number: b.quotation.number,
    branchId: b.branch.id,
    mode: b.mode,
    rateBasis: b.rateBasis,
    originStationId: b.originStation?.id ?? null,
    destinationStationId: b.destinationStation?.id ?? null,
    originCity: b.originCity,
    destinationCity: b.destinationCity,
    ratePerKgPaise: b.ratePerKgPaise,
    minChargePaise: b.minChargePaise,
    fixedAmountPaise: b.fixedAmountPaise,
  };
}

const sameCity = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const NO_FIELDS: CustomFieldDto[] = [];

const STANDARD_LAYOUT = resolveBiltyFormLayout();

export function BiltyForm({
  bilty,
  branches,
  modes,
  stations,
  chargeTypes,
  parties,
  ewayThresholdPaise,
  canAddStations,
  customFieldDefs = NO_FIELDS,
  roundOff = false,
  floorDiscountPercent = null,
  template,
  quoted,
  layout,
  quick = false,
  requirement,
}: BiltyFormProps) {
  const packagesInput = useRef<HTMLInputElement>(null);
  // Quick bilty: what usually changes is the count and weight, so start there.
  useEffect(() => {
    if (!quick) return;
    packagesInput.current?.focus();
    packagesInput.current?.select();
  }, [quick]);
  const fl = layout ?? STANDARD_LAYOUT;
  const shown = (key: BiltyFormField) => !fl.fields[key].hidden;
  /** The company's name for a field, or `fallback`; "(required)" when it must be filled in. */
  const fieldLabel = (key: BiltyFormField, fallback?: string) => {
    const f = fl.fields[key];
    const standard = BILTY_FORM_FIELDS.find((d) => d.key === key)?.label;
    const name = f.label !== standard ? f.label : (fallback ?? f.label);
    return f.required ? `${name} (required)` : name;
  };
  const sectionLabel = Object.fromEntries(fl.sections.map((s) => [s.key, s.label])) as Record<
    BiltyFormSection,
    string
  >;
  // A new bilty starts with the company's defaults; edits and copies keep their own values.
  const start = bilty || template ? {} : fl.defaults;
  // Editing uses the bilty; a copy starts from the template, but never its number, dates or money.
  const src = bilty ?? template;
  // A customer's agreed rate found by itself while booking (decision 0030); a quotation the
  // bilty was opened from, or one an edited bilty already uses, comes first.
  const [agreed, setAgreed] = useState<QuotedRate>();
  const quote = bilty ? quotedFromBilty(bilty) : (quoted ?? agreed);
  // A new bilty from a quotation starts on its route; an edit keeps what was saved.
  const q = src ? undefined : quoted;
  // A new bilty from a requirement starts with what the customer asked for.
  const rq = src || q ? undefined : requirement;
  // Stations added from this form join the list straight away.
  const [stationList, setStationList] = useState(stations);
  const editing = Boolean(bilty);
  const enabledModes = modes.filter((m) => m.enabled || m.mode === bilty?.mode);
  const [state, action] = useActionState<FormState, FormData>(
    saveBiltyAction.bind(null, bilty?.id ?? null),
    {},
  );
  const errors = state.fieldErrors ?? {};

  const [branchId, setBranchId] = useState(
    src?.branch.id ?? q?.branchId ?? rq?.branch?.id ?? branches[0]?.id ?? '',
  );
  const [mode, setMode] = useState<TransportMode>(
    src?.mode ??
      q?.mode ??
      enabledModes.find((m) => m.mode === rq?.mode)?.mode ??
      enabledModes.find((m) => m.mode === start.mode)?.mode ??
      enabledModes[0]?.mode ??
      'RAIL',
  );
  const [biltyDate, setBiltyDate] = useState(
    bilty?.biltyDate ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  );
  const [originStationId, setOriginStationId] = useState(
    src?.originStation?.id ?? q?.originStationId ?? rq?.originStation?.id ?? '',
  );
  const [destinationStationId, setDestinationStationId] = useState(
    src?.destinationStation?.id ?? q?.destinationStationId ?? rq?.destinationStation?.id ?? '',
  );
  const [originCity, setOriginCity] = useState(
    src
      ? src.mode !== 'RAIL'
        ? src.originCity
        : ''
      : q
        ? q.mode !== 'RAIL'
          ? q.originCity
          : ''
        : rq && rq.mode !== 'RAIL'
          ? (rq.originCity ?? '')
          : '',
  );
  const [destinationCity, setDestinationCity] = useState(
    src
      ? src.mode !== 'RAIL'
        ? src.destinationCity
        : ''
      : q
        ? q.mode !== 'RAIL'
          ? q.destinationCity
          : ''
        : rq && rq.mode !== 'RAIL'
          ? (rq.destinationCity ?? '')
          : '',
  );
  const [vehicleNumber, setVehicleNumber] = useState(src?.vehicleNumber ?? '');

  const [consignor, setConsignor] = useState(
    q?.customer ??
      (rq
        ? {
            // A portal request names its customer record, so the bilty shows in their portal.
            partyId: rq.partyId,
            name: rq.customerName,
            address: rq.pickupAddress ?? '',
            gstin: '',
            mobile: rq.customerMobile ?? '',
          }
        : toPartyState(src?.consignor)),
  );
  const [consignee, setConsignee] = useState(
    rq?.receiverName
      ? {
          partyId: null,
          name: rq.receiverName,
          address: '',
          gstin: '',
          mobile: rq.receiverMobile ?? '',
        }
      : toPartyState(src?.consignee),
  );
  const [deliveryAddress, setDeliveryAddress] = useState(src?.deliveryAddress ?? '');

  const [invoiceNumber, setInvoiceNumber] = useState(bilty?.invoiceNumber ?? '');
  const [invoiceDate, setInvoiceDate] = useState(bilty?.invoiceDate ?? '');
  const [declaredValue, setDeclaredValue] = useState(
    rupeesInput(bilty?.declaredValuePaise ?? rq?.declaredValuePaise),
  );
  const [ewayBillNumber, setEwayBillNumber] = useState(bilty?.ewayBillNumber ?? '');

  const [packages, setPackages] = useState(String(src?.packages ?? rq?.packages ?? '1'));
  const [packing, setPacking] = useState(src?.packing ?? '');
  const [contents, setContents] = useState(src?.contents ?? rq?.goods ?? '');
  const rqKg = rq?.weightGrams ? gramsToKgInput(rq.weightGrams) : '';
  const [actualKg, setActualKg] = useState(src ? gramsToKgInput(src.actualWeightGrams) : rqKg);
  const [chargeableKg, setChargeableKg] = useState(
    src ? gramsToKgInput(src.chargeableWeightGrams) : rqKg,
  );
  const [chargeableTouched, setChargeableTouched] = useState(
    src ? src.chargeableWeightGrams !== Math.ceil(src.actualWeightGrams / 1000) * 1000 : false,
  );

  const [rateBasis, setRateBasis] = useState<RateBasis>(src?.rateBasis ?? q?.rateBasis ?? 'PER_KG');
  const [manualRate, setManualRate] = useState(
    src
      ? src.mode !== 'RAIL'
        ? rupeesInput(src.ratePerKgPaise)
        : ''
      : q?.mode !== 'RAIL'
        ? rupeesInput(q?.ratePerKgPaise)
        : '',
  );
  const [fixedAmount, setFixedAmount] = useState(
    rupeesInput(src?.fixedAmountPaise ?? q?.fixedAmountPaise),
  );
  const [charges, setCharges] = useState<ChargeRow[]>(
    src?.charges.map((c) => ({
      key: c.id,
      chargeTypeId: c.chargeTypeId,
      name: c.name,
      amount: paiseToRupeesInput(c.amountPaise),
      note: c.note ?? '',
      overridden: c.overridden ?? false,
      calculated: false,
    })) ?? [],
  );

  const [paymentType, setPaymentType] = useState<PaymentType>(
    src?.paymentType ?? start.paymentType ?? 'TO_PAY',
  );
  const [billTo, setBillTo] = useState<PartyRole>(src?.billTo ?? 'CONSIGNOR');
  const [advance, setAdvance] = useState(
    bilty && bilty.totals.advancePaise > 0 ? paiseToRupeesInput(bilty.totals.advancePaise) : '',
  );
  const [deliveryType, setDeliveryType] = useState(
    src?.deliveryType ?? start.deliveryType ?? 'STATION',
  );
  const [riskType, setRiskType] = useState<RiskType>(src?.riskType ?? start.riskType ?? 'OWNER');
  const [insuranceCompany, setInsuranceCompany] = useState(src?.insuranceCompany ?? '');
  const [insurancePolicyNumber, setInsurancePolicyNumber] = useState(
    bilty?.insurancePolicyNumber ?? '',
  );
  const [insurancePolicyDate, setInsurancePolicyDate] = useState(bilty?.insurancePolicyDate ?? '');
  const [insuredAmount, setInsuredAmount] = useState(rupeesInput(bilty?.insuredAmountPaise));
  const [remarks, setRemarks] = useState(src?.remarks ?? '');
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});
  const [goods, setGoods] = useState<GoodsRow[]>(
    src?.goods.map((g, i) => ({
      key: `g-${i}`,
      description: g.description,
      packing: g.packing ?? '',
      packages: g.packages == null ? '' : String(g.packages),
      weightKg: g.weightGrams == null ? '' : gramsToKgInput(g.weightGrams),
      hsnCode: g.hsnCode ?? '',
    })) ?? [],
  );
  const [hideAmounts, setHideAmounts] = useState(bilty?.hideAmounts ?? false);

  /* ----- rail rate from the master ----- */
  const [masterRate, setMasterRate] = useState<
    { ratePerKgPaise: number; minChargePaise: number | null } | null | undefined
  >(undefined);
  const [loadingRate, startRate] = useTransition();
  useEffect(() => {
    if (mode !== 'RAIL' || !originStationId || !destinationStationId) {
      setMasterRate(undefined);
      return;
    }
    let current = true;
    startRate(async () => {
      const rate = await railRateAction(originStationId, destinationStationId);
      if (current) setMasterRate(rate);
    });
    return () => {
      current = false;
    };
  }, [mode, originStationId, destinationStationId]);

  /* ----- the billed customer's agreed rate, for new bilties ----- */
  const billedPartyId = (
    billedPartyRole(paymentType, billTo) === 'CONSIGNOR' ? consignor : consignee
  ).partyId;
  useEffect(() => {
    if (bilty || quoted) return;
    if (!billedPartyId) {
      setAgreed(undefined);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      agreedRateAction({
        partyId: billedPartyId,
        mode,
        date: biltyDate,
        originStationId,
        destinationStationId,
        originCity,
        destinationCity,
      }).then((found) => {
        if (!current) return;
        setAgreed(found ?? undefined);
        // The quote's basis comes with it, so its rate applies at once.
        if (found) setRateBasis(found.rateBasis);
      });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [
    bilty,
    quoted,
    billedPartyId,
    mode,
    biltyDate,
    originStationId,
    destinationStationId,
    originCity,
    destinationCity,
  ]);

  /* ----- the quoted rate, while the bilty stays on the quoted route and basis ----- */
  const [useQuote, setUseQuote] = useState(true);
  const quoteApplies = Boolean(
    quote &&
      useQuote &&
      mode === quote.mode &&
      rateBasis === quote.rateBasis &&
      (mode === 'RAIL'
        ? originStationId === quote.originStationId &&
          destinationStationId === quote.destinationStationId
        : sameCity(originCity, quote.originCity) &&
          sameCity(destinationCity, quote.destinationCity)),
  );

  /* ----- derived values ----- */
  const branch = branches.find((b) => b.id === branchId);
  const modeSetting = modes.find((m) => m.mode === mode);
  const gstRateBps = editing && bilty ? bilty.gstRateBps : (modeSetting?.gstRateBps ?? 0);
  const actual = readKg(actualKg);
  const chargeable = readKg(chargeableKg);
  const effectiveChargeableGrams =
    chargeable.grams ?? (actual.grams ? Math.ceil(actual.grams / 1000) * 1000 : null);

  function onActualKg(value: string) {
    setActualKg(value);
    if (!chargeableTouched) {
      const grams = readKg(value).grams;
      setChargeableKg(grams ? String(Math.ceil(grams / 1000)) : '');
    }
  }

  const calc = useMemo(() => {
    const problems: Record<string, string> = {};
    const money = (value: string, key: string) => {
      const r = readRupees(value);
      if (r.error) problems[key] = r.error;
      return r.paise;
    };
    const declaredValuePaise = money(declaredValue, 'declaredValuePaise');
    const advancePaise = money(advance, 'advancePaise') ?? 0;
    const insuredAmountPaise = money(insuredAmount, 'insuredAmountPaise');
    const chargesPaise = charges.map((c, i) => {
      const paise = money(c.amount, `charges.${i}.amountPaise`);
      return paise ?? 0;
    });
    if (actual.error) problems.actualWeightGrams = actual.error;
    if (chargeable.error) problems.chargeableWeightGrams = chargeable.error;

    let ratePerKgPaise: number | null = null;
    let minChargePaise: number | null = null;
    let freightPaise: number | null = null;
    let freightNote = '';
    if (quoteApplies && quote) {
      if (rateBasis === 'FIXED') {
        freightPaise = quote.fixedAmountPaise;
        freightNote = `Fixed amount (${quote.number})`;
      } else {
        ratePerKgPaise = quote.ratePerKgPaise;
        minChargePaise = quote.minChargePaise;
      }
    } else if (rateBasis === 'FIXED') {
      freightPaise = money(fixedAmount, 'fixedAmountPaise');
      freightNote = 'Fixed amount';
    } else if (mode === 'RAIL') {
      if (masterRate) {
        ratePerKgPaise = masterRate.ratePerKgPaise;
        minChargePaise = masterRate.minChargePaise;
      }
    } else {
      ratePerKgPaise = money(manualRate, 'ratePerKgPaise');
    }
    if (rateBasis === 'PER_KG' && ratePerKgPaise != null && effectiveChargeableGrams) {
      const f = calculateFreight({
        weightGrams: effectiveChargeableGrams,
        ratePerKgPaise,
        minChargePaise,
      });
      freightPaise = f.freightPaise;
      freightNote = f.minChargeApplied
        ? `Minimum charge (weight charge ${formatInr(f.weightChargePaise)})`
        : `${f.chargeableKg} kg × ${formatInr(ratePerKgPaise)}`;
    }

    const billedRole = billedPartyRole(paymentType, billTo);
    const billed = billedRole === 'CONSIGNOR' ? consignor : consignee;
    let totals: ReturnType<typeof calculateBiltyTotals> | null = null;
    let totalsError: string | null = null;
    if (freightPaise != null && branch) {
      try {
        totals = calculateBiltyTotals({
          freightPaise,
          chargesPaise,
          advancePaise,
          gstRateBps,
          supplierStateCode: bilty?.branch.stateCode ?? branch.stateCode,
          originStateCode: bilty?.branch.stateCode ?? branch.stateCode,
          billedPartyGstin:
            /^\d{2}/.test(billed.gstin) && billed.gstin.length === 15 ? billed.gstin : null,
          roundOff,
        });
      } catch (e) {
        totalsError = (e as Error).message;
      }
    }

    return {
      problems,
      declaredValuePaise,
      advancePaise,
      insuredAmountPaise,
      chargesPaise,
      ratePerKgPaise,
      minChargePaise,
      freightPaise,
      freightNote,
      billedRole,
      billed,
      totals,
      totalsError,
    };
  }, [
    declaredValue,
    advance,
    insuredAmount,
    charges,
    actual,
    chargeable,
    rateBasis,
    fixedAmount,
    mode,
    quoteApplies,
    quote,
    masterRate,
    manualRate,
    effectiveChargeableGrams,
    paymentType,
    billTo,
    consignor,
    consignee,
    branch,
    gstRateBps,
    bilty,
    roundOff,
  ]);

  const allErrors = { ...calc.problems, ...errors };

  // What custom field conditions and formulas see: rupees and kg, like the API.
  const originCode = stationList.find((x) => x.id === originStationId)?.code ?? null;
  const destinationCode = stationList.find((x) => x.id === destinationStationId)?.code ?? null;
  const customScope = useMemo(
    () => ({
      mode,
      payment_type: paymentType,
      delivery_type: deliveryType,
      risk_type: riskType,
      packages: Number(packages) || 0,
      actual_weight: (actual.grams ?? 0) / 1000,
      chargeable_weight: (effectiveChargeableGrams ?? 0) / 1000,
      declared_value: calc.declaredValuePaise == null ? null : calc.declaredValuePaise / 100,
      freight: (calc.freightPaise ?? 0) / 100,
      origin: mode === 'RAIL' ? originCode : null,
      destination: mode === 'RAIL' ? destinationCode : null,
      branch: branch?.code ?? null,
    }),
    [
      mode,
      paymentType,
      deliveryType,
      riskType,
      packages,
      actual.grams,
      effectiveChargeableGrams,
      calc.declaredValuePaise,
      calc.freightPaise,
      originCode,
      destinationCode,
      branch?.code,
    ],
  );

  /* ----- formula charges: worked out, added and dropped as the API will ----- */
  const [chargeProblem, setChargeProblem] = useState<string | null>(null);
  useEffect(() => {
    let applied: ReturnType<typeof applyChargeRules>;
    try {
      applied = applyChargeRules(
        charges.map((r) => ({
          key: r.key,
          chargeTypeId: r.chargeTypeId,
          name: r.name,
          amountPaise: readRupees(r.amount).paise ?? 0,
          note: r.note,
          overridden: r.overridden,
        })),
        chargeTypes,
        customScope,
      );
      setChargeProblem(null);
    } catch (error) {
      setChargeProblem((error as Error).message);
      return;
    }
    const next: ChargeRow[] = applied.map((l) => {
      const old = charges.find((r) => r.key === (l as { key?: string }).key);
      return {
        key: old?.key ?? `auto-${l.chargeTypeId}`,
        chargeTypeId: l.chargeTypeId ?? null,
        name: l.name,
        amount:
          l.calculated && !l.overridden
            ? paiseToRupeesInput(l.amountPaise)
            : (old?.amount ?? paiseToRupeesInput(l.amountPaise)),
        note: old?.note ?? '',
        overridden: Boolean(l.overridden),
        calculated: l.calculated,
      };
    });
    const same =
      next.length === charges.length &&
      next.every((n, i) => {
        const r = charges[i];
        return (
          r &&
          r.key === n.key &&
          r.amount === n.amount &&
          r.overridden === n.overridden &&
          r.calculated === n.calculated
        );
      });
    if (!same) setCharges(next);
  }, [charges, chargeTypes, customScope]);

  const payload = JSON.stringify({
    branchId,
    mode,
    biltyDate,
    originStationId: mode === 'RAIL' ? originStationId || null : null,
    destinationStationId: mode === 'RAIL' ? destinationStationId || null : null,
    originCity: mode === 'RAIL' ? '' : originCity,
    destinationCity: mode === 'RAIL' ? '' : destinationCity,
    vehicleNumber,
    consignor,
    consignee,
    deliveryAddress,
    invoiceNumber,
    invoiceDate,
    declaredValuePaise: calc.declaredValuePaise,
    ewayBillNumber: ewayBillNumber.replace(/\s/g, ''),
    packages,
    packing,
    contents,
    actualWeightGrams: actual.grams ?? 0,
    chargeableWeightGrams: effectiveChargeableGrams ?? 0,
    rateBasis,
    ratePerKgPaise: mode === 'RAIL' ? null : calc.ratePerKgPaise,
    fixedAmountPaise:
      rateBasis !== 'FIXED'
        ? null
        : quoteApplies
          ? (quote?.fixedAmountPaise ?? null)
          : readRupees(fixedAmount).paise,
    quotationLineId: quoteApplies ? (quote?.lineId ?? null) : null,
    requirementId: rq?.id ?? null,
    charges: charges.map((c, i) => ({
      chargeTypeId: c.chargeTypeId,
      name: c.name,
      amountPaise: calc.chargesPaise[i] ?? 0,
      note: c.note,
      overridden: c.overridden,
    })),
    paymentType,
    billTo: paymentType === 'TBB' ? billTo : '',
    advancePaise: calc.advancePaise,
    deliveryType,
    riskType,
    insuranceCompany,
    insurancePolicyNumber,
    insurancePolicyDate,
    insuredAmountPaise: calc.insuredAmountPaise,
    remarks,
    goods: goodsPayload(goods),
    hideAmounts,
    customFields: customValues,
  });

  const addStation = async (n: NewStation) => {
    const result = await quickAddStationAction(n);
    if (result.station) setStationList((list) => [...list, result.station as StationRef]);
    return result;
  };
  const activeChargeTypes = chargeTypes.filter((c) => c.isActive);
  // Priced below the company's floor: saved, but held until a manager approves (decision 0031).
  const floorWarning =
    floorDiscountPercent &&
    !quoteApplies &&
    rateBasis === 'FIXED' &&
    mode === 'RAIL' &&
    masterRate &&
    effectiveChargeableGrams &&
    calc.freightPaise != null
      ? belowFloor(
          calc.freightPaise,
          calculateFreight({
            weightGrams: effectiveChargeableGrams,
            ratePerKgPaise: masterRate.ratePerKgPaise,
            minChargePaise: masterRate.minChargePaise,
          }).freightPaise,
          floorDiscountPercent,
        )
      : null;
  const ewayNeeded =
    ewayThresholdPaise > 0 &&
    calc.declaredValuePaise != null &&
    calc.declaredValuePaise >= ewayThresholdPaise &&
    !ewayBillNumber;
  const t = calc.totals;

  // The company's section order (Settings → Form layout); each block is the same as before.
  const formSections: Record<BiltyFormSection, React.ReactNode> = {
    route: (
      <Section title={sectionLabel.route}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Branch" error={allErrors.branchId}>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              disabled={editing}
              className={cls(allErrors.branchId)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} · {b.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bilty date" error={allErrors.biltyDate}>
            <input
              type="date"
              value={biltyDate}
              onChange={(e) => setBiltyDate(e.target.value)}
              required
              className={cls(allErrors.biltyDate)}
            />
          </Field>
          <div>
            <span className="block text-sm font-medium text-slate-700">Mode</span>
            <div className="mt-1">
              {editing ? (
                <p className="py-2 text-sm font-medium">{TRANSPORT_MODE_LABELS[mode]}</p>
              ) : (
                <Choice
                  name="Mode"
                  value={mode}
                  onChange={setMode}
                  options={enabledModes.map((m) => ({
                    value: m.mode,
                    label: TRANSPORT_MODE_LABELS[m.mode],
                  }))}
                />
              )}
            </div>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {mode === 'RAIL' ? (
            <>
              <StationCombobox
                label="From station"
                stations={stationList}
                value={originStationId}
                onChange={setOriginStationId}
                error={allErrors.originStationId}
                canAdd={canAddStations}
                onAdd={addStation}
              />
              <StationCombobox
                label="To station"
                stations={stationList}
                value={destinationStationId}
                onChange={setDestinationStationId}
                error={allErrors.destinationStationId}
                canAdd={canAddStations}
                onAdd={addStation}
              />
            </>
          ) : (
            <>
              <Field label="From city" error={allErrors.originCity}>
                <input
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  required
                  className={cls(allErrors.originCity)}
                />
              </Field>
              <Field label="To city" error={allErrors.destinationCity}>
                <input
                  value={destinationCity}
                  onChange={(e) => setDestinationCity(e.target.value)}
                  required
                  className={cls(allErrors.destinationCity)}
                />
              </Field>
            </>
          )}
          {shown('vehicleNumber') ? (
            <Field
              label={fieldLabel('vehicleNumber', modeSetting?.vehicleLabel ?? 'Vehicle no.')}
              error={allErrors.vehicleNumber}
              hint={mode === 'RAIL' ? 'Can be added later; required at loading.' : undefined}
            >
              <input
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                className={cls(allErrors.vehicleNumber)}
              />
            </Field>
          ) : null}
        </div>
      </Section>
    ),
    parties: (
      <Section
        title={sectionLabel.parties}
        hint="Start typing a name, mobile or GSTIN to pick a saved customer from Masters → Customers, or type new details."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <PartyFields
            title="Consignor (sender)"
            prefix="consignor"
            fields={{
              gstin: {
                label: fieldLabel('consignorGstin', 'GSTIN'),
                shown: shown('consignorGstin'),
              },
              mobile: {
                label: fieldLabel('consignorMobile', 'Mobile'),
                shown: shown('consignorMobile'),
              },
              address: {
                label: fieldLabel('consignorAddress', 'Address'),
                shown: shown('consignorAddress'),
              },
            }}
            party={consignor}
            onChange={setConsignor}
            parties={parties}
            errors={allErrors}
          />
          <PartyFields
            title="Consignee (receiver)"
            prefix="consignee"
            fields={{
              gstin: {
                label: fieldLabel('consigneeGstin', 'GSTIN'),
                shown: shown('consigneeGstin'),
              },
              mobile: {
                label: fieldLabel('consigneeMobile', 'Mobile'),
                shown: shown('consigneeMobile'),
              },
              address: {
                label: fieldLabel('consigneeAddress', 'Address'),
                shown: shown('consigneeAddress'),
              },
            }}
            party={consignee}
            onChange={setConsignee}
            parties={parties}
            errors={allErrors}
          />
        </div>
        {shown('deliveryAddress') ? (
          <Field
            label={fieldLabel('deliveryAddress')}
            className="mt-4"
            error={allErrors.deliveryAddress}
          >
            <textarea
              rows={2}
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className={cls(allErrors.deliveryAddress)}
            />
          </Field>
        ) : null}
      </Section>
    ),
    goods: (
      <Section title={sectionLabel.goods}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Packages" error={allErrors.packages}>
            <input
              ref={packagesInput}
              inputMode="numeric"
              value={packages}
              onChange={(e) => setPackages(e.target.value)}
              required
              className={cls(allErrors.packages)}
            />
          </Field>
          {shown('packing') ? (
            <Field label={fieldLabel('packing')} error={allErrors.packing}>
              <input
                value={packing}
                onChange={(e) => setPacking(e.target.value)}
                placeholder="e.g. Wooden Box"
                className={cls(allErrors.packing)}
              />
            </Field>
          ) : null}
          {shown('contents') ? (
            <Field
              label={fieldLabel('contents')}
              className="sm:col-span-2"
              error={allErrors.contents}
            >
              <input
                value={contents}
                onChange={(e) => setContents(e.target.value)}
                placeholder="e.g. Hardware"
                className={cls(allErrors.contents)}
              />
            </Field>
          ) : null}
          <Field label="Actual weight (kg)" error={allErrors.actualWeightGrams}>
            <input
              inputMode="decimal"
              value={actualKg}
              onChange={(e) => onActualKg(e.target.value)}
              required
              className={cls(allErrors.actualWeightGrams)}
            />
          </Field>
          <Field
            label="Chargeable weight (kg)"
            error={allErrors.chargeableWeightGrams}
            hint={chargeableTouched ? 'Set by hand' : 'Actual, rounded up to the next kg'}
          >
            <input
              inputMode="decimal"
              value={chargeableKg}
              onChange={(e) => {
                setChargeableKg(e.target.value);
                setChargeableTouched(true);
              }}
              className={cls(allErrors.chargeableWeightGrams)}
            />
          </Field>
        </div>
        <GoodsLines
          rows={goods}
          onChange={setGoods}
          error={allErrors.goods}
          totalPackages={Number(packages) || 0}
        />
      </Section>
    ),
    rate: (
      <Section
        title={sectionLabel.rate}
        hint="Freight comes from the rate or a fixed amount. Add extra charges (hamali, packing, docket…) only when the work was done; the list is in Settings → Charge types."
      >
        <Choice
          name="Rate basis"
          value={rateBasis}
          onChange={setRateBasis}
          options={[
            {
              value: 'PER_KG',
              label:
                quote && useQuote && quote.rateBasis === 'PER_KG'
                  ? 'Per kg (quoted)'
                  : mode === 'RAIL'
                    ? 'Per kg from rate master'
                    : 'Per kg',
              hint:
                quote && useQuote && quote.rateBasis === 'PER_KG'
                  ? `Freight = chargeable weight × the rate agreed in ${quote.number}, at least its minimum.`
                  : mode === 'RAIL'
                    ? 'Freight = chargeable weight × the rate saved for this route (Masters → Rates), at least its minimum charge.'
                    : 'Freight = chargeable weight × the rate you type.',
            },
            {
              value: 'FIXED',
              label: 'Fixed amount',
              hint: 'Type one freight amount for the whole consignment, e.g. ₹4,000 FIX. Weight is still recorded.',
            },
          ]}
        />
        {quote && useQuote && !quoteApplies ? (
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            The mode, route or rate basis is not the one quoted in {quote.number}, so its rate is
            not used. Put them back to use the agreed rate.
          </p>
        ) : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {quoteApplies && quote ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-50 p-3 text-sm sm:col-span-3">
              <span>
                Agreed in quotation <strong>{quote.number}</strong>:{' '}
                <strong>
                  {rateBasis === 'FIXED'
                    ? `${formatInr(quote.fixedAmountPaise ?? 0)} fixed`
                    : `${formatInr(quote.ratePerKgPaise ?? 0)} / kg`}
                </strong>
                {rateBasis === 'PER_KG' && quote.minChargePaise != null
                  ? `, minimum ${formatInr(quote.minChargePaise)}`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => setUseQuote(false)}
                title="Price this bilty normally instead: the rate master for rail, or the rate you type"
                className="text-sm font-medium text-brand-700 underline"
              >
                Don’t use the quotation
              </button>
            </div>
          ) : rateBasis === 'FIXED' ? (
            <Field label="Fixed amount (₹)" error={allErrors.fixedAmountPaise}>
              <input
                inputMode="decimal"
                value={fixedAmount}
                onChange={(e) => setFixedAmount(e.target.value)}
                required
                className={cls(allErrors.fixedAmountPaise)}
              />
            </Field>
          ) : mode === 'RAIL' ? (
            <div className="sm:col-span-3 rounded-lg bg-slate-50 p-3 text-sm">
              {!originStationId || !destinationStationId ? (
                <span className="text-slate-500">Choose From and To to load the rate.</span>
              ) : loadingRate || masterRate === undefined ? (
                <span className="text-slate-500">Loading rate…</span>
              ) : masterRate ? (
                <span>
                  Rate master: <strong>{formatInr(masterRate.ratePerKgPaise)} / kg</strong>
                  {masterRate.minChargePaise != null
                    ? `, minimum ${formatInr(masterRate.minChargePaise)}`
                    : ''}
                </span>
              ) : (
                <span className="text-amber-800">
                  No rate in the rate master for this route. Use a fixed amount, or{' '}
                  <Link href="/admin/rates/new" className="font-medium underline" target="_blank">
                    add the rate
                  </Link>
                  .
                </span>
              )}
            </div>
          ) : (
            <Field label="Rate per kg (₹)" error={allErrors.ratePerKgPaise}>
              <input
                inputMode="decimal"
                value={manualRate}
                onChange={(e) => setManualRate(e.target.value)}
                required
                className={cls(allErrors.ratePerKgPaise)}
              />
            </Field>
          )}
        </div>

        <div className="mt-5">
          <p className="text-sm font-medium text-slate-700">Extra charges</p>
          {chargeProblem ? <p className="mt-1 text-sm text-red-700">{chargeProblem}</p> : null}
          {charges.length === 0 ? (
            <p className="mt-1 text-sm text-slate-500">None. Add only the charges that apply.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {charges.map((c, i) => {
                const rule = chargeTypes.find((t) => t.id === c.chargeTypeId);
                const locked = c.calculated && rule ? !rule.allowOverride : false;
                const automatic = c.calculated && Boolean(rule?.autoApply);
                return (
                  <div
                    key={c.key}
                    className="grid gap-2 sm:grid-cols-[1fr_8rem_1fr_auto] sm:items-start"
                  >
                    <input
                      value={c.name}
                      readOnly={Boolean(c.chargeTypeId)}
                      onChange={(e) =>
                        setCharges(
                          charges.map((x) =>
                            x.key === c.key ? { ...x, name: e.target.value } : x,
                          ),
                        )
                      }
                      aria-label="Charge"
                      className={`${cls()} mt-0 ${c.chargeTypeId ? 'bg-slate-50' : ''}`}
                    />
                    <div>
                      <input
                        value={c.amount}
                        inputMode="decimal"
                        placeholder="₹"
                        readOnly={locked}
                        title={
                          c.calculated
                            ? `Worked out${rule?.formula ? `: ${rule.formula}` : ''}${locked ? ' (fixed by the charge type)' : '. You can change it.'}`
                            : undefined
                        }
                        onChange={(e) =>
                          setCharges(
                            charges.map((x) =>
                              x.key === c.key
                                ? { ...x, amount: e.target.value, overridden: x.calculated }
                                : x,
                            ),
                          )
                        }
                        aria-label={`${c.name} amount in rupees`}
                        className={`${cls(allErrors[`charges.${i}.amountPaise`])} mt-0 ${locked ? 'bg-slate-50' : ''}`}
                      />
                      {c.calculated ? (
                        <span className="mt-0.5 block text-[11px] text-brand-700">
                          {c.overridden ? (
                            <button
                              type="button"
                              onClick={() =>
                                setCharges(
                                  charges.map((x) =>
                                    x.key === c.key ? { ...x, overridden: false } : x,
                                  ),
                                )
                              }
                              className="underline"
                            >
                              Use worked-out amount
                            </button>
                          ) : (
                            <>worked out{automatic ? ', added by itself' : ''}</>
                          )}
                        </span>
                      ) : null}
                      {allErrors[`charges.${i}.amountPaise`] ? (
                        <span className="text-xs text-red-600">
                          {allErrors[`charges.${i}.amountPaise`]}
                        </span>
                      ) : null}
                    </div>
                    <input
                      value={c.note}
                      placeholder="Note (optional)"
                      onChange={(e) =>
                        setCharges(
                          charges.map((x) =>
                            x.key === c.key ? { ...x, note: e.target.value } : x,
                          ),
                        )
                      }
                      aria-label={`${c.name} note`}
                      className={`${cls()} mt-0`}
                    />
                    {automatic ? (
                      <span
                        className="px-2 py-2 text-xs text-slate-500"
                        title="Added by its charge type's rule; it drops off by itself when the rule no longer applies"
                      >
                        Automatic
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCharges(charges.filter((x) => x.key !== c.key))}
                        className={buttonClass('secondary')}
                        aria-label={`Remove ${c.name}`}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <select
            value=""
            onChange={(e) => {
              const type = activeChargeTypes.find((ct) => ct.id === e.target.value);
              if (!type) return;
              setCharges([
                ...charges,
                {
                  key: `${type.id}-${Date.now()}`,
                  chargeTypeId: type.id,
                  name: type.name,
                  amount: rupeesInput(type.defaultAmountPaise),
                  note: '',
                  overridden: false,
                  calculated: Boolean(type.formula || type.autoApply),
                },
              ]);
            }}
            aria-label="Add a charge"
            className="mt-3 rounded-xl border border-dashed border-slate-400 px-3 py-2 text-sm text-slate-700"
          >
            <option value="">+ Add a charge…</option>
            {activeChargeTypes.map((ct) => (
              <option key={ct.id} value={ct.id}>
                {ct.name}
                {ct.defaultAmountPaise ? ` (${formatInr(ct.defaultAmountPaise)})` : ''}
              </option>
            ))}
          </select>
          <DemurrageCalculator
            onAdd={({ amount, note }) =>
              setCharges([
                ...charges,
                {
                  key: `dem-${Date.now()}`,
                  chargeTypeId: null,
                  name: 'Demurrage',
                  amount,
                  note,
                  overridden: false,
                  calculated: false,
                },
              ])
            }
          />
        </div>
      </Section>
    ),
    payment: (
      <Section title={sectionLabel.payment}>
        <Choice
          name="Payment type"
          value={paymentType}
          onChange={setPaymentType}
          options={PAYMENT_TYPES.map((p) => ({
            value: p,
            label: PAYMENT_TYPE_LABELS[p],
            hint: PAYMENT_HINTS[p],
          }))}
        />
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {paymentType === 'TBB' ? (
            <Field label="Bill to (credit customer)" error={allErrors.billTo}>
              <select
                value={billTo}
                onChange={(e) => setBillTo(e.target.value as PartyRole)}
                className={cls(allErrors.billTo)}
              >
                <option value="CONSIGNOR">Consignor</option>
                <option value="CONSIGNEE">Consignee</option>
              </select>
            </Field>
          ) : null}
          {shown('advance') ? (
            <Field label={fieldLabel('advance')} error={allErrors.advancePaise}>
              <input
                inputMode="decimal"
                value={advance}
                onChange={(e) => setAdvance(e.target.value)}
                className={cls(allErrors.advancePaise)}
              />
            </Field>
          ) : null}
        </div>
        <p className="mt-3 text-sm text-slate-500">
          Billed to the{' '}
          <strong>{calc.billedRole === 'CONSIGNOR' ? 'consignor' : 'consignee'}</strong>
          {calc.billed.name ? ` (${calc.billed.name})` : ''}.
        </p>
      </Section>
    ),
    documents: (
      <Section
        title={sectionLabel.documents}
        hint="The customer's invoice and e-way bill. Railivo warns when the goods value is at or above the e-way bill limit and no e-way bill number is entered."
      >
        <div className="grid gap-4 sm:grid-cols-4">
          {shown('invoiceNumber') ? (
            <Field label={fieldLabel('invoiceNumber')} error={allErrors.invoiceNumber}>
              <input
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className={cls(allErrors.invoiceNumber)}
              />
            </Field>
          ) : null}
          {shown('invoiceDate') ? (
            <Field label={fieldLabel('invoiceDate')} error={allErrors.invoiceDate}>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className={cls(allErrors.invoiceDate)}
              />
            </Field>
          ) : null}
          {shown('declaredValue') ? (
            <Field label={fieldLabel('declaredValue')} error={allErrors.declaredValuePaise}>
              <input
                inputMode="decimal"
                value={declaredValue}
                onChange={(e) => setDeclaredValue(e.target.value)}
                className={cls(allErrors.declaredValuePaise)}
              />
            </Field>
          ) : null}
          {shown('ewayBillNumber') ? (
            <Field label={fieldLabel('ewayBillNumber')} error={allErrors.ewayBillNumber}>
              <input
                inputMode="numeric"
                value={ewayBillNumber}
                onChange={(e) => setEwayBillNumber(e.target.value)}
                className={cls(allErrors.ewayBillNumber)}
              />
            </Field>
          ) : null}
        </div>
        {ewayNeeded ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Declared value is {formatInr(ewayThresholdPaise)} or more: an e-way bill is usually
            needed.
          </p>
        ) : null}
      </Section>
    ),
    delivery: (
      <Section title={sectionLabel.delivery}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="block text-sm font-medium text-slate-700">Delivery</span>
            <div className="mt-1">
              <Choice
                name="Delivery type"
                value={deliveryType}
                onChange={setDeliveryType}
                options={DELIVERY_TYPES.map((d) => ({
                  value: d,
                  label: DELIVERY_TYPE_LABELS[d],
                  hint:
                    d === 'DOOR'
                      ? "Delivered to the consignee's address (add a door delivery charge if it applies)."
                      : 'The consignee collects it from the destination parcel office.',
                }))}
              />
            </div>
          </div>
          <div>
            <span className="block text-sm font-medium text-slate-700">Risk</span>
            <div className="mt-1">
              <Choice
                name="Risk"
                value={riskType}
                onChange={setRiskType}
                options={[
                  {
                    value: 'OWNER',
                    label: "Owner's risk",
                    hint: 'Not insured: the customer accepts the risk. Printed on the bilty.',
                  },
                  {
                    value: 'INSURED',
                    label: 'Insured',
                    hint: "Enter the customer's insurance company, policy and amount; they print on the bilty.",
                  },
                ]}
              />
            </div>
          </div>
        </div>
        {riskType === 'INSURED' ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            <Field label="Insurance company" error={allErrors.insuranceCompany}>
              <input
                value={insuranceCompany}
                onChange={(e) => setInsuranceCompany(e.target.value)}
                className={cls(allErrors.insuranceCompany)}
              />
            </Field>
            <Field label="Policy no." error={allErrors.insurancePolicyNumber}>
              <input
                value={insurancePolicyNumber}
                onChange={(e) => setInsurancePolicyNumber(e.target.value)}
                className={cls(allErrors.insurancePolicyNumber)}
              />
            </Field>
            <Field label="Policy date" error={allErrors.insurancePolicyDate}>
              <input
                type="date"
                value={insurancePolicyDate}
                onChange={(e) => setInsurancePolicyDate(e.target.value)}
                className={cls(allErrors.insurancePolicyDate)}
              />
            </Field>
            <Field label="Insured amount (₹)" error={allErrors.insuredAmountPaise}>
              <input
                inputMode="decimal"
                value={insuredAmount}
                onChange={(e) => setInsuredAmount(e.target.value)}
                className={cls(allErrors.insuredAmountPaise)}
              />
            </Field>
          </div>
        ) : null}
        {shown('remarks') ? (
          <Field label={fieldLabel('remarks')} className="mt-4" error={allErrors.remarks}>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className={cls(allErrors.remarks)}
            />
          </Field>
        ) : null}
        <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={hideAmounts}
            onChange={(e) => setHideAmounts(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            Print without amounts
            <span className="block text-xs text-slate-500">
              Every copy shows “As agreed” instead of freight, charges and totals. Settings →
              Company can hide amounts on chosen copies for all bilties.
            </span>
          </span>
        </label>
      </Section>
    ),
    custom: customFieldDefs.length ? (
      <Card className="p-5">
        {sectionLabel.custom !== 'Your own fields' ? (
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
            {sectionLabel.custom}
          </h2>
        ) : null}
        <CustomFieldsInput
          defs={customFieldDefs}
          values={bilty?.customFields}
          scope={customScope}
          errors={allErrors}
          onChange={setCustomValues}
        />
      </Card>
    ) : null,
  };

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <input type="hidden" name="payload" value={payload} />
      {quick ? <input type="hidden" name="quick" value="1" /> : null}

      <div className="min-w-0 space-y-6">
        <FormAlert state={state} />

        {fl.sections.map((s) => (
          <Fragment key={s.key}>{formSections[s.key]}</Fragment>
        ))}
      </div>

      {/* Live summary */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <Card className="p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Summary</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-600">
                Freight
                {floorWarning ? (
                  <span className="block text-xs font-semibold text-amber-800">
                    {floorWarning.discountPercent}% below the rate master (
                    {formatInr(floorWarning.masterFreightPaise)}): it will wait for a manager’s
                    approval
                  </span>
                ) : null}
                {calc.freightNote ? (
                  <span className="block text-xs text-slate-400">{calc.freightNote}</span>
                ) : null}
              </dt>
              <dd className="tabular-nums">
                {calc.freightPaise != null ? formatInr(calc.freightPaise) : '–'}
              </dd>
            </div>
            {charges.map((c, i) => (
              <div key={c.key} className="flex justify-between gap-4">
                <dt className="text-slate-600">{c.name}</dt>
                <dd className="tabular-nums">{formatInr(calc.chargesPaise[i] ?? 0)}</dd>
              </div>
            ))}
            {t ? (
              <>
                <div className="flex justify-between gap-4 border-t border-slate-100 pt-2">
                  <dt className="text-slate-600">Subtotal</dt>
                  <dd className="tabular-nums">{formatInr(t.subtotalPaise)}</dd>
                </div>
                {t.taxType === 'IGST' ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">IGST {formatGstRate(gstRateBps)}</dt>
                    <dd className="tabular-nums">{formatInr(t.igstPaise)}</dd>
                  </div>
                ) : t.taxType === 'NONE' ? null : (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-600">CGST {formatGstRate(gstRateBps / 2)}</dt>
                      <dd className="tabular-nums">{formatInr(t.cgstPaise)}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-600">
                        {t.taxType === 'CGST_UTGST' ? 'UTGST' : 'SGST'}{' '}
                        {formatGstRate(gstRateBps / 2)}
                      </dt>
                      <dd className="tabular-nums">
                        {formatInr(t.taxType === 'CGST_UTGST' ? t.utgstPaise : t.sgstPaise)}
                      </dd>
                    </div>
                  </>
                )}
                {t.roundOffPaise ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-600">Round off</dt>
                    <dd className="tabular-nums">
                      {t.roundOffPaise > 0 ? '+ ' : '− '}
                      {formatInr(Math.abs(t.roundOffPaise))}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 text-base font-semibold">
                  <dt>Grand total</dt>
                  <dd className="tabular-nums">{formatInr(t.grandTotalPaise)}</dd>
                </div>
                {t.advancePaise > 0 ? (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-600">Advance</dt>
                      <dd className="tabular-nums">− {formatInr(t.advancePaise)}</dd>
                    </div>
                    <div className="flex justify-between gap-4 font-semibold">
                      <dt>Balance</dt>
                      <dd className="tabular-nums">{formatInr(t.balancePaise)}</dd>
                    </div>
                  </>
                ) : null}
                <p className="pt-1 text-xs text-slate-500">
                  Place of supply: {stateByCode(t.placeOfSupply)?.name ?? t.placeOfSupply}.{' '}
                  {calc.billed.gstin
                    ? 'From the billed party’s GSTIN.'
                    : 'Billed party has no GSTIN, so where the goods are handed over.'}
                </p>
              </>
            ) : null}
          </dl>
          {calc.totalsError ? (
            <p className="mt-2 text-sm text-red-600">{calc.totalsError}</p>
          ) : null}
          <div className="mt-5 flex flex-col gap-2">
            <SubmitButton
              pendingText="Saving…"
              hint={
                editing
                  ? 'Saves your corrections. The bilty number stays the same.'
                  : quick
                    ? 'Saves the bilty with the next number and opens the print dialog. Press Ctrl+Enter in any box to do this.'
                    : 'Saves the bilty and gives it the next number for this branch and mode. You can print it straight away.'
              }
            >
              {editing ? 'Save changes' : quick ? 'Create and print' : 'Create bilty'}
            </SubmitButton>
            <p className="text-center text-xs text-slate-500">
              <kbd className="font-sans font-semibold">Enter</kbd> next box ·{' '}
              <kbd className="font-sans font-semibold">Shift+Enter</kbd> back ·{' '}
              <kbd className="font-sans font-semibold">Ctrl+Enter</kbd> save
            </p>
            <Link
              href={bilty ? `/admin/bilties/${bilty.id}` : '/admin/bilties'}
              className={buttonClass('secondary')}
            >
              Cancel
            </Link>
          </div>
          {editing ? (
            <p className="mt-3 text-xs text-slate-500">
              The bilty number stays the same. Every change is recorded.
            </p>
          ) : null}
        </Card>
      </aside>
    </form>
  );
}
