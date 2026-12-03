import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  accountRoleFor,
  areasAbove,
  can,
  effectivePermissions,
  FULL_ACCESS,
  PERMISSION_AREAS,
  type PermissionOverrides,
  type Role,
  type UserCreateInput,
  type UserDto,
  type UserUpdateInput,
} from '@railivo/shared';
import {
  AccessService,
  isSuperAdmin,
  rolePermissions,
  userOverrides,
} from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import type { Prisma } from '../generated/prisma/client';
import { rethrowUnique } from '../masters/mappers';
import { PlansService } from '../platform/plans.service';
import { PrismaService } from '../prisma/prisma.service';

const userInclude = {
  agent: { select: { id: true, name: true } },
  accessRole: true,
} satisfies Prisma.UserInclude;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;
type Db = Prisma.TransactionClient;

function permissionsOf(u: UserRow) {
  return isSuperAdmin(u)
    ? FULL_ACCESS
    : effectivePermissions(rolePermissions(u.accessRole), userOverrides(u));
}

function toUserDto(u: UserRow): UserDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    superAdmin: isSuperAdmin(u),
    accessRole: u.accessRole
      ? { id: u.accessRole.id, name: u.accessRole.name, kind: u.accessRole.kind }
      : null,
    permissionOverrides: userOverrides(u),
    permissions: permissionsOf(u),
    branchIds: u.branchIds,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    twoStepEnabled: Boolean(u.totpEnabledAt),
    agent: u.agent,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

/** What the audit log records about a user (never the password). */
function snapshot(u: UserRow) {
  return {
    name: u.name,
    email: u.email,
    phone: u.phone,
    roles: u.roles,
    accessRole: u.accessRole?.name ?? null,
    permissionOverrides: userOverrides(u),
    branchIds: u.branchIds,
    isActive: u.isActive,
    agentId: u.agentId,
  };
}

