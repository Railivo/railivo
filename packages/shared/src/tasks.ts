import { z } from 'zod';
import { PAYMENT_TYPES, TRANSPORT_MODES } from './bilty';

/** Office tasks and the rules that create them (docs/PLAN.md sections 9c and 9d). */

export const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  LOW: 'Low',
  NORMAL: 'Normal',
  HIGH: 'High',
};

export const TASK_REPEATS = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type TaskRepeat = (typeof TASK_REPEATS)[number];
export const TASK_REPEAT_LABELS: Record<TaskRepeat, string> = {
  NONE: 'Does not repeat',
  DAILY: 'Every day',
  WEEKLY: 'Every week',
  MONTHLY: 'Every month',
};

export const TASK_STATUSES = ['OPEN', 'DONE', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_LINK_TYPES = [
  'BILTY',
  'LOAD',
  'PARTY',
  'AGENT',
  'DISPATCH',
  'LOADING_AGENT',
  'REQUIREMENT',
  'CLAIM',
  'PARTY_WALLET',
  'AGENT_WALLET',
] as const;
export type TaskLinkType = (typeof TASK_LINK_TYPES)[number];

/* ---------- Rules ---------- */

/** What a rule watches for. Each creates one task per matching record, closed once resolved. */
export const TASK_TRIGGERS = {
  LOAD_NEEDS_TRAIN: {
    label: 'Load loaded without a train number',
    link: 'LOAD',
    conditions: ['minAgeHours', 'branchIds'],
    title: 'Enter train number for {ref}',
  },
  EWAY_UPDATE_PENDING: {
    label: 'E-way bill transport details not updated',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Update e-way bill for {ref}',
  },
  WAITING_FOR_LOAD: {
    label: 'Rail bilty waiting for a load',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'paymentTypes'],
    title: 'Put {ref} on a load',
  },
  LOAD_STILL_OPEN: {
    label: 'Load still being prepared',
    link: 'LOAD',
    conditions: ['minAgeHours', 'branchIds'],
    title: 'Finish preparing {ref}',
  },
  ARRIVED_NOT_RECEIVED: {
    label: 'Arrived but not received by the agent',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds'],
    title: 'Confirm {ref} is received at destination',
  },
  DELIVERY_PENDING: {
    label: 'Received at destination, not delivered',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'paymentTypes'],
    title: 'Deliver {ref}',
  },
  BILTY_ON_HOLD: {
    label: 'Bilty on hold (not waiting for a price approval)',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Resolve the hold on {ref}',
  },
  BILTY_RETURNING: {
    label: 'Bilty being sent back to origin, not yet returned',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Follow the return of {ref}',
  },
  TO_PAY_DUE_AFTER_DELIVERY: {
    label: 'Delivered with To Pay still due',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'minAmountPaise'],
    title: 'Collect To Pay for {ref}',
  },
  AGENT_REMITTANCE_OVERDUE: {
    label: 'Agent has not sent collected To Pay',
    link: 'AGENT',
    conditions: ['minAgeHours', 'minAmountPaise'],
    title: 'Get To Pay money from {ref}',
  },
  TBB_OVERDUE: {
    label: 'TBB (credit) bilty unpaid',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'minAmountPaise'],
    title: 'Follow up payment for {ref}',
  },
  EWAY_MISSING: {
    label: 'Goods over the e-way bill limit without an e-way bill',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Add e-way bill to {ref}',
  },
  LOAD_WITHOUT_MR: {
    label: 'Load in transit without the MR amount',
    link: 'LOAD',
    conditions: ['minAgeHours', 'branchIds'],
    title: 'Enter MR for {ref}',
  },
  HUB_NOT_RECEIVED: {
    label: 'Sent to a hub, not confirmed received',
    link: 'DISPATCH',
    conditions: ['minAgeHours', 'branchIds'],
    title: 'Check {ref} reached the hub',
  },
  HUB_NOT_LOADED: {
    label: 'At a hub, not yet on a train',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'paymentTypes'],
    title: 'Follow up loading of {ref} at the hub',
  },
  LOADING_CHARGES_PENDING: {
    label: 'Loading charges waiting for approval',
    link: 'LOADING_AGENT',
    conditions: ['minAgeHours', 'minAmountPaise'],
    title: 'Approve loading charges from {ref}',
  },
  APPROVAL_WAITING: {
    label: 'Bilty waiting for a manager’s approval (price or credit limit)',
    link: 'BILTY',
    conditions: ['minAgeHours', 'branchIds', 'minAmountPaise'],
    title: 'Approve or reject the hold on {ref}',
  },
  REQUIREMENT_WAITING: {
    label: 'Requirement not yet assigned to a leaseholder or agent',
    link: 'REQUIREMENT',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Assign requirement {ref}',
  },
  REQUIREMENT_NOT_ANSWERED: {
    label: 'Leaseholder or agent has not answered work given to them',
    link: 'REQUIREMENT',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Chase an answer on {ref}',
  },
  REQUIREMENT_NOT_BOOKED: {
    label: 'Requirement assigned but not yet booked',
    link: 'REQUIREMENT',
    conditions: ['minAgeHours', 'branchIds', 'modes'],
    title: 'Follow up requirement {ref}',
  },
  CLAIM_OPEN: {
    label: 'Claim not yet settled or rejected',
    link: 'CLAIM',
    conditions: ['minAgeHours', 'branchIds', 'minAmountPaise'],
    title: 'Settle or reject claim {ref}',
  },
  WALLET_BELOW_ZERO: {
    label: 'Customer wallet below zero (using credit)',
    link: 'PARTY_WALLET',
    conditions: ['minAgeHours', 'minAmountPaise'],
    title: 'Collect money for the wallet of {ref}',
  },
  AGENT_OVER_LIMIT: {
    label: 'Agent at or over their To Pay credit limit',
    link: 'AGENT_WALLET',
    conditions: ['minAmountPaise'],
    title: 'Ask {ref} to send To Pay money (limit reached)',
  },
} as const satisfies Record<
  string,
  { label: string; link: TaskLinkType; conditions: readonly string[]; title: string }
