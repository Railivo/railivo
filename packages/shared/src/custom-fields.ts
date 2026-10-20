import { z } from 'zod';
import { compileFormula, FormulaError, type FormulaScope, runFormula } from './formula';

/** Custom fields: extra fields a company adds to its records (docs/PLAN.md 9d). */

export const CUSTOM_FIELD_ENTITIES = [
  'BILTY',
  'PARTY',
  'LOAD',
  'AGENT',
  'STATION',
  'LEASEHOLDER',
] as const;
export type CustomFieldEntity = (typeof CUSTOM_FIELD_ENTITIES)[number];
export const CUSTOM_FIELD_ENTITY_LABELS: Record<CustomFieldEntity, string> = {
  BILTY: 'Bilties',
  PARTY: 'Customers',
  LOAD: 'Loads',
  AGENT: 'Agents',
  STATION: 'Stations',
  LEASEHOLDER: 'Leaseholders',
};

export const CUSTOM_FIELD_TYPES = [
  'TEXT',
  'LONG_TEXT',
  'NUMBER',
  'MONEY',
  'WEIGHT',
  'DATE',
  'BOOLEAN',
  'SELECT',
  'MULTI_SELECT',
  'PHONE',
  'EMAIL',
  'FORMULA',
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];
export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  TEXT: 'Text',
  LONG_TEXT: 'Long text',
  NUMBER: 'Number',
  MONEY: 'Amount (₹)',
  WEIGHT: 'Weight (kg)',
  DATE: 'Date',
  BOOLEAN: 'Yes / no',
  SELECT: 'Choose one',
  MULTI_SELECT: 'Choose several',
  PHONE: 'Phone',
  EMAIL: 'Email',
  FORMULA: 'Formula (calculated)',
};

/**
 * The record's own fields that formulas and conditions can use, per entity. Money is in rupees
 * and weight in kg, so formulas read naturally (e.g. declared_value * 0.002).
 */
export const BUILT_IN_FIELDS: Record<CustomFieldEntity, { name: string; label: string }[]> = {
  BILTY: [
    { name: 'mode', label: "Mode: 'RAIL', 'ROAD' or 'AIR'" },
    { name: 'payment_type', label: "Payment: 'TO_PAY', 'PAID' or 'TBB'" },
    { name: 'delivery_type', label: "Delivery: 'STATION' or 'DOOR'" },
    { name: 'risk_type', label: "Risk: 'OWNER' or 'INSURED'" },
    { name: 'packages', label: 'Number of packages' },
    { name: 'actual_weight', label: 'Actual weight (kg)' },
    { name: 'chargeable_weight', label: 'Chargeable weight (kg)' },
    { name: 'declared_value', label: 'Goods value (₹)' },
    { name: 'freight', label: 'Freight (₹)' },
    { name: 'origin', label: 'From station code, e.g. RJT' },
    { name: 'destination', label: 'To station code, e.g. HWH' },
    { name: 'branch', label: 'Branch code' },
  ],
  PARTY: [
    { name: 'is_credit_customer', label: 'Credit (TBB) customer: yes / no' },
    { name: 'has_gstin', label: 'Has a GSTIN: yes / no' },
    { name: 'city', label: 'City' },
  ],
  LOAD: [
    { name: 'origin', label: 'Loading station code' },
    { name: 'destination', label: 'Destination station code' },
    { name: 'branch', label: 'Branch code' },
    { name: 'train_number', label: 'Train number' },
  ],
  AGENT: [{ name: 'stations', label: 'Number of stations' }],
  STATION: [
    { name: 'code', label: 'Station code' },
    { name: 'city', label: 'City' },
  ],
  LEASEHOLDER: [
    { name: 'source', label: "Found through: 'IREPS', 'CONTACT', 'WHATSAPP', 'AGENT', 'OTHER'" },
  ],
};

const KEY = /^[a-z][a-z0-9_]{1,39}$/;

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());

/** Checks a formula or condition and the names it uses. Returns a message, or null if fine. */
export function formulaProblem(src: string, known: string[]): string | null {
  try {
    const { names } = compileFormula(src);
    const unknown = names.filter((n) => !known.includes(n));
    return unknown.length
      ? `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`
      : null;
  } catch (error) {
    return error instanceof FormulaError ? error.message : 'This formula could not be read';
  }
}

