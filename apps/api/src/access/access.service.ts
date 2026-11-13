import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AccessRoleDto,
  type AccessRoleInput,
  areasAbove,
  BUILT_IN_ROLES,
  type BuiltInRoleKey,
  builtInKeyForAccountRoles,
  effectivePermissions,
  FULL_ACCESS,
  hasAnyRole,
  LEASEHOLDER_AREA_ROLES,
  LEASEHOLDER_PERMISSIONS,
  NO_ACCESS,
  normalisePermissions,
  PERMISSION_AREA_INFO,
  PERMISSION_AREAS,
  type PermissionOverrides,
  type Permissions,
  PORTAL_PERMISSIONS,
  PORTAL_ROLES,
  type Role,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { AccessRole, Prisma, User } from '../generated/prisma/client';
import { rethrowUnique } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient;

export interface ResolvedAccess {
  permissions: Permissions;
  branchIds: string[];
  role: AccessRole | null;
}

export function isSuperAdmin(user: { roles: readonly Role[] }): boolean {
  return user.roles.includes('SUPER_ADMIN');
}

export function rolePermissions(role: Pick<AccessRole, 'permissions'> | null): Permissions {
  return role ? normalisePermissions(role.permissions as Record<string, unknown>) : NO_ACCESS;
}

export function userOverrides(user: Pick<User, 'permissionOverrides'>): PermissionOverrides {
  const raw = (user.permissionOverrides ?? {}) as Record<string, unknown>;
  const normalised = normalisePermissions(raw);
  const out: PermissionOverrides = {};
  for (const area of Object.keys(PERMISSION_AREA_INFO) as (keyof Permissions)[]) {
    if (area in raw) out[area] = normalised[area];
  }
  return out;
}

