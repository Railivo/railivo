import { z } from 'zod';
import { compileFormula, FormulaError, type FormulaScope, runFormula } from './formula';
import { SHIPMENT_STATUSES, type ShipmentStatus } from './statuses';

/**
 * Workflow rules (docs/PLAN.md 9d, 3F-3): what each status step needs, set up per company. A rule
 * for a step can apply only to the office or to agents, only when a condition holds, and then
 * require something to hold (with the company's own message), a checklist to be ticked, or the
 * person to have one of certain roles. Rules add to the core status sequence; they never change
 * it. Sub-steps are the company's own steps inside a status (e.g. "Packed"), recorded on the
 * bilty's history.
 */

/** What rule conditions and checks can use, besides the company's custom fields. */
export const WORKFLOW_FIELDS = [
  { name: 'mode', label: "Mode: 'RAIL', 'ROAD' or 'AIR'" },
  { name: 'payment_type', label: "Payment: 'TO_PAY', 'PAID' or 'TBB'" },
  { name: 'delivery_type', label: "Delivery: 'STATION' or 'DOOR'" },
  { name: 'risk_type', label: "Risk: 'OWNER' or 'INSURED'" },
  { name: 'packages', label: 'Number of packages' },
  { name: 'chargeable_weight', label: 'Chargeable weight (kg)' },
  { name: 'declared_value', label: 'Goods value (₹)' },
  { name: 'grand_total', label: 'Bilty total (₹)' },
  { name: 'still_due', label: 'Still to be paid (₹)' },
  { name: 'origin', label: 'From station code' },
  { name: 'destination', label: 'To station code' },
  { name: 'branch', label: 'Branch code' },
  { name: 'vehicle_number', label: 'Train or vehicle number on the bilty' },
  { name: 'eway_bill', label: 'E-way bill number' },
  { name: 'invoice_number', label: "Customer's invoice number" },
  { name: 'consignee_mobile', label: "Consignee's mobile" },
  { name: 'load_number', label: 'Load number' },
  { name: 'train_number', label: "Load's train number" },
  { name: 'pwb_number', label: "Load's PWB / RR number" },
  { name: 'mr_number', label: "Load's money receipt (MR) number" },
  { name: 'receiver_name', label: 'Receiver’s name (at delivery)' },
  { name: 'receiver_mobile', label: 'Receiver’s mobile (at delivery)' },
  { name: 'photos', label: 'Photos on the bilty' },
  { name: 'pod_photos', label: 'Proof-of-delivery photos' },
] as const;
export const WORKFLOW_FIELD_NAMES: string[] = WORKFLOW_FIELDS.map((f) => f.name);

export const WORKFLOW_APPLIES_TO = ['ANY', 'OFFICE', 'AGENT'] as const;
export type WorkflowAppliesTo = (typeof WORKFLOW_APPLIES_TO)[number];
export const WORKFLOW_APPLIES_TO_LABELS: Record<WorkflowAppliesTo, string> = {
  ANY: 'Office and agents',
  OFFICE: 'Office only',
  AGENT: 'Agents only',
};

/** The steps rules are usually set for, in order; any status can have rules. */
export const WORKFLOW_COMMON_STEPS: readonly ShipmentStatus[] = [
  'LR_GENERATED',
  'MANIFESTED',
  'HANDED_TO_RAIL',
  'IN_TRANSIT',
  'ARRIVED_AT_DESTINATION',
  'RECEIVED_AT_DESTINATION',
  'OUT_FOR_DELIVERY',
  'READY_FOR_COLLECTION',
  'DELIVERED',
  'CANCELLED',
];

/** Steps whose screens show checklists to tick: the load steps and delivery. */
export const CHECKLIST_STEPS: readonly ShipmentStatus[] = [
  'HANDED_TO_RAIL',
  'IN_TRANSIT',
  'ARRIVED_AT_DESTINATION',
  'RECEIVED_AT_DESTINATION',
  'OUT_FOR_DELIVERY',
  'READY_FOR_COLLECTION',
  'DELIVERED',
];

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());

/** Checks a condition and the names it uses; custom field keys are allowed too. */
export function workflowFormulaProblem(src: string, customKeys: string[] = []): string | null {
  try {
    const { names } = compileFormula(src);
    const known = [...WORKFLOW_FIELD_NAMES, ...customKeys];
    const unknown = names.filter((n) => !known.includes(n));
    return unknown.length
      ? `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`
      : null;
  } catch (error) {
    return error instanceof FormulaError ? error.message : 'This could not be read';
  }
}