export const customFieldInputSchema = z
  .object({
    entity: z.enum(CUSTOM_FIELD_ENTITIES),
    key: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        KEY,
        'Use lower-case letters, digits and _ (2 to 40), starting with a letter, e.g. insurance_cover',
      ),
    label: z.string().trim().min(1, 'Give the field a label').max(60),
    type: z.enum(CUSTOM_FIELD_TYPES),
    /** Choices for "choose one" and "choose several". */
    options: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
    required: z.boolean().default(false),
    helpText: optionalText(200),
    defaultValue: optionalText(200),
    /** Shown only when this condition is true, e.g. mode == 'AIR'. Blank = always. */
    showWhen: optionalText(300),
    /** Required only when this condition is true. */
    requiredWhen: optionalText(300),
    /** For formula fields, e.g. max(50, declared_value * 0.002). */
    formula: optionalText(500),
    formulaFormat: z.enum(['NUMBER', 'MONEY']).default('NUMBER'),
    showOnForm: z.boolean().default(true),
    showOnDetail: z.boolean().default(true),
    showOnPrint: z.boolean().default(false),
    showOnReport: z.boolean().default(false),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(1000).default(0),
  })
  .superRefine((f, ctx) => {
    if (BUILT_IN_FIELDS[f.entity].some((b) => b.name === f.key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['key'],
        message: `"${f.key}" is already a built-in field`,
      });
    }
    if ((f.type === 'SELECT' || f.type === 'MULTI_SELECT') && f.options.length < 2) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Add at least two choices' });
    }
    if (f.type === 'FORMULA' && !f.formula) {
      ctx.addIssue({ code: 'custom', path: ['formula'], message: 'Enter the formula' });
    }
  });
export type CustomFieldInput = z.infer<typeof customFieldInputSchema>;

export interface CustomFieldDto extends CustomFieldInput {
  id: string;
}

/** Values as sent with a record: field key → value. */
export const customValuesSchema = z.record(z.string(), z.unknown()).default({});
export type CustomValues = Record<string, unknown>;

/** Stored values: text, numbers (money in paise, weight in grams), dates, booleans, lists. */
export type StoredCustomValues = Record<string, string | number | boolean | string[] | null>;

type Def = Pick<
  CustomFieldDto,
  | 'key'
  | 'label'
  | 'type'
  | 'options'
  | 'required'
  | 'defaultValue'
  | 'showWhen'
  | 'requiredWhen'
  | 'formula'
  | 'isActive'
>;

/** A stored value as formulas see it: money in rupees, weight in kg, booleans as yes/no. */
function forScope(
  type: CustomFieldType,
  v: StoredCustomValues[string] | undefined,
): FormulaScope[string] {
  if (v === undefined || v === null) return null;
  if (type === 'MONEY' && typeof v === 'number') return v / 100;
  if (type === 'WEIGHT' && typeof v === 'number') return v / 1000;
  if (Array.isArray(v)) return v.join(',');
  return v as string | number | boolean;
}

