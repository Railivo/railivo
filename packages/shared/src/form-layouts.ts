import { z } from 'zod';
import type { BiltyInput } from './bilty';
import { DELIVERY_TYPES, PAYMENT_TYPES, RISK_TYPES, TRANSPORT_MODES } from './bilty';

/**
 * Form layouts (docs/PLAN.md 9d, 3F-4c): how a company's bilty form looks. It can order and
 * rename the form's sections; hide, rename or require its optional fields; and choose what a new
 * bilty starts with. Required fields are checked by the API too (`biltyFormIssues`), so a rule
 * holds wherever a bilty is made. What every bilty needs (route, parties' names, packages,
 * weight, rate) is never hidden or made optional.
 */

export const BILTY_FORM_SECTIONS = [
  { key: 'route', label: 'Route' },
  { key: 'parties', label: 'Parties' },
  { key: 'goods', label: 'Goods' },
  { key: 'rate', label: 'Rate and charges' },
  { key: 'payment', label: 'Payment' },
  { key: 'documents', label: 'Documents' },
  { key: 'delivery', label: 'Delivery and risk' },
  { key: 'custom', label: 'Your own fields' },
] as const;
export type BiltyFormSection = (typeof BILTY_FORM_SECTIONS)[number]['key'];
const SECTION_KEYS = BILTY_FORM_SECTIONS.map((s) => s.key) as [
  BiltyFormSection,
  ...BiltyFormSection[],
];

/**
 * Optional fields, with the input path the API reports problems on. `require: false` marks the
 * ones that can be hidden or renamed but not required (an advance can't be compulsory).
 */
export const BILTY_FORM_FIELDS = [
  { key: 'vehicleNumber', label: 'Train / vehicle no.', path: 'vehicleNumber', section: 'route' },
  { key: 'consignorGstin', label: 'Consignor GSTIN', path: 'consignor.gstin', section: 'parties' },
  {
    key: 'consignorMobile',
    label: 'Consignor mobile',
    path: 'consignor.mobile',
    section: 'parties',
  },
  {
    key: 'consignorAddress',
    label: 'Consignor address',
    path: 'consignor.address',
    section: 'parties',
  },
  { key: 'consigneeGstin', label: 'Consignee GSTIN', path: 'consignee.gstin', section: 'parties' },
  {
    key: 'consigneeMobile',
    label: 'Consignee mobile',
    path: 'consignee.mobile',
    section: 'parties',
  },
  {
    key: 'consigneeAddress',
    label: 'Consignee address',
    path: 'consignee.address',
    section: 'parties',
  },
  {
    key: 'deliveryAddress',
    label: 'Delivery address (if different from consignee)',
    path: 'deliveryAddress',
    section: 'parties',
  },
  { key: 'packing', label: 'Packing', path: 'packing', section: 'goods' },
  { key: 'contents', label: 'Said to contain', path: 'contents', section: 'goods' },
  {
    key: 'advance',
    label: 'Advance received (₹)',
    path: 'advancePaise',
    section: 'payment',
    require: false,
  },
  { key: 'invoiceNumber', label: 'Invoice no.', path: 'invoiceNumber', section: 'documents' },
  { key: 'invoiceDate', label: 'Invoice date', path: 'invoiceDate', section: 'documents' },
  {
    key: 'declaredValue',
    label: 'Declared value (₹)',
    path: 'declaredValuePaise',
    section: 'documents',
  },
  { key: 'ewayBillNumber', label: 'E-way bill no.', path: 'ewayBillNumber', section: 'documents' },
  { key: 'remarks', label: 'Remarks', path: 'remarks', section: 'delivery' },
] as const;
export type BiltyFormField = (typeof BILTY_FORM_FIELDS)[number]['key'];
const FIELD_KEYS = BILTY_FORM_FIELDS.map((f) => f.key) as [BiltyFormField, ...BiltyFormField[]];

const name = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().max(60).optional(),
);