>;
export type TaskTrigger = keyof typeof TASK_TRIGGERS;
export const TASK_TRIGGER_KEYS = Object.keys(TASK_TRIGGERS) as TaskTrigger[];

export const ruleConditionsSchema = z.object({
  /** Only once the situation has lasted this long. */
  minAgeHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 365)
    .default(0),
  /** Empty means all branches. */
  branchIds: z.array(z.uuid()).max(100).default([]),
  modes: z.array(z.enum(TRANSPORT_MODES)).max(3).default([]),
  paymentTypes: z.array(z.enum(PAYMENT_TYPES)).max(3).default([]),
  /** Only when the amount involved is at least this much. */
  minAmountPaise: z.number().int().min(0).max(100_000_000_00).default(0),
});
export type RuleConditions = z.infer<typeof ruleConditionsSchema>;

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalId = () => z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());

export const taskRuleInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Give the rule a name').max(80),
    enabled: z.boolean().default(true),
    trigger: z.enum(TASK_TRIGGER_KEYS as [TaskTrigger, ...TaskTrigger[]]),
    conditions: ruleConditionsSchema.default({
      minAgeHours: 0,
      branchIds: [],
      modes: [],
      paymentTypes: [],
      minAmountPaise: 0,
    }),
    /** Who gets the task: a role, a person, or nobody (everyone with tasks access sees it). */
    assigneeRoleId: optionalId(),
    assigneeUserId: optionalId(),
    /** Due this many hours after the task is created. */
    dueInHours: z
      .number()
      .int()
      .min(0)
      .max(24 * 90)
      .default(4),
    priority: z.enum(TASK_PRIORITIES).default('NORMAL'),
    /** "{ref}" is replaced with the bilty / load / agent. Blank uses the trigger's default. */
    titleTemplate: z.preprocess(blank, z.string().trim().max(120).optional()),
    /**
     * Escalation (docs/decisions/0029-task-escalation.md): a task still open this many hours after
     * it is due moves to the role or person below, at high priority. Empty: never.
     */
    escalateAfterHours: z.preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.coerce
        .number()
        .int()
        .min(1)
        .max(24 * 30)
        .optional(),
    ),
    escalateToRoleId: optionalId(),
    escalateToUserId: optionalId(),
  })
  .superRefine((r, ctx) => {
    if (r.escalateAfterHours && !r.escalateToRoleId && !r.escalateToUserId) {
      ctx.addIssue({
        code: 'custom',
        path: ['escalateToRoleId'],
        message: 'Choose who an overdue task goes to',
      });
    }
  });
