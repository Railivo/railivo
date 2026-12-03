import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ADMIN_PANEL_ROLES,
  type AuthUser,
  type BrandDto,
  type ChangePasswordInput,
  hasAnyRole,
  type LoginInput,
  type LoginResponse,
  type LoginResult,
  type PlanFeature,
  type SecuritySettings,
  type TwoStepDisableInput,
  type TwoStepEnabledDto,
  type TwoStepLoginInput,
  type TwoStepSetupDto,
  type TwoStepStatus,
} from '@railivo/shared';
import { AccessService, type ResolvedAccess } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/request-meta';
import { ENV, type Env } from '../config/env';
import type { User } from '../generated/prisma/client';
import { PlansService } from '../platform/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  type AccessTokenPayload,
  REFRESH_TOKEN_TTL_SECONDS,
} from './auth.types';
import { hashPassword, verifyPassword } from './password';
import {
  hashRecoveryCode,
  newRecoveryCodes,
  newSecret,
  openSecret,
  otpauthUri,
  sealSecret,
  verifyCode,
} from './totp';

/** How long the second step of signing in may take. */
const TWO_STEP_CHALLENGE_SECONDS = 5 * 60;

/** A replaced refresh token used again within this window is treated as a harmless race, not theft. */
const ROTATION_GRACE_MS = 10_000;