export const biltyFormLayoutSchema = z
  .object({
    sections: z
      .array(z.object({ key: z.enum(SECTION_KEYS), label: name }))
      .max(BILTY_FORM_SECTIONS.length)
      .default([]),
    fields: z
      .array(
        z.object({
          key: z.enum(FIELD_KEYS),
          label: name,
          hidden: z.boolean().default(false),
          required: z.boolean().default(false),
        }),
      )
      .max(BILTY_FORM_FIELDS.length)
      .default([]),
    /** What a new bilty starts with; anyone booking can still change it. */
    defaults: z
      .object({
        mode: z.enum(TRANSPORT_MODES).optional(),
        paymentType: z.enum(PAYMENT_TYPES).optional(),
        deliveryType: z.enum(DELIVERY_TYPES).optional(),
        riskType: z.enum(RISK_TYPES).optional(),
      })
      .default({}),
  })
  .superRefine((l, ctx) => {
    l.fields.forEach((f, i) => {
      if (f.hidden && f.required) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', i, 'required'],
          message: 'A hidden field can’t be required',
        });
      }
      const def = BILTY_FORM_FIELDS.find((d) => d.key === f.key);
      if (f.required && def && 'require' in def && def.require === false) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', i, 'required'],
          message: `${def.label} can’t be made required`,
        });
      }
    });
  });
export type BiltyFormLayoutInput = z.infer<typeof biltyFormLayoutSchema>;

export const formLayoutsSchema = z.object({ bilty: biltyFormLayoutSchema.prefault({}) });
export type FormLayoutsInput = z.infer<typeof formLayoutsSchema>;

export interface BiltyFormLayout {
  /** Every section once, in the company's order, with its name. */
  sections: { key: BiltyFormSection; label: string }[];
  fields: Record<BiltyFormField, { label: string; hidden: boolean; required: boolean }>;
  defaults: BiltyFormLayoutInput['defaults'];
}
export interface FormLayoutsDto {
  bilty: BiltyFormLayout;
}

export function resolveBiltyFormLayout(input?: unknown): BiltyFormLayout {
  const parsed = biltyFormLayoutSchema.safeParse(input ?? {});
  const l = parsed.success ? parsed.data : biltyFormLayoutSchema.parse({});
  const seen = new Set<string>();
  const sections: BiltyFormLayout['sections'] = [];
  for (const s of l.sections) {
    if (seen.has(s.key)) continue;
    seen.add(s.key);
    const d = BILTY_FORM_SECTIONS.find((x) => x.key === s.key);
    sections.push({ key: s.key, label: s.label || (d?.label ?? s.key) });
  }
  for (const d of BILTY_FORM_SECTIONS)
    if (!seen.has(d.key)) sections.push({ key: d.key, label: d.label });
  const fields = Object.fromEntries(
    BILTY_FORM_FIELDS.map((d) => {
      const f = l.fields.find((x) => x.key === d.key);
      return [
        d.key,
        { label: f?.label || d.label, hidden: f?.hidden ?? false, required: f?.required ?? false },
      ];
    }),
  ) as BiltyFormLayout['fields'];
  return { sections, fields, defaults: l.defaults };
}

export function resolveFormLayouts(stored: unknown): FormLayoutsDto {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  return { bilty: resolveBiltyFormLayout(s.bilty) };
}

function filled(v: unknown): boolean {
  return v !== null && v !== undefined && !(typeof v === 'string' && v.trim() === '');
}

/** The fields the company requires that this bilty leaves empty, as API issues. */
export function biltyFormIssues(
  layout: BiltyFormLayout,
  input: Pick<
    BiltyInput,
    | 'vehicleNumber'
    | 'consignor'
    | 'consignee'
    | 'deliveryAddress'
    | 'packing'
    | 'contents'
    | 'invoiceNumber'
    | 'invoiceDate'
    | 'declaredValuePaise'
    | 'ewayBillNumber'
    | 'remarks'
    | 'goods'
  >,
): { path: string; message: string }[] {
  const values: Record<BiltyFormField, unknown> = {
    vehicleNumber: input.vehicleNumber,
    consignorGstin: input.consignor.gstin,
    consignorMobile: input.consignor.mobile,
    consignorAddress: input.consignor.address,
    consigneeGstin: input.consignee.gstin,
    consigneeMobile: input.consignee.mobile,
    consigneeAddress: input.consignee.address,
    deliveryAddress: input.deliveryAddress,
    // Goods lines carry their own packing and description.
    packing: input.packing || input.goods?.some((g) => filled(g.packing)) ? 'yes' : null,
    contents: input.contents || input.goods?.some((g) => filled(g.description)) ? 'yes' : null,
    advance: 'yes',
    invoiceNumber: input.invoiceNumber,
    invoiceDate: input.invoiceDate,
    declaredValue: input.declaredValuePaise,
    ewayBillNumber: input.ewayBillNumber,
    remarks: input.remarks,
  };
  return BILTY_FORM_FIELDS.filter(
    (d) => layout.fields[d.key].required && !filled(values[d.key]),
  ).map((d) => ({ path: d.path, message: `Enter ${layout.fields[d.key].label}` }));
}
