import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser, ChangePasswordInput, LoginInput, LoginResponse } from '@railivo/shared';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/request-meta';
import type { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  type AccessTokenPayload,
  REFRESH_TOKEN_TTL_SECONDS,
} from './auth.types';
import { hashPassword, verifyPassword } from './password';

/** A replaced refresh token used again within this window is treated as a harmless race, not theft. */
const ROTATION_GRACE_MS = 10_000;

/** Per-account guard against password guessing, independent of the attacker's IP. */
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    phone: user.phone,
    roles: user.roles,
    agentId: user.agentId,
    mustChangePassword: user.mustChangePassword,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginInput, meta: RequestMeta): Promise<LoginResponse> {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug: input.tenantSlug } });
    const user =
      tenant?.isActive === true
        ? await this.prisma.user.findUnique({
            where: { tenantId_email: { tenantId: tenant.id, email: input.email } },
          })
        : null;

    if (user && (await this.recentFailedLogins(user.id)) >= MAX_FAILED_LOGINS) {
      throw new HttpException(
        'Too many failed attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const passwordOk = await verifyPassword(user?.passwordHash ?? null, input.password);

    if (!tenant || !user?.isActive || !passwordOk) {
      if (tenant) {
        await this.audit.record({
          tenantId: tenant.id,
          actorUserId: user?.id,
          action: 'auth.login_failed',
          ip: meta.ip,
          data: { email: input.email },
        });
      }
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.startSession(user, meta);
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: 'auth.login',
      ip: meta.ip,
    });

    return { ...tokens, user: toAuthUser(user) };
  }

  /** Exchanges a refresh token for new tokens. The old refresh token stops working. */
  async refresh(refreshToken: string, meta: RequestMeta): Promise<LoginResponse> {
    const now = new Date();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { include: { tenant: true } } },
    });
    if (!session) throw new UnauthorizedException();

    const { user } = session;

    if (session.revokedAt) {
      const reusedLate = now.getTime() - session.revokedAt.getTime() > ROTATION_GRACE_MS;
      if (session.revokedReason === 'ROTATED' && reusedLate) {
        await this.prisma.session.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'REUSE_DETECTED' },
        });
        await this.audit.record({
          tenantId: user.tenantId,
          actorUserId: user.id,
          action: 'auth.refresh_reuse_detected',
          ip: meta.ip,
          data: { sessionId: session.id },
        });
      }
      throw new UnauthorizedException();
    }

    if (session.expiresAt <= now || !user.isActive || !user.tenant.isActive) {
      throw new UnauthorizedException();
    }

    // Only one caller can rotate a given session, even if two requests race.
    const { count } = await this.prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'ROTATED' },
    });
    if (count !== 1) throw new UnauthorizedException();

    const tokens = await this.startSession(user, meta);
    return { ...tokens, user: toAuthUser(user) };
  }

  async logout(refreshToken: string, meta: RequestMeta): Promise<void> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!session || session.revokedAt) return;

    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
    });
    await this.audit.record({
      tenantId: session.user.tenantId,
      actorUserId: session.userId,
      action: 'auth.logout',
      ip: meta.ip,
    });
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) throw new UnauthorizedException();
    return toAuthUser(user);
  }

  /**
   * Changes the caller's own password. Every existing session ends (so a leaked old login
   * stops working) and the caller gets a fresh session.
   */
  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    meta: RequestMeta,
  ): Promise<LoginResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) throw new UnauthorizedException();
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new BadRequestException('Your current password is not correct');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
      });
      const saved = await tx.user.update({
        where: { id: userId },
        data: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: userId,
          action: 'auth.password_changed',
          entityType: 'User',
          entityId: userId,
          ip: meta.ip,
        },
        tx,
      );
      return saved;
    });

    const tokens = await this.startSession(updated, meta);
    return { ...tokens, user: toAuthUser(updated) };
  }

  /** Failed logins since the later of the lockout window start and the last successful login. */
  private async recentFailedLogins(userId: string): Promise<number> {
    const windowStart = new Date(Date.now() - LOCKOUT_WINDOW_MS);
    const lastLogin = await this.prisma.auditLog.findFirst({
      where: { actorUserId: userId, action: 'auth.login', createdAt: { gte: windowStart } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    return this.prisma.auditLog.count({
      where: {
        actorUserId: userId,
        action: 'auth.login_failed',
        createdAt: { gte: lastLogin?.createdAt ?? windowStart },
      },
    });
  }

  private async startSession(user: User, meta: RequestMeta) {
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        userAgent: meta.userAgent,
        ip: meta.ip,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      },
    });

    const payload: AccessTokenPayload = { sub: user.id, tid: user.tenantId, roles: user.roles };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });

    return {
      accessToken,
      accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken,
      refreshTokenExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
    };
  }
}