/** Per-account guard against password guessing, independent of the attacker's IP. */
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function toAuthUser(
  user: User,
  access: ResolvedAccess,
  twoStepSetupRequired = false,
  company: { platform: boolean; features: PlanFeature[] | null; brand: BrandDto | null } = {
    platform: false,
    features: null,
    brand: null,
  },
): AuthUser {
  return {
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    phone: user.phone,
    roles: user.roles,
    agentId: user.agentId,
    partyId: user.partyId,
    leaseholderId: user.leaseholderId,
    mustChangePassword: user.mustChangePassword,
    twoStep: { enabled: Boolean(user.totpEnabledAt), setupRequired: twoStepSetupRequired },
    roleId: access.role?.id ?? null,
    roleName: access.role?.name ?? null,
    permissions: access.permissions,
    branchIds: access.branchIds,
    platform: company.platform,
    features: company.features,
    brand: company.brand,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    @Inject(ENV) private readonly env: Env,
    private readonly plans: PlansService,
  ) {}

  async login(input: LoginInput, meta: RequestMeta): Promise<LoginResult> {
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

    // With two-step sign-in, the password only earns a short-lived challenge (decision 0027).
    if (user.totpEnabledAt) {
      const challenge = await this.jwt.signAsync(
        { sub: user.id, purpose: 'two-step' },
        { expiresIn: TWO_STEP_CHALLENGE_SECONDS },
      );
      return { twoStepRequired: true, challenge };
    }
    return this.signedIn(user, meta, false);
  }

  private async signedIn(user: User, meta: RequestMeta, twoStep: boolean): Promise<LoginResponse> {
    const { tokens, authUser } = await this.startSession(user, meta);
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: 'auth.login',
      ip: meta.ip,
      ...(twoStep ? { data: { twoStep: true } } : {}),
    });
    return { ...tokens, user: authUser };
  }

  /** The second step: a code from the app, or a recovery code, after the password. */
  async loginTwoStep(input: TwoStepLoginInput, meta: RequestMeta): Promise<LoginResponse> {
    let userId: string;
    try {
      const claim = await this.jwt.verifyAsync<{ sub: string; purpose?: string }>(input.challenge);
      if (claim.purpose !== 'two-step') throw new Error('wrong token');
      userId = claim.sub;
    } catch {
      throw new UnauthorizedException('That took too long. Sign in again.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { tenant: true },
    });
    if (!user?.isActive || !user.tenant.isActive || !user.totpEnabledAt || !user.totpSecret) {
      throw new UnauthorizedException('Sign in again.');
    }
    if ((await this.recentFailedLogins(user.id)) >= MAX_FAILED_LOGINS) {
      throw new HttpException(
        'Too many failed attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!(await this.useCode(user, input.code))) {
      await this.audit.record({
        tenantId: user.tenantId,
        actorUserId: user.id,
        action: 'auth.login_failed',
        ip: meta.ip,
        data: { twoStep: true },
      });
      throw new UnauthorizedException('That code is not right');
    }
    return this.signedIn(user, meta, true);
  }

  /**
   * Accepts an authenticator code (once) or a recovery code (removed once used) for a user with
   * two-step sign-in.
   */
  private async useCode(user: User, code: string): Promise<boolean> {
    if (!user.totpSecret) return false;
    if (/^\d{6}$/.test(code)) {
      const step = verifyCode(
        openSecret(user.totpSecret, this.env.JWT_SECRET),
        code,
        user.totpLastStep,
      );
      if (step === null) return false;
      // Only one use per code, even if two requests race.
      const { count } = await this.prisma.user.updateMany({
        where: {
          id: user.id,
          OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
        },
        data: { totpLastStep: step },
      });
      return count === 1;
    }
    const hash = hashRecoveryCode(code);
    if (!user.recoveryCodeHashes.includes(hash)) return false;
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, recoveryCodeHashes: { has: hash } },
      data: { recoveryCodeHashes: user.recoveryCodeHashes.filter((h) => h !== hash) },
    });
    if (count !== 1) return false;
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: 'auth.recovery_code_used',
      data: { left: user.recoveryCodeHashes.length - 1 },
    });
    return true;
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

    const { tokens, authUser } = await this.startSession(user, meta);
    return { ...tokens, user: authUser };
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

  /**
   * Whether the user is a super admin of the platform company (decision 0072), and what their
   * company's plan includes (decision 0075; null = no plan, everything).
   */
  private async company(
    user: User,
  ): Promise<{ platform: boolean; features: PlanFeature[] | null; brand: BrandDto | null }> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: { isPlatform: true, planCode: true },
    });
    const plan = tenant?.planCode
      ? await this.prisma.plan.findUnique({ where: { code: tenant.planCode } })
      : null;
    return {
      platform: Boolean(tenant?.isPlatform) && user.roles.includes('SUPER_ADMIN'),
      features: plan ? (plan.features as PlanFeature[]) : null,
      // The company's own name and logo when its plan includes it (decision 0076).
      brand: plan?.features.includes('ownBrand') ? await this.plans.brandFor(user.tenantId) : null,
    };
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) throw new UnauthorizedException();
    return toAuthUser(
      user,
      await this.access.resolve(user),
      await this.twoStepSetupRequired(user),
      await this.company(user),
    );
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

    const { tokens, authUser } = await this.startSession(updated, meta);
    return { ...tokens, user: authUser };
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

    // Permissions are worked out now and carried in the access token. Changing a user's or a
    // role's access ends their sessions, so a token never outlives the access it describes.
    const access = await this.access.resolve(user);
    const setupRequired = await this.twoStepSetupRequired(user);
    const payload: AccessTokenPayload = {
      sub: user.id,
      tid: user.tenantId,
      roles: user.roles,
      perms: access.permissions,
      br: access.branchIds,
      // Until two-step sign-in is set up, the token only opens the screens to set it up.
      ...(setupRequired ? { tsu: true } : {}),
    };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });

    return {
      authUser: toAuthUser(user, access, setupRequired, await this.company(user)),
      tokens: {
        accessToken,
        accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
        refreshToken,
        refreshTokenExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
      },
    };
  }

  /* ----- Two-step sign-in (decision 0027) ----- */

  /** Admin staff must set it up when their company requires it. */
  private async twoStepSetupRequired(user: User): Promise<boolean> {
    if (user.totpEnabledAt || !hasAnyRole(user.roles, ADMIN_PANEL_ROLES)) return false;
    return this.companyRequiresTwoStep(user.tenantId);
  }

  private async companyRequiresTwoStep(tenantId: string): Promise<boolean> {
    const profile = await this.prisma.companyProfile.findUnique({
      where: { tenantId },
      select: { twoStepRequired: true },
    });
    return profile?.twoStepRequired ?? false;
  }

  private async activeUser(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) throw new UnauthorizedException();
    return user;
  }

  async twoStepStatus(userId: string): Promise<TwoStepStatus> {
    const user = await this.activeUser(userId);
    const companyRequires = await this.companyRequiresTwoStep(user.tenantId);
    return {
      enabled: Boolean(user.totpEnabledAt),
      setupRequired: await this.twoStepSetupRequired(user),
      companyRequires: companyRequires && hasAnyRole(user.roles, ADMIN_PANEL_ROLES),
      recoveryCodesLeft: user.recoveryCodeHashes.length,
    };
  }

  /** A new secret for the person's authenticator app; it counts once a code from it is confirmed. */
  async beginTwoStep(userId: string): Promise<TwoStepSetupDto> {
    const user = await this.activeUser(userId);
    if (user.totpEnabledAt) throw new BadRequestException('Two-step sign-in is already set up');
    const secret = newSecret();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpPendingSecret: sealSecret(secret, this.env.JWT_SECRET) },
    });
    const profile = await this.prisma.companyProfile.findUnique({
      where: { tenantId: user.tenantId },
      select: { brandName: true, legalName: true },
    });
    const issuer = profile?.brandName || profile?.legalName || 'Railivo';
    return { secret, uri: otpauthUri(issuer, user.email ?? user.phone ?? user.name, secret) };
  }

  /** Confirms the app works; every other session ends, and recovery codes are shown once. */
  async enableTwoStep(userId: string, code: string, meta: RequestMeta): Promise<TwoStepEnabledDto> {
    const user = await this.activeUser(userId);
    if (user.totpEnabledAt) throw new BadRequestException('Two-step sign-in is already set up');
    if (!user.totpPendingSecret) throw new BadRequestException('Start setting it up first');
    const step = verifyCode(openSecret(user.totpPendingSecret, this.env.JWT_SECRET), code, null);
    if (step === null) {
      throw new BadRequestException({
        message: 'Validation failed',
        issues: [
          { path: 'code', message: 'That code is not right. Check the time on your phone.' },
        ],
      });
    }
    const recoveryCodes = newRecoveryCodes();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
      });
      const saved = await tx.user.update({
        where: { id: userId },
        data: {
          totpSecret: user.totpPendingSecret,
          totpPendingSecret: null,
          totpEnabledAt: new Date(),
          totpLastStep: step,
          recoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
        },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: userId,
          action: 'auth.two_step_enabled',
          entityType: 'User',
          entityId: userId,
          ip: meta.ip,
        },
        tx,
      );
      return saved;
    });
    const { tokens, authUser } = await this.startSession(updated, meta);
    return { session: { ...tokens, user: authUser }, recoveryCodes };
  }

  /** Turns it off with the password and a code; not while the company requires it. */
  async disableTwoStep(userId: string, input: TwoStepDisableInput, meta: RequestMeta) {
    const user = await this.activeUser(userId);
    if (!user.totpEnabledAt) throw new BadRequestException('Two-step sign-in is not set up');
    if (
      hasAnyRole(user.roles, ADMIN_PANEL_ROLES) &&
      (await this.companyRequiresTwoStep(user.tenantId))
    ) {
      throw new BadRequestException('Your company requires two-step sign-in for admin staff');
    }
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      throw new BadRequestException('Your password is not correct');
    }
    if (!(await this.useCode(user, input.code))) {
      throw new BadRequestException('That code is not right');
    }
    await this.clearTwoStep(user.tenantId, userId, userId, 'auth.two_step_disabled', meta);
  }

  /** For someone who lost their phone and codes: users:FULL, never for oneself. */
  async resetTwoStep(
    actor: { userId: string; tenantId: string },
    userId: string,
    meta: RequestMeta,
  ) {
    if (actor.userId === userId) {
      throw new ForbiddenException('Use your own account page to change your two-step sign-in');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId: actor.tenantId },
    });
    if (!user) throw new NotFoundException('User not found');
    await this.clearTwoStep(actor.tenantId, actor.userId, userId, 'auth.two_step_reset', meta);
  }

  private async clearTwoStep(
    tenantId: string,
    actorUserId: string,
    userId: string,
    action: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          totpSecret: null,
          totpPendingSecret: null,
          totpEnabledAt: null,
          totpLastStep: null,
          recoveryCodeHashes: [],
        },
      });
      // Their sessions end, so the change takes effect at once.
      if (action === 'auth.two_step_reset') {
        await tx.session.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
        });
      }
      await this.audit.record(
        { tenantId, actorUserId, action, entityType: 'User', entityId: userId, ip: meta.ip },
        tx,
      );
    });
  }

  async securitySettings(tenantId: string): Promise<SecuritySettings> {
    return { twoStepRequired: await this.companyRequiresTwoStep(tenantId) };
  }

  /** Whether admin staff must use two-step sign-in. Takes effect at their next token renewal. */
  async updateSecuritySettings(
    actor: { userId: string; tenantId: string },
    input: SecuritySettings,
    meta: RequestMeta,
  ): Promise<SecuritySettings> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.companyProfile.findUnique({ where: { tenantId: actor.tenantId } });
      if (!before) throw new NotFoundException('Company profile not found');
      await tx.companyProfile.update({
        where: { tenantId: actor.tenantId },
        data: { twoStepRequired: input.twoStepRequired },
      });
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'settings.security_updated',
          entityType: 'CompanyProfile',
          entityId: actor.tenantId,
          ip: meta.ip,
          data: { before: { twoStepRequired: before.twoStepRequired }, after: input },
        },
        tx,
      );
    });
    return this.securitySettings(actor.tenantId);
  }
}
