import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  AT_DESTINATION_STATUSES,
  agentRoom,
  can,
  DEFAULT_TASK_RULES,
  indianMobile,
  nextDue,
  type RuleConditions,
  ruleConditionsSchema,
  staffDigestText,
  TASK_TRIGGERS,
  type TaskDto,
  type TaskInput,
  type TaskLinkType,
  type TaskRuleDto,
  type TaskRuleInput,
  type TaskTrigger,
  taskTitle,
} from '@railivo/shared';
import { AccessService } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { ENV, type Env } from '../config/env';
import type { Prisma, TaskRule } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const istDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const taskInclude = {
  assigneeRole: { select: { id: true, name: true } },
  assigneeUser: { select: { id: true, name: true } },
  rule: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude;
type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

const ruleInclude = {
  assigneeRole: { select: { id: true, name: true } },
  assigneeUser: { select: { id: true, name: true } },
  _count: { select: { tasks: { where: { status: 'OPEN' as const } } } },
} satisfies Prisma.TaskRuleInclude;
type RuleRow = Prisma.TaskRuleGetPayload<{ include: typeof ruleInclude }>;

/** A record a rule's trigger matches, with what its conditions are checked against. */
interface Candidate {
  linkType: TaskLinkType;
  linkId: string;
  label: string;
  branchId: string | null;
  since: Date;
  mode?: string;
  paymentType?: string;
  amountPaise?: number;
}

const HREF: Record<TaskLinkType, (id: string) => string> = {
  BILTY: (id) => `/admin/bilties/${id}`,
  LOAD: (id) => `/admin/loads/${id}`,
  PARTY: (id) => `/admin/parties/${id}`,
  AGENT: (id) => `/admin/agent-balances/${id}`,
  DISPATCH: (id) => `/admin/dispatches/${id}`,
  LOADING_AGENT: (id) => `/admin/loading-agents/${id}`,
  REQUIREMENT: (id) => `/admin/requirements/${id}`,
  CLAIM: (id) => `/admin/claims/${id}`,
  PARTY_WALLET: (id) => `/admin/wallets/PARTY/${id}`,
  AGENT_WALLET: (id) => `/admin/wallets/AGENT/${id}`,
};

/** Rule tasks are brought up to date at most this often (always in tests). */
const SYNC_EVERY_MS = process.env.NODE_ENV === 'test' ? 0 : 60_000;
const MOVING = ['HANDED_TO_RAIL', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'] as const;

export function toTaskDto(t: TaskRow, now = new Date()): TaskDto {
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    status: t.status,
    priority: t.priority,
    repeat: t.repeat,
    dueAt: t.dueAt?.toISOString() ?? null,
    overdue: t.status === 'OPEN' && !!t.dueAt && t.dueAt < now,
    assigneeRole: t.assigneeRole,
    assigneeUser: t.assigneeUser,
    link:
      t.linkType && t.linkId
        ? {
            type: t.linkType as TaskLinkType,
            id: t.linkId,
            label: t.linkLabel ?? '',
            href: HREF[t.linkType as TaskLinkType](t.linkId),
          }
        : null,
    rule: t.rule,
    createdByName: t.createdByName,
    createdAt: t.createdAt.toISOString(),
    completedAt: t.completedAt?.toISOString() ?? null,
    completedByName: t.completedByName,
    escalatedAt: t.escalatedAt?.toISOString() ?? null,
  };
}

/** How often every company's rule tasks and escalations are brought up to date, outside tests. */
const SWEEP_EVERY_MS = 5 * 60_000;

/** Office tasks and the rules that create them (docs/PLAN.md 9c, 9d). */
@Injectable()
export class TasksService implements OnModuleInit, OnModuleDestroy {
  private sweepTimer: NodeJS.Timeout | null = null;

  private lastSync = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /* ---------- Tasks ---------- */

  /**
   * Rule tasks and escalations also run on a timer, so an overdue task moves up to its manager
   * even when nobody has the task list open (decision 0029).
   */
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.sweepTimer = setInterval(() => {
      this.sweep().catch((error) => console.error('Task sweep failed', error));
    }, SWEEP_EVERY_MS);
    this.sweepTimer.unref();
  }

  onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  async sweep() {
    const tenants = await this.prisma.tenant.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    for (const t of tenants) {
      await this.sync(t.id, true);
      await this.queueDigests(t.id);
    }
  }

  async list(user: CurrentUserContext, view: 'mine' | 'all' | 'done'): Promise<TaskDto[]> {
    await this.sync(user.tenantId);
    const visible = await this.visibleWhere(user, view === 'all' ? 'all' : 'mine');
    const rows = await this.prisma.task.findMany({
      where: { ...visible, status: view === 'done' ? { in: ['DONE', 'CANCELLED'] } : 'OPEN' },
      include: taskInclude,
      orderBy:
        view === 'done'
          ? [{ completedAt: 'desc' }]
          : [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 500,
    });
    const now = new Date();
    return rows.map((t) => toTaskDto(t, now));
  }

  /** Counts and the most urgent few, for the dashboard. */
  async summary(user: CurrentUserContext) {
    await this.sync(user.tenantId);
    const now = new Date();
    const visible = await this.visibleWhere(user, 'mine');
    const [counts, top] = await Promise.all([
      this.counts(user, now),
      this.prisma.task.findMany({
        where: { ...visible, status: 'OPEN' },
        include: taskInclude,
        orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }],
        take: 6,
      }),
    ]);
    return { ...counts, top: top.map((t) => toTaskDto(t, now)) };
  }

  /** A person's open tasks: all, overdue, and due by the end of today (India time). */
  private async counts(user: CurrentUserContext, now: Date) {
    const visible = await this.visibleWhere(user, 'mine');
    const endOfDay = new Date(`${istDay(now)}T23:59:59.999+05:30`);
    const open = { ...visible, status: 'OPEN' as const };
    const [count, overdue, dueToday] = await Promise.all([
      this.prisma.task.count({ where: open }),
      this.prisma.task.count({ where: { ...open, dueAt: { lt: now } } }),
      this.prisma.task.count({ where: { ...open, dueAt: { gte: now, lte: endOfDay } } }),
    ]);
    return { open: count, overdue, dueToday };
  }

  /**
   * The morning task digest (decision 0034): once a day, from the company's chosen hour until
   * noon, each active office user with a mobile on their login and at least one open task gets
   * their counts by message. Once only per person per day, even with several servers.
   */
  async queueDigests(tenantId: string, now = new Date()): Promise<number> {
    const settings = await this.notifications.getSettings(tenantId);
    const { enabled, hour } = settings.staffDigest;
    const hourNow = Number(
      now.toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }),
    );
    if (!enabled || hourNow < hour || hourNow >= 12) return 0;
    const day = istDay(now);
    const users = await this.prisma.user.findMany({
      where: {
        tenantId,
        isActive: true,
        phone: { not: null },
        roles: { hasSome: [...ADMIN_PANEL_ROLES] },
      },
    });
    const link = this.env.PUBLIC_WEB_URL
      ? `${this.env.PUBLIC_WEB_URL.replace(/\/$/, '')}/admin/tasks`
      : null;
    let queued = 0;
    for (const u of users) {
      const mobile = indianMobile(u.phone);
      if (!mobile) continue;
      const access = await this.access.resolve(u);
      const counts = await this.counts({ userId: u.id, tenantId, roles: u.roles, ...access }, now);
      if (!counts.open) continue;
      const sent = await this.notifications.queueStaff({
        tenantId,
        userId: u.id,
        mobile,
        event: 'TASK_DIGEST',
        language: settings.language,
        body: staffDigestText(settings.language, { name: u.name, ...counts, link }),
        dedupeKey: `task-digest:${u.id}:${day}`,
      });
      if (sent) queued++;
    }
    return queued;
  }

  async create(user: CurrentUserContext, input: TaskInput): Promise<TaskDto> {
    const data = await this.taskData(user, input);
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true },
    });
    const created = await this.prisma.task.create({
      data: {
        ...data,
        tenantId: user.tenantId,
        createdById: user.userId,
        createdByName: me?.name ?? null,
      },
      include: taskInclude,
    });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'task.created',
      entityType: 'Task',
      entityId: created.id,
      data: toJson({ title: created.title, dueAt: created.dueAt, repeat: created.repeat }),
    });
    return toTaskDto(created);
  }

  async update(user: CurrentUserContext, id: string, input: TaskInput): Promise<TaskDto> {
    const before = await this.findVisible(user, id);
    if (before.ruleId) throw new BadRequestException('Tasks from rules change with their rule');
    const data = await this.taskData(user, input);
    const updated = await this.prisma.task.update({ where: { id }, data, include: taskInclude });
    return toTaskDto(updated);
  }

  /** Marks a task done; a repeating task gets its next one. */
  async complete(user: CurrentUserContext, id: string): Promise<TaskDto> {
    return this.prisma.$transaction(async (tx) => {
      const task = await this.findVisible(user, id, tx);
      if (task.status !== 'OPEN') throw new BadRequestException('This task is already closed');
      const me = await tx.user.findUnique({ where: { id: user.userId }, select: { name: true } });
      const done = await tx.task.update({
        where: { id },
        data: { status: 'DONE', completedAt: new Date(), completedByName: me?.name ?? null },
        include: taskInclude,
      });
      const next = nextDue(task.repeat, task.dueAt ?? new Date());
      if (next) {
        const {
          id: _id,
          createdAt: _c,
          completedAt: _d,
          completedByName: _n,
          status: _s,
          ...copy
        } = task;
        await tx.task.create({ data: { ...copy, dueAt: next } });
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'task.completed',
          entityType: 'Task',
          entityId: id,
          data: toJson({ title: task.title }),
        },
        tx,
      );
      return toTaskDto(done);
    });
  }

  async cancel(user: CurrentUserContext, id: string): Promise<void> {
    const task = await this.findVisible(user, id);
    if (task.status !== 'OPEN') throw new BadRequestException('This task is already closed');
    if (task.ruleId) {
      throw new BadRequestException('Tasks from rules close by themselves once the work is done');
    }
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true },
    });
    await this.prisma.task.update({
      where: { id },
      data: { status: 'CANCELLED', completedAt: new Date(), completedByName: me?.name ?? null },
    });
  }

  /** Who a task is for: tasks:FULL sees all; others their own, their role's and unassigned ones. */
  private async visibleWhere(
    user: CurrentUserContext,
    scope: 'mine' | 'all',
  ): Promise<Prisma.TaskWhereInput> {
    const branch: Prisma.TaskWhereInput = user.branchIds.length
      ? { OR: [{ branchId: null }, { branchId: { in: user.branchIds } }] }
      : {};
    if (scope === 'all' && can(user.permissions, 'tasks', 'FULL')) {
      return { tenantId: user.tenantId, ...branch };
    }
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { accessRoleId: true },
    });
    return {
      tenantId: user.tenantId,
      AND: [
        branch,
        {
          OR: [
            { assigneeUserId: user.userId },
            ...(me?.accessRoleId
              ? [{ assigneeRoleId: me.accessRoleId, assigneeUserId: null }]
              : []),
            { assigneeRoleId: null, assigneeUserId: null },
          ],
        },
      ],
    };
  }

  private async findVisible(
    user: CurrentUserContext,
    id: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const visible = await this.visibleWhere(user, 'all');
    const task = await db.task.findFirst({ where: { ...visible, id } });
    if (!task) throw new NotFoundException('Task not found');
    // Assigned to someone else: only those who can manage tasks may change it.
    if (
      task.assigneeUserId &&
      task.assigneeUserId !== user.userId &&
      !can(user.permissions, 'tasks', 'EDIT')
    ) {
      throw new ForbiddenException('This task is assigned to someone else');
    }
    return task;
  }

  private async taskData(user: CurrentUserContext, input: TaskInput) {
    await this.assertAssignee(user.tenantId, input.assigneeRoleId, input.assigneeUserId);
    if (input.branchId && user.branchIds.length && !user.branchIds.includes(input.branchId)) {
      throw new ForbiddenException("You don't have access to this branch");
    }
    let linkLabel: string | null = null;
    if (input.linkType && input.linkId)
      linkLabel = await this.linkLabel(user.tenantId, input.linkType, input.linkId);
    return {
      title: input.title,
      notes: input.notes ?? null,
      assigneeRoleId: input.assigneeRoleId ?? null,
      assigneeUserId: input.assigneeUserId ?? null,
      branchId: input.branchId ?? null,
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      priority: input.priority,
      repeat: input.repeat,
      linkType: input.linkType && input.linkId ? input.linkType : null,
      linkId: input.linkType && input.linkId ? input.linkId : null,
      linkLabel,
    };
  }

  private async linkLabel(tenantId: string, type: TaskLinkType, id: string): Promise<string> {
    const where = { id, tenantId };
    const found =
      type === 'BILTY'
        ? (await this.prisma.bilty.findFirst({ where, select: { number: true } }))?.number
        : type === 'LOAD'
          ? (await this.prisma.load.findFirst({ where, select: { number: true } }))?.number
          : type === 'PARTY'
            ? (await this.prisma.party.findFirst({ where, select: { name: true } }))?.name
            : type === 'DISPATCH'
              ? (await this.prisma.hubDispatch.findFirst({ where, select: { number: true } }))
                  ?.number
              : (await this.prisma.agent.findFirst({ where, select: { name: true } }))?.name;
    if (!found) throw new NotFoundException('The linked record was not found');
    return found;
  }

  private async assertAssignee(tenantId: string, roleId?: string | null, userId?: string | null) {
    if (roleId && !(await this.prisma.accessRole.findFirst({ where: { id: roleId, tenantId } }))) {
      throw new NotFoundException('Role not found');
    }
    if (
      userId &&
      !(await this.prisma.user.findFirst({ where: { id: userId, tenantId, isActive: true } }))
    ) {
      throw new NotFoundException('User not found');
    }
  }

  /** Roles and active office staff a task can be assigned to. */
  async assignees(tenantId: string) {
    await this.access.ensureBuiltIns(tenantId);
    const [roles, users] = await Promise.all([
      this.prisma.accessRole.findMany({
        where: { tenantId, kind: 'STAFF' },
        select: { id: true, name: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.user.findMany({
        where: {
          tenantId,
          isActive: true,
          NOT: { roles: { hasSome: ['AGENT', 'WAREHOUSE_STAFF'] } },
        },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return { roles, users };
  }

  /* ---------- Rules ---------- */

  async listRules(tenantId: string): Promise<TaskRuleDto[]> {
    await this.ensureDefaultRules(tenantId);
    const rules = await this.prisma.taskRule.findMany({
      where: { tenantId },
      include: ruleInclude,
      orderBy: { createdAt: 'asc' },
    });
    return this.ruleDtos(rules);
  }

  async createRule(user: CurrentUserContext, input: TaskRuleInput): Promise<TaskRuleDto> {
    await this.assertAssignee(user.tenantId, input.assigneeRoleId, input.assigneeUserId);
    await this.assertAssignee(user.tenantId, input.escalateToRoleId, input.escalateToUserId);
    const rule = await this.prisma.taskRule.create({
      data: { tenantId: user.tenantId, ...this.ruleData(input) },
      include: ruleInclude,
    });
    await this.auditRule(user, 'task_rule.created', rule.id, input);
    this.lastSync.delete(user.tenantId);
    return (await this.ruleDtos([rule]))[0] as TaskRuleDto;
  }

  async updateRule(
    user: CurrentUserContext,
    id: string,
    input: TaskRuleInput,
  ): Promise<TaskRuleDto> {
    const before = await this.prisma.taskRule.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!before) throw new NotFoundException('Rule not found');
    await this.assertAssignee(user.tenantId, input.assigneeRoleId, input.assigneeUserId);
    await this.assertAssignee(user.tenantId, input.escalateToRoleId, input.escalateToUserId);
    const rule = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.taskRule.update({
        where: { id },
        data: this.ruleData(input),
        include: ruleInclude,
      });
      // Open tasks follow the rule's new assignee; switching the rule off withdraws them.
      if (!input.enabled) {
        await tx.task.updateMany({
          where: { ruleId: id, status: 'OPEN' },
          data: {
            status: 'CANCELLED',
            completedAt: new Date(),
            completedByName: 'Rule switched off',
          },
        });
      } else {
        // Escalated tasks stay with whoever they were escalated to.
        await tx.task.updateMany({
          where: { ruleId: id, status: 'OPEN', escalatedAt: null },
          data: {
            assigneeRoleId: input.assigneeRoleId ?? null,
            assigneeUserId: input.assigneeUserId ?? null,
            priority: input.priority,
          },
        });
      }
      return updated;
    });
    await this.auditRule(user, 'task_rule.updated', id, input);
    this.lastSync.delete(user.tenantId);
    return (await this.ruleDtos([rule]))[0] as TaskRuleDto;
  }

  async deleteRule(user: CurrentUserContext, id: string): Promise<void> {
    const rule = await this.prisma.taskRule.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!rule) throw new NotFoundException('Rule not found');
    if (rule.builtInKey)
      throw new BadRequestException('Standard rules can be switched off but not deleted');
    await this.prisma.$transaction([
      this.prisma.task.updateMany({
        where: { ruleId: id, status: 'OPEN' },
        data: { status: 'CANCELLED', completedAt: new Date(), completedByName: 'Rule deleted' },
      }),
      this.prisma.taskRule.delete({ where: { id } }),
    ]);
    await this.auditRule(user, 'task_rule.deleted', id, { name: rule.name });
  }

  private ruleData(input: TaskRuleInput) {
    return {
      name: input.name,
      enabled: input.enabled,
      trigger: input.trigger,
      conditions: input.conditions,
      assigneeRoleId: input.assigneeRoleId ?? null,
      assigneeUserId: input.assigneeUserId ?? null,
      dueInHours: input.dueInHours,
      priority: input.priority,
      titleTemplate: input.titleTemplate ?? null,
      escalateAfterHours: input.escalateAfterHours ?? null,
      escalateToRoleId: input.escalateAfterHours ? (input.escalateToRoleId ?? null) : null,
      escalateToUserId: input.escalateAfterHours ? (input.escalateToUserId ?? null) : null,
    };
  }

  /** Rules as shown, with the names of who overdue tasks go to. */
  private async ruleDtos(rules: RuleRow[]): Promise<TaskRuleDto[]> {
    const roleIds = rules.map((r) => r.escalateToRoleId).filter((x): x is string => !!x);
    const userIds = rules.map((r) => r.escalateToUserId).filter((x): x is string => !!x);
    const [roles, users] = await Promise.all([
      roleIds.length
        ? this.prisma.accessRole.findMany({
            where: { id: { in: roleIds } },
            select: { id: true, name: true },
          })
        : [],
      userIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true },
          })
        : [],
    ]);
    return rules.map((r) => ({
      ...this.ruleDto(r),
      escalateToRole: roles.find((x) => x.id === r.escalateToRoleId) ?? null,
      escalateToUser: users.find((x) => x.id === r.escalateToUserId) ?? null,
    }));
  }

  private ruleDto(r: RuleRow): Omit<TaskRuleDto, 'escalateToRole' | 'escalateToUser'> {
    return {
      id: r.id,
      name: r.name,
      enabled: r.enabled,
      trigger: r.trigger as TaskTrigger,
      conditions: ruleConditionsSchema.parse(r.conditions ?? {}),
      assigneeRoleId: r.assigneeRoleId,
      assigneeUserId: r.assigneeUserId,
      dueInHours: r.dueInHours,
      priority: r.priority,
      titleTemplate: r.titleTemplate ?? undefined,
      escalateAfterHours: r.escalateAfterHours ?? undefined,
      escalateToRoleId: r.escalateToRoleId,
      escalateToUserId: r.escalateToUserId,
      assigneeRole: r.assigneeRole,
      assigneeUser: r.assigneeUser,
      openTasks: r._count.tasks,
      createdAt: r.createdAt.toISOString(),
    };
  }

  private async auditRule(user: CurrentUserContext, action: string, id: string, data: unknown) {
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action,
      entityType: 'TaskRule',
      entityId: id,
      data: toJson(data),
    });
  }

  /** Creates the standard rules for a company the first time tasks are used. */
  async ensureDefaultRules(tenantId: string) {
    const existing = await this.prisma.taskRule.findMany({
      where: { tenantId, builtInKey: { not: null } },
      select: { builtInKey: true },
    });
    const missing = DEFAULT_TASK_RULES.filter(
      (d) => !existing.some((e) => e.builtInKey === d.trigger),
    );
    if (!missing.length) return;
    const roles = await this.access.ensureBuiltIns(tenantId);
    await this.prisma.taskRule.createMany({
      data: missing.map(({ assignToBuiltInRole, ...d }) => ({
        tenantId,
        name: d.name,
        enabled: d.enabled,
        trigger: d.trigger,
        conditions: d.conditions,
        dueInHours: d.dueInHours,
        priority: d.priority,
        assigneeRoleId: roles.find((r) => r.builtInKey === assignToBuiltInRole)?.id ?? null,
        builtInKey: d.trigger,
      })),
      skipDuplicates: true,
    });
  }

  /* ---------- Keeping rule tasks in step with the data ---------- */

  /**
   * Opens a task for every record a rule matches and closes tasks whose record no longer
   * matches. Runs when tasks are looked at, at most once a minute per company.
   */
  async sync(tenantId: string, force = false) {
    const last = this.lastSync.get(tenantId) ?? 0;
    if (!force && Date.now() - last < SYNC_EVERY_MS) return;
    this.lastSync.set(tenantId, Date.now());
    await this.ensureDefaultRules(tenantId);
    const rules = await this.prisma.taskRule.findMany({ where: { tenantId, enabled: true } });
    for (const rule of rules) await this.syncRule(tenantId, rule);
  }

  private async syncRule(tenantId: string, rule: TaskRule) {
    const trigger = TASK_TRIGGERS[rule.trigger as TaskTrigger];
    if (!trigger) return;
    const conditions = ruleConditionsSchema.parse(rule.conditions ?? {});
    const matches = (await this.candidates(tenantId, rule.trigger as TaskTrigger)).filter((c) =>
      this.meets(c, conditions),
    );
    const open = await this.prisma.task.findMany({ where: { ruleId: rule.id, status: 'OPEN' } });
    const openIds = new Set(open.map((t) => t.linkId));
    const matchIds = new Set(matches.map((m) => m.linkId));
    const now = new Date();
    const fresh = matches.filter((m) => !openIds.has(m.linkId));
    if (fresh.length) {
      await this.prisma.task.createMany({
        data: fresh.map((m) => ({
          tenantId,
          branchId: m.branchId,
          title: taskTitle(rule.titleTemplate || trigger.title, m.label),
          priority: rule.priority,
          dueAt: new Date(now.getTime() + rule.dueInHours * 3_600_000),
          assigneeRoleId: rule.assigneeRoleId,
          assigneeUserId: rule.assigneeUserId,
          linkType: m.linkType,
          linkId: m.linkId,
          linkLabel: m.label,
          ruleId: rule.id,
          createdByName: 'Railivo',
        })),
      });
    }
    const resolved = open.filter((t) => !t.linkId || !matchIds.has(t.linkId)).map((t) => t.id);
    if (resolved.length) {
      await this.prisma.task.updateMany({
        where: { id: { in: resolved } },
        data: { status: 'DONE', completedAt: now, completedByName: 'Railivo (work done)' },
      });
    }
    await this.escalate(tenantId, rule, now);
  }

  /**
   * A rule task still open escalateAfterHours past its due time moves to the rule's escalation
   * role or person at high priority, once, and the move is audited (decision 0029).
   */
  private async escalate(tenantId: string, rule: TaskRule, now: Date) {
    if (!rule.escalateAfterHours || (!rule.escalateToRoleId && !rule.escalateToUserId)) return;
    const late = await this.prisma.task.findMany({
      where: {
        ruleId: rule.id,
        status: 'OPEN',
        escalatedAt: null,
        dueAt: { lt: new Date(now.getTime() - rule.escalateAfterHours * 3_600_000) },
      },
      select: { id: true, title: true, assigneeRoleId: true, assigneeUserId: true },
    });
    for (const t of late) {
      // Only one escalation per task, even if two sweeps overlap.
      const { count } = await this.prisma.task.updateMany({
        where: { id: t.id, escalatedAt: null },
        data: {
          escalatedAt: now,
          priority: 'HIGH',
          assigneeRoleId: rule.escalateToRoleId,
          assigneeUserId: rule.escalateToUserId,
        },
      });
      if (count !== 1) continue;
      await this.audit.record({
        tenantId,
        action: 'task.escalated',
        entityType: 'Task',
        entityId: t.id,
        data: {
          title: t.title,
          rule: rule.name,
          from: { roleId: t.assigneeRoleId, userId: t.assigneeUserId },
          to: { roleId: rule.escalateToRoleId, userId: rule.escalateToUserId },
        },
      });
    }
  }

  private meets(c: Candidate, cond: RuleConditions): boolean {
    if (Date.now() - c.since.getTime() < cond.minAgeHours * 3_600_000) return false;
    if (cond.branchIds.length && (!c.branchId || !cond.branchIds.includes(c.branchId)))
      return false;
    if (cond.modes.length && (!c.mode || !cond.modes.includes(c.mode as never))) return false;
    if (
      cond.paymentTypes.length &&
      (!c.paymentType || !cond.paymentTypes.includes(c.paymentType as never))
    ) {
      return false;
    }
    if (cond.minAmountPaise && (c.amountPaise ?? 0) < cond.minAmountPaise) return false;
    return true;
  }

  /** The records a trigger currently matches. */
  private async candidates(tenantId: string, trigger: TaskTrigger): Promise<Candidate[]> {
    const take = 500;
    const bilty = (
      b: { id: string; number: string; branchId: string; mode: string; paymentType: string },
      since: Date,
      amountPaise?: number,
    ): Candidate => ({
      linkType: 'BILTY',
      linkId: b.id,
      label: b.number,
      branchId: b.branchId,
      since,
      mode: b.mode,
      paymentType: b.paymentType,
      amountPaise,
    });
    const load = (l: { id: string; number: string; branchId: string }, since: Date): Candidate => ({
      linkType: 'LOAD',
      linkId: l.id,
      label: l.number,
      branchId: l.branchId,
      since,
    });
    switch (trigger) {
      case 'LOAD_NEEDS_TRAIN': {
        const rows = await this.prisma.load.findMany({
          where: { tenantId, status: 'LOADED', trainNumber: null },
          take,
        });
        return rows.map((l) => load(l, l.loadedAt ?? l.updatedAt));
      }
      case 'LOAD_STILL_OPEN': {
        const rows = await this.prisma.load.findMany({ where: { tenantId, status: 'OPEN' }, take });
        return rows.map((l) => load(l, l.createdAt));
      }
      case 'LOAD_WITHOUT_MR': {
        const rows = await this.prisma.load.findMany({
          where: {
            tenantId,
            status: { in: ['IN_TRANSIT', 'ARRIVED'] },
            mrAmountPaise: null,
            bookingType: 'LEASE',
          },
          take,
        });
        return rows.map((l) => load(l, l.departedAt ?? l.updatedAt));
      }
      case 'EWAY_UPDATE_PENDING': {
        const rows = await this.prisma.bilty.findMany({
          where: {
            tenantId,
            status: { in: [...MOVING] },
            ewayBillNumber: { not: null },
            ewayUpdatedAt: null,
          },
          take,
        });
        return rows.map((b) => bilty(b, b.updatedAt));
      }
      case 'WAITING_FOR_LOAD': {
        const rows = await this.prisma.bilty.findMany({
          // Bilties sent to a hub are followed by HUB_NOT_RECEIVED and HUB_NOT_LOADED instead.
          where: {
            tenantId,
            mode: 'RAIL',
            status: 'LR_GENERATED',
            loadId: null,
            hubDispatchId: null,
          },
          take,
        });
        return rows.map((b) => bilty(b, b.createdAt));
      }
      case 'ARRIVED_NOT_RECEIVED': {
        const rows = await this.prisma.bilty.findMany({
          where: { tenantId, status: 'ARRIVED_AT_DESTINATION' },
          take,
        });
        return rows.map((b) => bilty(b, b.updatedAt));
      }
      case 'DELIVERY_PENDING': {
        const rows = await this.prisma.bilty.findMany({
          where: { tenantId, status: { in: [...AT_DESTINATION_STATUSES] } },
          take,
        });
        return rows.map((b) => bilty(b, b.updatedAt));
      }
      case 'BILTY_ON_HOLD': {
        // Decision 0054. Holds for a price approval have their own rule (APPROVAL_WAITING).
        const waiting = await this.prisma.approvalRequest.findMany({
          where: { tenantId, status: 'PENDING', entityType: 'BILTY' },
          select: { entityId: true },
        });
        const rows = await this.prisma.bilty.findMany({
          where: {
            tenantId,
            status: 'ON_HOLD',
            id: { notIn: waiting.map((w) => w.entityId) },
          },
          take,
        });
        return rows.map((b) => bilty(b, b.updatedAt));
      }
      case 'BILTY_RETURNING': {
        const rows = await this.prisma.bilty.findMany({
          where: { tenantId, status: 'RETURN_TO_ORIGIN' },
          take,
        });
        return rows.map((b) => bilty(b, b.updatedAt));
      }
      case 'TO_PAY_DUE_AFTER_DELIVERY': {
        const rows = await this.prisma.bilty.findMany({
          where: {
            tenantId,
            status: 'DELIVERED',
            paymentType: 'TO_PAY',
            collectedPaise: { lt: this.prisma.bilty.fields.balancePaise },
          },
          take,
        });
        return rows.map((b) =>
          bilty(b, b.deliveredAt ?? b.updatedAt, b.balancePaise - b.collectedPaise),
        );
      }
      case 'TBB_OVERDUE': {
        const rows = await this.prisma.bilty.findMany({
          where: {
            tenantId,
            paymentType: 'TBB',
            status: { not: 'CANCELLED' },
            collectedPaise: { lt: this.prisma.bilty.fields.balancePaise },
          },
          take,
        });
        return rows.map((b) => bilty(b, b.biltyDate, b.balancePaise - b.collectedPaise));
      }
      case 'EWAY_MISSING': {
        const profile = await this.prisma.companyProfile.findUnique({ where: { tenantId } });
        const rows = await this.prisma.bilty.findMany({
          where: {
            tenantId,
            ewayBillNumber: null,
            declaredValuePaise: { gte: BigInt(profile?.ewayBillThresholdPaise ?? 5_000_000) },
            status: { notIn: ['CANCELLED', 'DELIVERED'] },
          },
          take,
        });
        return rows.map((b) => bilty(b, b.createdAt));
      }
      case 'HUB_NOT_RECEIVED': {
        const rows = await this.prisma.hubDispatch.findMany({
          where: { tenantId, status: 'SENT' },
          take,
        });
        return rows.map((d) => ({
          linkType: 'DISPATCH' as const,
          linkId: d.id,
          label: d.number,
          branchId: d.branchId,
          since: d.createdAt,
        }));
      }
      case 'HUB_NOT_LOADED': {
        const items = await this.prisma.hubDispatchItem.findMany({
          where: {
            receivedAt: { not: null },
            dispatch: { tenantId, status: 'RECEIVED' },
            bilty: { loadId: null, status: 'LR_GENERATED' },
          },
          include: { bilty: true },
          take,
        });
        return items.map((i) => bilty(i.bilty, i.receivedAt ?? i.createdAt));
      }
      case 'LOADING_CHARGES_PENDING': {
        const groups = await this.prisma.loadingCharge.groupBy({
          by: ['agentId'],
          where: { tenantId, status: 'PENDING' },
          _sum: { amountPaise: true },
          _min: { createdAt: true },
        });
        const agents = await this.prisma.agent.findMany({
          where: { id: { in: groups.map((g) => g.agentId) } },
          select: { id: true, name: true },
        });
        return groups.map((g) => ({
          linkType: 'LOADING_AGENT' as const,
          linkId: g.agentId,
          label: agents.find((a) => a.id === g.agentId)?.name ?? 'agent',
          branchId: null,
          since: g._min.createdAt ?? new Date(),
          amountPaise: g._sum.amountPaise ?? 0,
        }));
      }
      case 'APPROVAL_WAITING': {
        // A held bilty waiting for a manager (decision 0031); the task closes once decided.
        const requests = await this.prisma.approvalRequest.findMany({
          where: { tenantId, status: 'PENDING', entityType: 'BILTY' },
          orderBy: { createdAt: 'asc' },
          take,
        });
        const rows = await this.prisma.bilty.findMany({
          where: { tenantId, id: { in: requests.map((r) => r.entityId) } },
        });
        return requests.flatMap((r) => {
          const b = rows.find((x) => x.id === r.entityId);
          return b ? [bilty(b, r.createdAt, b.freightPaise)] : [];
        });
      }
      case 'REQUIREMENT_NOT_ANSWERED': {
        // Given to a leaseholder or agent who hasn't accepted or given it back (0042, 0044).
        const rows = await this.prisma.requirement.findMany({
          where: {
            tenantId,
            status: 'ASSIGNED',
            assigneeType: { in: ['LEASEHOLDER', 'AGENT'] },
            assigneeResponse: null,
          },
          take,
        });
        return rows.map((r) => ({
          linkType: 'REQUIREMENT' as const,
          linkId: r.id,
          label: r.number,
          branchId: r.branchId,
          since: r.assignedAt ?? r.updatedAt,
          mode: r.mode,
        }));
      }
      case 'REQUIREMENT_WAITING':
      case 'REQUIREMENT_NOT_BOOKED': {
        // Decision 0036: new ones wait for someone to take them; assigned ones for a bilty.
        const waiting = trigger === 'REQUIREMENT_WAITING';
        const rows = await this.prisma.requirement.findMany({
          where: { tenantId, status: waiting ? 'NEW' : 'ASSIGNED' },
          take,
        });
        return rows.map((r) => ({
          linkType: 'REQUIREMENT' as const,
          linkId: r.id,
          label: r.number,
          branchId: r.branchId,
          since: waiting ? r.updatedAt : (r.assignedAt ?? r.updatedAt),
          mode: r.mode,
        }));
      }
      case 'CLAIM_OPEN': {
        // Decision 0051: open or being looked into, until settled or rejected.
        const rows = await this.prisma.claim.findMany({
          where: { tenantId, status: { in: ['OPEN', 'INVESTIGATING'] } },
          include: { bilty: { select: { branchId: true } } },
          take,
        });
        return rows.map((c) => ({
          linkType: 'CLAIM' as const,
          linkId: c.id,
          label: c.number,
          branchId: c.bilty.branchId,
          since: c.createdAt,
          amountPaise: c.claimedPaise ?? 0,
        }));
      }
      case 'WALLET_BELOW_ZERO': {
        // Decision 0071: a customer spending on credit, until money is added.
        const rows = await this.prisma.wallet.findMany({
          where: { tenantId, holder: 'PARTY', balancePaise: { lt: 0 } },
          take,
        });
        const parties = await this.prisma.party.findMany({
          where: { tenantId, id: { in: rows.map((w) => w.partyId as string) } },
          select: { id: true, name: true },
        });
        return rows.map((w) => ({
          linkType: 'PARTY_WALLET' as const,
          linkId: w.partyId as string,
          label: parties.find((p) => p.id === w.partyId)?.name ?? 'customer',
          branchId: null,
          since: w.updatedAt,
          amountPaise: -w.balancePaise,
        }));
      }
      case 'AGENT_OVER_LIMIT': {
        // Decision 0071: no room left under the agent's To Pay credit limit (decision 0069).
        const wallets = await this.prisma.wallet.findMany({
          where: { tenantId, holder: 'AGENT', creditLimitPaise: { not: null } },
          take,
        });
        const ids = wallets.map((w) => w.agentId as string);
        const [held, agents] = await Promise.all([
          this.prisma.collection.groupBy({
            by: ['agentId'],
            where: { tenantId, agentId: { in: ids }, collectedBy: 'AGENT', cancelledAt: null },
            _sum: { agentDuePaise: true, remittedPaise: true },
          }),
          this.prisma.agent.findMany({
            where: { tenantId, id: { in: ids } },
            select: { id: true, name: true },
          }),
        ]);
        return wallets.flatMap((w) => {
          const g = held.find((h) => h.agentId === w.agentId);
          const holding = Math.max(0, (g?._sum.agentDuePaise ?? 0) - (g?._sum.remittedPaise ?? 0));
          const room = agentRoom(w.balancePaise, w.creditLimitPaise, holding);
          if (room === null || room > 0 || holding === 0) return [];
          return [
            {
              linkType: 'AGENT_WALLET' as const,
              linkId: w.agentId as string,
              label: agents.find((a) => a.id === w.agentId)?.name ?? 'agent',
              branchId: null,
              since: w.updatedAt,
              amountPaise: holding,
            },
          ];
        });
      }
      case 'AGENT_REMITTANCE_OVERDUE': {
        const groups = await this.prisma.collection.groupBy({
          by: ['agentId'],
          where: {
            tenantId,
            collectedBy: 'AGENT',
            cancelledAt: null,
            remittedPaise: { lt: this.prisma.collection.fields.agentDuePaise },
          },
          _sum: { agentDuePaise: true, remittedPaise: true },
          _min: { receivedOn: true },
        });
        const agents = await this.prisma.agent.findMany({
          where: { id: { in: groups.map((g) => g.agentId).filter((v): v is string => !!v) } },
          select: { id: true, name: true },
        });
        return groups
          .filter((g) => g.agentId)
          .map((g) => ({
            linkType: 'AGENT' as const,
            linkId: g.agentId as string,
            label: agents.find((a) => a.id === g.agentId)?.name ?? 'agent',
            branchId: null,
            since: g._min.receivedOn ?? new Date(),
            amountPaise: (g._sum.agentDuePaise ?? 0) - (g._sum.remittedPaise ?? 0),
          }));
      }
    }
  }
}