/** Roles, permissions and branch limits (docs/PLAN.md section 9b). */
@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Creates any missing built-in roles for a tenant, and links users from before roles were
   * editable to the built-in role matching their account type.
   */
  async ensureBuiltIns(tenantId: string, db: Db = this.prisma): Promise<AccessRole[]> {
    let roles = await db.accessRole.findMany({ where: { tenantId } });
    const missing = BUILT_IN_ROLES.filter((b) => !roles.some((r) => r.builtInKey === b.key));
    if (missing.length) {
      for (const b of missing) {
        // A custom role may already use the built-in name.
        const taken = roles.some((r) => r.name.toLowerCase() === b.name.toLowerCase());
        await db.accessRole.createMany({
          data: {
            tenantId,
            name: taken ? `${b.name} (standard)` : b.name,
            description: b.description,
            kind: b.kind,
            builtInKey: b.key,
            permissions: b.permissions,
          },
          skipDuplicates: true,
        });
      }
      roles = await db.accessRole.findMany({ where: { tenantId } });
    }

    // Areas added after a standard role was created get that role's default level. Areas the
    // tenant has set are never touched.
    for (const role of roles) {
      const defaults = BUILT_IN_ROLES.find((b) => b.key === role.builtInKey)?.permissions;
      const saved = role.permissions as Record<string, unknown>;
      const missing = PERMISSION_AREAS.filter((a) => !(a in saved));
      if (defaults && missing.length) {
        const filled = toJson({
          ...saved,
          ...Object.fromEntries(missing.map((a) => [a, defaults[a]])),
        });
        await db.accessRole.update({ where: { id: role.id }, data: { permissions: filled } });
        role.permissions = filled as typeof role.permissions;
      }
    }

    const unlinked = await db.user.findMany({
      where: { tenantId, accessRoleId: null, NOT: { roles: { has: 'SUPER_ADMIN' } } },
      select: { id: true, roles: true },
    });
    for (const u of unlinked) {
      const key = builtInKeyForAccountRoles(u.roles);
      const role = key && roles.find((r) => r.builtInKey === key);
      if (role) await db.user.update({ where: { id: u.id }, data: { accessRoleId: role.id } });
    }
    return roles;
  }

  /** What a user can do right now: their role's permissions with their overrides applied. */
  async resolve(user: User, db: Db = this.prisma): Promise<ResolvedAccess> {
    if (isSuperAdmin(user)) return { permissions: FULL_ACCESS, branchIds: [], role: null };
    // Customer portal logins have no office role, only their own fixed view (decision 0038).
    if (!user.accessRoleId && hasAnyRole(user.roles, PORTAL_ROLES)) {
      return { permissions: PORTAL_PERMISSIONS, branchIds: [], role: null };
    }
    // Leaseholder logins likewise see only their own loads and work (decision 0041).
    if (!user.accessRoleId && hasAnyRole(user.roles, LEASEHOLDER_AREA_ROLES)) {
      return { permissions: LEASEHOLDER_PERMISSIONS, branchIds: [], role: null };
    }
    let roleId = user.accessRoleId;
    if (!roleId) {
      await this.ensureBuiltIns(user.tenantId, db);
      roleId = (await db.user.findUnique({ where: { id: user.id } }))?.accessRoleId ?? null;
    }
    const role = roleId ? await db.accessRole.findUnique({ where: { id: roleId } }) : null;
    return {
      permissions: effectivePermissions(rolePermissions(role), userOverrides(user)),
      branchIds: user.branchIds,
      role,
    };
  }

  /* ---------- Roles ---------- */

  async listRoles(tenantId: string): Promise<AccessRoleDto[]> {
    await this.ensureBuiltIns(tenantId);
    const roles = await this.prisma.accessRole.findMany({
      where: { tenantId },
      include: { _count: { select: { users: true } } },
      orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
    });
    return roles.map((r) => this.toDto(r, r._count.users));
  }

  async getRole(tenantId: string, id: string): Promise<AccessRoleDto> {
    const role = await this.prisma.accessRole.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw new NotFoundException('Role not found');
    return this.toDto(role, role._count.users);
  }

  async createRole(actor: CurrentUserContext, input: AccessRoleInput): Promise<AccessRoleDto> {
    this.assertNotAbove(actor, input.permissions);
    try {
      const role = await this.prisma.$transaction(async (tx) => {
        const created = await tx.accessRole.create({
          data: {
            tenantId: actor.tenantId,
            name: input.name,
            description: input.description ?? null,
            kind: input.kind,
            permissions: input.permissions,
          },
        });
        await this.audit.record(
          {
            tenantId: actor.tenantId,
            actorUserId: actor.userId,
            action: 'role.created',
            entityType: 'AccessRole',
            entityId: created.id,
            data: toJson({
              name: created.name,
              kind: created.kind,
              permissions: input.permissions,
            }),
          },
          tx,
        );
        return created;
      });
      return this.toDto(role, 0);
    } catch (error) {
      rethrowUnique(error, 'There is already a role with this name');
    }
  }

  async updateRole(
    actor: CurrentUserContext,
    id: string,
    input: AccessRoleInput,
  ): Promise<AccessRoleDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.accessRole.findFirst({
          where: { id, tenantId: actor.tenantId },
          include: { _count: { select: { users: true } } },
        });
        if (!before) throw new NotFoundException('Role not found');
        if (!isSuperAdmin(actor)) {
          const me = await tx.user.findUnique({ where: { id: actor.userId } });
          if (me?.accessRoleId === id) {
            throw new ForbiddenException("You can't change the role you have yourself");
          }
        }
        this.assertNotAbove(actor, input.permissions);
        if (before.kind !== input.kind && before._count.users > 0) {
          throw new BadRequestException(
            'Move its users to another role before changing between office and agent',
          );
        }
        if (before.builtInKey && before.kind !== input.kind) {
          throw new BadRequestException('A standard role stays office or agent');
        }

        const updated = await tx.accessRole.update({
          where: { id },
          data: {
            name: input.name,
            description: input.description ?? null,
            kind: input.kind,
            permissions: input.permissions,
          },
        });
        // New permissions take effect at once: everyone with this role logs in again.
        const holders = await tx.user.findMany({
          where: { accessRoleId: id },
          select: { id: true },
        });
        await tx.session.updateMany({
          where: { userId: { in: holders.map((h) => h.id) }, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
        });
        await this.audit.record(
          {
            tenantId: actor.tenantId,
            actorUserId: actor.userId,
            action: 'role.updated',
            entityType: 'AccessRole',
            entityId: id,
            data: toJson({
              before: { name: before.name, permissions: rolePermissions(before) },
              after: { name: updated.name, permissions: input.permissions },
              loggedOut: holders.length,
            }),
          },
          tx,
        );
        return this.toDto(updated, before._count.users);
      });
    } catch (error) {
      rethrowUnique(error, 'There is already a role with this name');
    }
  }

  async deleteRole(actor: CurrentUserContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const role = await tx.accessRole.findFirst({
        where: { id, tenantId: actor.tenantId },
        include: { _count: { select: { users: true } } },
      });
      if (!role) throw new NotFoundException('Role not found');
      if (role.builtInKey)
        throw new BadRequestException('Standard roles can be edited but not deleted');
      if (role._count.users > 0) {
        throw new BadRequestException(
          `Move its ${role._count.users} user(s) to another role first`,
        );
      }
      this.assertNotAbove(actor, rolePermissions(role));
      await tx.accessRole.delete({ where: { id } });
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'role.deleted',
          entityType: 'AccessRole',
          entityId: id,
          data: toJson({ name: role.name }),
        },
        tx,
      );
    });
  }

  /** Nobody can give out more than they have themselves (super admins have everything). */
  assertNotAbove(actor: CurrentUserContext, wanted: Partial<Permissions>) {
    if (isSuperAdmin(actor)) return;
    const above = areasAbove(wanted, actor.permissions);
    if (above.length) {
      const names = above.map((a) => PERMISSION_AREA_INFO[a].label).join(', ');
      throw new ForbiddenException(`You can't give more access than you have yourself (${names})`);
    }
  }

  private toDto(role: AccessRole, userCount: number): AccessRoleDto {
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      kind: role.kind,
      builtInKey: role.builtInKey as BuiltInRoleKey | null,
      permissions: rolePermissions(role),
      userCount,
    };
  }
}

/** Prisma filter for rows a branch-limited user may see. Empty `branchIds` means all branches. */
export function branchScope(branchIds: readonly string[]) {
  return branchIds.length ? { branchId: { in: [...branchIds] } } : {};
}

/** Refuses to create something in a branch the user is not allowed. */
export function assertBranchAllowed(user: { branchIds: readonly string[] }, branchId: string) {
  if (user.branchIds.length && !user.branchIds.includes(branchId)) {
    throw new ForbiddenException("You don't have access to this branch");
  }
}