export const workflowRuleInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Give the rule a name').max(80),
    toStatus: z.enum(SHIPMENT_STATUSES),
    appliesTo: z.enum(WORKFLOW_APPLIES_TO).default('ANY'),
    /** The rule applies only when this holds. */
    when: optionalText(300),
    /** Must hold for the step to go ahead, e.g. pwb_number != ''. */
    require: optionalText(300),
    /** Shown when `require` doesn't hold. */
    message: optionalText(200),
    /** Items the person must tick, one per line. */
    checklist: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
    /** Only people with one of these roles may do the step; empty means anyone. */
    roleIds: z.array(z.uuid()).max(20).default([]),
    isActive: z.boolean().default(true),
  })
  .superRefine((r, ctx) => {
    if (r.require && !r.message) {
      ctx.addIssue({
        code: 'custom',
        path: ['message'],
        message: 'Say what is missing, e.g. "Enter the PWB number"',
      });
    }
    if (r.checklist.length && !CHECKLIST_STEPS.includes(r.toStatus)) {
      ctx.addIssue({
        code: 'custom',
        path: ['checklist'],
        message: 'Checklists can be ticked on the load and delivery steps only; use a check here',
      });
    }
    if (!r.require && !r.checklist.length && !r.roleIds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['require'],
        message: 'Add a check, a checklist or roles; otherwise the rule does nothing',
      });
    }
  });
export type WorkflowRuleInput = z.infer<typeof workflowRuleInputSchema>;

export const workflowStepInputSchema = z.object({
  status: z.enum(SHIPMENT_STATUSES),
  name: z.string().trim().min(2, 'Name the step').max(60),
  sortOrder: z.coerce.number().int().min(0).max(999).default(100),
  isActive: z.boolean().default(true),
});
export type WorkflowStepInput = z.infer<typeof workflowStepInputSchema>;

/** Ticks sent with a status change: "<ruleId>:<item number>". */
export const confirmedSchema = z
  .array(z.string().regex(/^[0-9a-f-]{36}:\d{1,2}$/i))
  .max(100)
  .default([]);

export interface WorkflowRuleDto extends Omit<WorkflowRuleInput, 'when' | 'require' | 'message'> {
  id: string;
  when: string | null;
  require: string | null;
  message: string | null;
}

export interface WorkflowStepDto extends WorkflowStepInput {
  id: string;
}

/** A checklist to show before a step: the active rules for it that have items. */
export interface WorkflowChecklistDto {
  ruleId: string;
  name: string;
  items: string[];
}

/** The tick values for every item of a rule's checklist. */
export function checklistValues(ruleId: string, items: string[]): string[] {
  return items.map((_, i) => `${ruleId}:${i}`);
}

export interface WorkflowCheckContext {
  scope: FormulaScope;
  source: 'OFFICE' | 'AGENT';
  /** The person's role (access role id), null for super admins and accounts without one. */
  roleId: string | null;
  superAdmin: boolean;
  confirmed: string[];
}

/** The first rule the step breaks, as a message for the person, or null if it may go ahead. */
export function workflowProblem(
  rules: Pick<
    WorkflowRuleDto,
    | 'id'
    | 'name'
    | 'appliesTo'
    | 'when'
    | 'require'
    | 'message'
    | 'checklist'
    | 'roleIds'
    | 'isActive'
  >[],
  ctx: WorkflowCheckContext,
): string | null {
  for (const rule of rules) {
    if (!rule.isActive) continue;
    if (rule.appliesTo !== 'ANY' && rule.appliesTo !== ctx.source) continue;
    try {
      if (rule.when && !runFormula(rule.when, ctx.scope)) continue;
    } catch (error) {
      return `${rule.name}: its condition could not be worked out (${(error as Error).message})`;
    }
    if (
      rule.roleIds.length &&
      !ctx.superAdmin &&
      !(ctx.roleId && rule.roleIds.includes(ctx.roleId))
    ) {
      return `${rule.name}: your role can't do this step. Ask someone allowed to.`;
    }
    if (rule.require) {
      let ok: unknown;
      try {
        ok = runFormula(rule.require, ctx.scope);
      } catch (error) {
        return `${rule.name}: its check could not be worked out (${(error as Error).message})`;
      }
      if (!ok) return rule.message ?? `${rule.name} is not met`;
    }
    const missing = checklistValues(rule.id, rule.checklist).filter(
      (v) => !ctx.confirmed.includes(v),
    );
    if (missing.length) return `${rule.name}: tick the checklist first`;
  }
  return null;
}