export type TaskRuleInput = z.infer<typeof taskRuleInputSchema>;

/** The rules every company starts with: the task lists Railivo had before rules were editable. */
export const DEFAULT_TASK_RULES: readonly (Omit<
  TaskRuleInput,
  'assigneeRoleId' | 'assigneeUserId'
> & {
  assignToBuiltInRole: 'OPS' | 'ACCOUNTS' | 'ADMIN';
})[] = [
  {
    name: 'Enter train number',
    trigger: 'LOAD_NEEDS_TRAIN',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 2,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Update e-way bills',
    trigger: 'EWAY_UPDATE_PENDING',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 4,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Bilties waiting for a load',
    trigger: 'WAITING_FOR_LOAD',
    conditions: { minAgeHours: 24, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 8,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Loads still being prepared',
    trigger: 'LOAD_STILL_OPEN',
    conditions: { minAgeHours: 24, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 8,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Arrived, not received',
    trigger: 'ARRIVED_NOT_RECEIVED',
    conditions: { minAgeHours: 12, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 6,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Bilties on hold',
    trigger: 'BILTY_ON_HOLD',
    conditions: { minAgeHours: 24, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Returns not completed',
    trigger: 'BILTY_RETURNING',
    conditions: {
      minAgeHours: 5 * 24,
      branchIds: [],
      modes: [],
      paymentTypes: [],
      minAmountPaise: 0,
    },
    dueInHours: 48,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Deliveries waiting',
    trigger: 'DELIVERY_PENDING',
    conditions: { minAgeHours: 72, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'To Pay due after delivery',
    trigger: 'TO_PAY_DUE_AFTER_DELIVERY',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 48,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'ACCOUNTS',
  },
  {
    name: 'Agent money overdue',
    trigger: 'AGENT_REMITTANCE_OVERDUE',
    conditions: { minAgeHours: 72, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'ACCOUNTS',
  },
  {
    name: 'New requirements',
    trigger: 'REQUIREMENT_WAITING',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 1,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'No answer to assigned work',
    trigger: 'REQUIREMENT_NOT_ANSWERED',
    conditions: { minAgeHours: 2, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 1,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Requirements not booked',
    trigger: 'REQUIREMENT_NOT_BOOKED',
    conditions: { minAgeHours: 24, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 4,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Open claims',
    trigger: 'CLAIM_OPEN',
    conditions: { minAgeHours: 72, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'HIGH',
    enabled: true,
    // Settling or rejecting needs Bilties: Full (decision 0051).
    assignToBuiltInRole: 'ADMIN',
  },
  {
    name: 'Wallets in credit',
    trigger: 'WALLET_BELOW_ZERO',
    conditions: { minAgeHours: 72, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 48,
    priority: 'NORMAL',
    enabled: true,
    // Money is an accounts matter (decision 0071).
    assignToBuiltInRole: 'ADMIN',
  },
  {
    name: 'Agents at their limit',
    trigger: 'AGENT_OVER_LIMIT',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'ADMIN',
  },
  {
    name: 'Price approvals',
    trigger: 'APPROVAL_WAITING',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 2,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'ADMIN',
  },
  {
    name: 'TBB overdue',
    trigger: 'TBB_OVERDUE',
    conditions: {
      minAgeHours: 30 * 24,
      branchIds: [],
      modes: [],
      paymentTypes: [],
      minAmountPaise: 0,
    },
    dueInHours: 48,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'ACCOUNTS',
  },
  {
    name: 'Missing e-way bill',
    trigger: 'EWAY_MISSING',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 2,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Load without MR',
    trigger: 'LOAD_WITHOUT_MR',
    conditions: { minAgeHours: 24, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'LOW',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Hub dispatch not received',
    trigger: 'HUB_NOT_RECEIVED',
    conditions: { minAgeHours: 12, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 4,
    priority: 'HIGH',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Waiting at hub for a train',
    trigger: 'HUB_NOT_LOADED',
    conditions: { minAgeHours: 24, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 8,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'OPS',
  },
  {
    name: 'Approve loading charges',
    trigger: 'LOADING_CHARGES_PENDING',
    conditions: { minAgeHours: 0, branchIds: [], modes: [], paymentTypes: [], minAmountPaise: 0 },
    dueInHours: 24,
    priority: 'NORMAL',
    enabled: true,
    assignToBuiltInRole: 'ACCOUNTS',
  },
];

/* ---------- Manual tasks ---------- */

export const taskInputSchema = z.object({
  title: z.string().trim().min(2, 'What needs doing?').max(160),
  notes: z.preprocess(blank, z.string().trim().max(2000).optional()),
  assigneeRoleId: optionalId(),
  assigneeUserId: optionalId(),
  branchId: optionalId(),
  dueAt: z.preprocess(blank, z.iso.datetime({ offset: true }).optional()),
  priority: z.enum(TASK_PRIORITIES).default('NORMAL'),
  repeat: z.enum(TASK_REPEATS).default('NONE'),
  linkType: z.preprocess(blank, z.enum(TASK_LINK_TYPES).optional()),
  linkId: optionalId(),
});
export type TaskInput = z.infer<typeof taskInputSchema>;

/** Next due date for a repeating task, counted from the previous due date (or now). */
export function nextDue(repeat: TaskRepeat, from: Date): Date | null {
  const d = new Date(from);
  if (repeat === 'DAILY') d.setUTCDate(d.getUTCDate() + 1);
  else if (repeat === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7);
  else if (repeat === 'MONTHLY') d.setUTCMonth(d.getUTCMonth() + 1);
  else return null;
  return d;
}

/** Fills "{ref}" in a title. */
export function taskTitle(template: string, ref: string): string {
  return template.replaceAll('{ref}', ref);
}

/* ---------- Shapes returned by the API ---------- */

export interface TaskDto {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  repeat: TaskRepeat;
  dueAt: string | null;
  overdue: boolean;
  assigneeRole: { id: string; name: string } | null;
  assigneeUser: { id: string; name: string } | null;
  link: { type: TaskLinkType; id: string; label: string; href: string } | null;
  rule: { id: string; name: string } | null;
  createdByName: string | null;
  createdAt: string;
  completedAt: string | null;
  completedByName: string | null;
  /** Moved up to a manager because it stayed open past its time. */
  escalatedAt: string | null;
}

export interface TaskRuleDto extends TaskRuleInput {
  id: string;
  assigneeRole: { id: string; name: string } | null;
  assigneeUser: { id: string; name: string } | null;
  escalateToRole: { id: string; name: string } | null;
  escalateToUser: { id: string; name: string } | null;
  openTasks: number;
  createdAt: string;
}

export interface TaskAssignees {
  roles: { id: string; name: string }[];
  users: { id: string; name: string }[];
}

export interface DashboardData {
  today: string;
  bookings: {
    today: { bilties: number; valuePaise: number };
    month: { bilties: number; valuePaise: number };
    /** Last 30 days, oldest first. */
    daily: { date: string; bilties: number; valuePaise: number }[];
    byMode: { mode: string; bilties: number }[];
    topRoutes: { route: string; bilties: number; valuePaise: number }[];
  } | null;
  operations: {
    loadsMoving: number;
    inTransitBilties: number;
    awaitingDelivery: number;
    deliveredToday: number;
  } | null;
  money: {
    toPayDuePaise: number;
    agentsOwePaise: number;
    collectedTodayPaise: number;
  } | null;
  tasks: { open: number; overdue: number; dueToday: number; top: TaskDto[] } | null;
  /** Requests to move goods (decisions 0036, 0037): what waits, and how online booking does. */
  requests: {
    /** New, not yet given to anyone. */
    waiting: number;
    /** Given to a leaseholder or agent who has not answered. */
    unanswered: number;
    /** Last 30 days: all requests, those from the website or portal, and those booked. */
    last30: { total: number; online: number; booked: number };
  } | null;
}