function sameSet(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function sameOverrides(a: PermissionOverrides, b: PermissionOverrides) {
  return PERMISSION_AREAS.every((area) => a[area] === b[area]);
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly plans: PlansService,
  ) {}

  async list(tenantId: string): Promise<UserDto[]> {
    await this.access.ensureBuiltIns(tenantId);
    const users = await this.prisma.user.findMany({
      where: { tenantId },
      include: userInclude,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return users.map(toUserDto);
  }

  async get(tenantId: string, id: string): Promise<UserDto> {
    await this.access.ensureBuiltIns(tenantId);
    return toUserDto(await this.findInTenant(this.prisma, tenantId, id));
  }

  async create(actor: CurrentUserContext, input: UserCreateInput): Promise<UserDto> {
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        // The company's plan may limit how many logins it has (decision 0072).
        await this.plans.assertCanAdd(tx, actor.tenantId, 'users');
        const fields = await this.accessFields(tx, actor, input);
        const created = await tx.user.create({
          data: {
            tenantId: actor.tenantId,
            name: input.name,
            email: input.email,
            phone: input.phone ?? null,
            ...fields,
            passwordHash: await hashPassword(input.password),
            mustChangePassword: true,
          },
          include: userInclude,
        });
        await this.audit.record(
          {
            tenantId: actor.tenantId,
            actorUserId: actor.userId,
            action: 'user.created',
            entityType: 'User',
            entityId: created.id,
            data: toJson(snapshot(created)),
          },
          tx,
        );
        return created;
      });
      return toUserDto(user);
    } catch (error) {
      rethrowUnique(error, 'Someone with this email or phone number already has an account');
    }
  }

  async update(actor: CurrentUserContext, id: string, input: UserUpdateInput): Promise<UserDto> {
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const before = await this.findInTenant(tx, actor.tenantId, id);
        this.assertCanManage(actor, before);
        const fields = await this.accessFields(tx, actor, input, before);

        const accessChanged =
          before.isActive !== input.isActive ||
          before.agentId !== fields.agentId ||
          before.accessRoleId !== fields.accessRoleId ||
          !sameSet(before.roles, fields.roles) ||
          !sameSet(before.branchIds, fields.branchIds) ||
          !sameOverrides(userOverrides(before), fields.permissionOverrides);

        if (id === actor.userId) {
          if (!input.isActive) {
            throw new BadRequestException("You can't deactivate your own account");
          }
          if (accessChanged) throw new BadRequestException("You can't change your own access");
        }
        const losesSuperAdmin =
          isSuperAdmin(before) && before.isActive && (!input.superAdmin || !input.isActive);
        if (losesSuperAdmin) {
          const others = await tx.user.count({
            where: {
              tenantId: actor.tenantId,
              id: { not: id },
              isActive: true,
              roles: { has: 'SUPER_ADMIN' },
            },
          });
          if (others === 0) {
            throw new BadRequestException('There must always be an active super admin');
          }
        }

        const updated = await tx.user.update({
          where: { id },
          data: {
            name: input.name,
            email: input.email,
            phone: input.phone ?? null,
            ...fields,
            isActive: input.isActive,
          },
          include: userInclude,
        });

        // New access takes effect at once: end existing logins.
        if (accessChanged) await this.endSessions(tx, id);

        await this.audit.record(
          {
            tenantId: actor.tenantId,
            actorUserId: actor.userId,
            action: 'user.updated',
            entityType: 'User',
            entityId: id,
            data: toJson({
              before: snapshot(before),
              after: snapshot(updated),
              loggedOut: accessChanged,
            }),
          },
          tx,
        );
        return updated;
      });
      return toUserDto(user);
    } catch (error) {
      rethrowUnique(error, 'Someone with this email or phone number already has an account');
    }
  }

  /** Sets a temporary password the user must change at next login, and logs them out everywhere. */
  async resetPassword(actor: CurrentUserContext, id: string, password: string): Promise<UserDto> {
    const user = await this.prisma.$transaction(async (tx) => {
      const target = await this.findInTenant(tx, actor.tenantId, id);
      this.assertCanManage(actor, target);
      const updated = await tx.user.update({
        where: { id },
        data: { passwordHash: await hashPassword(password), mustChangePassword: true },
        include: userInclude,
      });
      await this.endSessions(tx, id);
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'user.password_reset',
          entityType: 'User',
          entityId: id,
        },
        tx,
      );
      return updated;
    });
    return toUserDto(user);
  }

  /**
   * Checks the role, overrides, branches and agent link someone wants to give, and returns the
   * columns to save. Only super admins manage super admins; nobody gives more than they have.
   */
  private async accessFields(
    db: Db,
    actor: CurrentUserContext,
    input: UserCreateInput | UserUpdateInput,
    before?: UserRow,
  ) {
    if (input.superAdmin) {
      if (!isSuperAdmin(actor)) {
        throw new ForbiddenException('Only a super admin can manage super admin accounts');
      }
      return {
        roles: ['SUPER_ADMIN'] as Role[],
        accessRoleId: null,
        agentId: null,
        permissionOverrides: {},
        branchIds: [],
      };
    }

    const role = await db.accessRole.findFirst({
      where: { id: input.accessRoleId ?? '', tenantId: actor.tenantId },
    });
    if (!role) throw new NotFoundException('Role not found');

    const overrides = input.permissionOverrides;
    const overridesChanged = !sameOverrides(before ? userOverrides(before) : {}, overrides);
    if (overridesChanged && !can(actor.permissions, 'users', 'FULL')) {
      throw new ForbiddenException(
        'Changing permissions for one person needs full access to users',
      );
    }
    const wanted = effectivePermissions(rolePermissions(role), overrides);
    this.access.assertNotAbove(actor, wanted);

    // Agents are limited by their stations instead of branches.
    const branchIds = role.kind === 'AGENT' ? [] : [...new Set(input.branchIds)];
    if (branchIds.length) {
      const found = await db.branch.count({
        where: { tenantId: actor.tenantId, id: { in: branchIds } },
      });
      if (found !== branchIds.length) throw new NotFoundException('Branch not found');
    }
    if (actor.branchIds.length && role.kind === 'STAFF') {
      // Someone limited to some branches can only give those branches.
      if (!branchIds.length || branchIds.some((b) => !actor.branchIds.includes(b))) {
        throw new ForbiddenException('You can only give access to branches you have yourself');
      }
    }

    let agentId: string | null = null;
    if (role.kind === 'AGENT') {
      if (!input.agentId) throw new BadRequestException('Choose the agent this person works for');
      const agent = await db.agent.findFirst({
        where: { id: input.agentId, tenantId: actor.tenantId },
        select: { id: true },
      });
      if (!agent) throw new NotFoundException('Agent not found');
      agentId = agent.id;
    }

    return {
      roles: [accountRoleFor(role)],
      accessRoleId: role.id,
      agentId,
      permissionOverrides: overrides,
      branchIds,
    };
  }

  /** A super admin, or someone with more access than the actor, can only be changed by those above. */
  private assertCanManage(actor: CurrentUserContext, target: UserRow) {
    if (isSuperAdmin(actor)) return;
    if (isSuperAdmin(target)) {
      throw new ForbiddenException('Only a super admin can manage super admin accounts');
    }
    if (target.id !== actor.userId && areasAbove(permissionsOf(target), actor.permissions).length) {
      throw new ForbiddenException(
        'This person has more access than you, so you cannot change their account',
      );
    }
  }

  private async findInTenant(db: Db, tenantId: string, id: string) {
    const user = await db.user.findFirst({ where: { id, tenantId }, include: userInclude });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private async endSessions(db: Db, userId: string) {
    await db.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
    });
  }
}