function isEmpty(v: unknown) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Turns a typed value into what is stored, or returns a message. */
function normalise(def: Def, raw: unknown): { value?: StoredCustomValues[string]; error?: string } {
  if (isEmpty(raw)) return { value: null };
  const text = typeof raw === 'string' ? raw.trim() : raw;
  switch (def.type) {
    case 'TEXT':
    case 'LONG_TEXT': {
      const s = String(text);
      return s.length > (def.type === 'TEXT' ? 200 : 2000) ? { error: 'Too long' } : { value: s };
    }
    case 'PHONE':
      return /^\+?[0-9][0-9 -]{6,18}$/.test(String(text))
        ? { value: String(text) }
        : { error: 'Enter a valid phone number' };
    case 'EMAIL':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(text))
        ? { value: String(text).toLowerCase() }
        : { error: 'Enter a valid email' };
    case 'NUMBER': {
      const n = Number(String(text).replace(/,/g, ''));
      return Number.isFinite(n) ? { value: n } : { error: 'Enter a number' };
    }
    case 'MONEY': {
      const n = Number(String(text).replace(/[₹,\s]/g, ''));
      return Number.isFinite(n) && n >= 0
        ? { value: Math.round(n * 100) }
        : { error: 'Enter an amount in rupees' };
    }
    case 'WEIGHT': {
      const n = Number(String(text).replace(/[,\s]/g, ''));
      return Number.isFinite(n) && n >= 0
        ? { value: Math.round(n * 1000) }
        : { error: 'Enter a weight in kg' };
    }
    case 'DATE':
      return /^\d{4}-\d{2}-\d{2}$/.test(String(text))
        ? { value: String(text) }
        : { error: 'Enter a date' };
    case 'BOOLEAN':
      return { value: text === true || text === 'true' || text === 'on' || text === 'yes' };
    case 'SELECT':
      return def.options.includes(String(text))
        ? { value: String(text) }
        : { error: 'Choose one of the options' };
    case 'MULTI_SELECT': {
      const list = (Array.isArray(text) ? text : String(text).split(','))
        .map((x) => String(x).trim())
        .filter(Boolean);
      return list.every((x) => def.options.includes(x))
        ? { value: list }
        : { error: 'Choose from the options' };
    }
    case 'FORMULA':
      return { value: null };
  }
}

/**
 * Checks and stores a record's custom values: types, choices, required and "required when",
 * hides values whose "show when" is false, and calculates formulas in field order.
 * `builtIns` are the record's own fields (see BUILT_IN_FIELDS).
 */
export function applyCustomFields(
  defs: readonly Def[],
  raw: CustomValues,
  builtIns: FormulaScope,
): { values: StoredCustomValues; errors: Record<string, string> } {
  const values: StoredCustomValues = {};
  const errors: Record<string, string> = {};
  const scope: FormulaScope = { ...builtIns };
  for (const def of defs) {
    if (!def.isActive) continue;
    const visible = !def.showWhen || Boolean(runFormula(def.showWhen, scope));
    if (def.type === 'FORMULA') {
      const result = visible && def.formula ? runFormula(def.formula, scope) : null;
      const n =
        typeof result === 'number' && Number.isFinite(result)
          ? Math.round(result * 100) / 100
          : null;
      values[def.key] = n;
      scope[def.key] = n;
      continue;
    }
    if (!visible) {
      scope[def.key] = null;
      continue;
    }
    const given = raw[def.key] === undefined ? def.defaultValue : raw[def.key];
    const { value, error } = normalise(def, given);
    if (error) {
      errors[`customFields.${def.key}`] = error;
      continue;
    }
    const required =
      def.required || (def.requiredWhen ? Boolean(runFormula(def.requiredWhen, scope)) : false);
    if (required && (isEmpty(value) || (value === false && def.type !== 'BOOLEAN'))) {
      errors[`customFields.${def.key}`] = `${def.label} is required`;
      continue;
    }
    values[def.key] = value ?? null;
    scope[def.key] = forScope(def.type, value ?? null);
  }
  return { values, errors };
}

/** A stored value for showing on screen or print. */
export function displayCustomValue(
  def: Pick<CustomFieldDto, 'type' | 'formulaFormat'>,
  v: StoredCustomValues[string] | undefined,
): string {
  if (v === undefined || v === null || v === '') return '–';
  switch (def.type) {
    case 'MONEY':
      return `₹${((v as number) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case 'WEIGHT':
      return `${((v as number) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;
    case 'BOOLEAN':
      return v ? 'Yes' : 'No';
    case 'DATE':
      return new Date(`${v}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    case 'MULTI_SELECT':
      return (v as string[]).join(', ');
    case 'FORMULA':
      return def.formulaFormat === 'MONEY'
        ? `₹${(v as number).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : (v as number).toLocaleString('en-IN');
    default:
      return String(v);
  }
}

/** The names a field's formula or conditions may use: built-ins and fields before it. */
export function knownNames(entity: CustomFieldEntity, earlierKeys: string[]): string[] {
  return [...BUILT_IN_FIELDS[entity].map((b) => b.name), ...earlierKeys];
}
