import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  canManageRoles,
  type Role,
  USER_ADMIN_ROLES,
  type UserCreateInput,
  type UserDto,
  type UserUpdateInput,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import type { Prisma } from '../generated/prisma/client';
import { rethrowUnique } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';

const userInclude = { agent: { select: { id: true, name: true } } } satisfies Prisma.UserInclude;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

function toUserDto(u: UserRow): UserDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    roles: u.roles,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    agent: u.agent,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

/** What the audit log records about a user (never the password). */
function snapshot(u: {
  name: string;
  email: string | null;
  phone: string | null;
  roles: Role[];
  isActive: boolean;
  agentId: string | null;
}) {
  return {
    name: u.name,
    email: u.email,
    phone: u.phone,
    roles: u.roles,
    isActive: u.isActive,
    agentId: u.agentId,
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string): Promise<UserDto[]> {
    const users = await this.prisma.user.findMany({
      where: { tenantId },
      include: userInclude,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return users.map(toUserDto);
  }

  async get(tenantId: string, id: string): Promise<UserDto> {
    return toUserDto(await this.findInTenant(this.prisma, tenantId, id));
  }

  async create(actor: CurrentUserContext, input: UserCreateInput): Promise<UserDto> {
    this.assertCanManage(actor, input.roles);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        await this.assertAgentInTenant(tx, actor.tenantId, input.agentId);
        const created = await tx.user.create({
          data: {
            tenantId: actor.tenantId,
            name: input.name,
            email: input.email,
            phone: input.phone ?? null,
            roles: input.roles,
            agentId: input.agentId ?? null,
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
        this.assertCanManage(actor, before.roles);
        this.assertCanManage(actor, input.roles);
        await this.assertAgentInTenant(tx, actor.tenantId, input.agentId);

        if (id === actor.userId) {
          if (!input.isActive)
            throw new BadRequestException("You can't deactivate your own account");
          if (!input.roles.some((r) => USER_ADMIN_ROLES.includes(r))) {
            throw new BadRequestException("You can't remove your own admin access");
          }
        }
        const losesSuperAdmin =
          before.roles.includes('SUPER_ADMIN') &&
          before.isActive &&
          (!input.roles.includes('SUPER_ADMIN') || !input.isActive);
        if (losesSuperAdmin) {
          const others = await tx.user.count({
            where: {
              tenantId: actor.tenantId,
              id: { not: id },
              isActive: true,
              roles: { has: 'SUPER_ADMIN' },
            },
          });
          if (others === 0)
            throw new BadRequestException('There must always be an active super admin');
        }

        const updated = await tx.user.update({
          where: { id },
          data: {
            name: input.name,
            email: input.email,
            phone: input.phone ?? null,
            roles: input.roles,
            agentId: input.agentId ?? null,
            isActive: input.isActive,
          },
          include: userInclude,
        });

        // New roles, agent or deactivation take effect at once: end existing logins.
        const accessChanged =
          before.isActive !== updated.isActive ||
          before.agentId !== updated.agentId ||
          before.roles.length !== updated.roles.length ||
          before.roles.some((r) => !updated.roles.includes(r));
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
      this.assertCanManage(actor, target.roles);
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

  private assertCanManage(actor: CurrentUserContext, targetRoles: readonly Role[]) {
    if (!canManageRoles(actor.roles, targetRoles)) {
      throw new ForbiddenException('Only a super admin can manage super admin accounts');
    }
  }

  private async findInTenant(db: Prisma.TransactionClient, tenantId: string, id: string) {
    const user = await db.user.findFirst({ where: { id, tenantId }, include: userInclude });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private async assertAgentInTenant(
    db: Prisma.TransactionClient,
    tenantId: string,
    agentId: string | null | undefined,
  ) {
    if (!agentId) return;
    const agent = await db.agent.findFirst({
      where: { id: agentId, tenantId },
      select: { id: true },
    });
    if (!agent) throw new NotFoundException('Agent not found');
  }

  private async endSessions(db: Prisma.TransactionClient, userId: string) {
    await db.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
    });
  }
}
