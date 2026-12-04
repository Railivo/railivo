import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type PlanFeature,
  type PublicPlanDto,
  type SignupApprovedDto,
  type SignupDto,
  type SignupInput,
  type SignupStatus,
  TRIAL_DAYS,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import { ENV, type Env } from '../config/env';
import { EmailService } from '../email/email.service';
import type { Prisma, SignupRequest } from '../generated/prisma/client';
import { temporaryPassword } from '../portal/portal.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlansService } from './plans.service';

type Db = Prisma.TransactionClient | PrismaService;

const TAKEN = 'That company code is taken. Choose another.';

/**
 * Signing up to use Railivo (decision 0074): a company asks on the website, the platform approves
 * it, and the company starts on a trial with its first super admin.
 */
@Injectable()
export class SignupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plans: PlansService,
    private readonly email: EmailService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The plans a company can choose: those offered, best first. */
  async publicPlans(): Promise<PublicPlanDto[]> {
    return (await this.plans.plans())
      .filter((p) => p.isActive)
      .map((p) => ({
        code: p.code,
        name: p.name,
        description: p.description,
        monthlyFeePaise: p.monthlyFeePaise,
        includedBilties: p.includedBilties,
        extraBiltyPaise: p.extraBiltyPaise,
        maxBranches: p.maxBranches,
        maxUsers: p.maxUsers,
        features: p.features as PlanFeature[],
      }));
  }

  /** Records a request for the platform to look at. Nothing is created until it is approved. */
  async create(input: SignupInput): Promise<{ received: true }> {
    // The starting plans exist even if nobody has opened them yet.
    await this.plans.plans();
    const plan = await this.prisma.plan.findUnique({ where: { code: input.planCode } });
    if (!plan?.isActive) throw new BadRequestException('Choose one of the plans offered');
    await this.assertCodeFree(this.prisma, input.companyCode);
    await this.prisma.signupRequest.create({
      data: {
        ...input,
        city: input.city ?? null,
        message: input.message ?? null,
      },
    });
    return { received: true };
  }

  async list(user: CurrentUserContext, status?: SignupStatus): Promise<SignupDto[]> {
    await this.plans.assertPlatform(user);
    const rows = await this.prisma.signupRequest.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(toDto);
  }

  /**
   * Makes the company: on the chosen plan, on trial for TRIAL_DAYS, with the person who asked as
   * its first super admin. Their temporary password is returned once, to be sent to them; they
   * must change it when they first sign in. Audited on the platform.
   */
  async approve(user: CurrentUserContext, id: string): Promise<SignupApprovedDto> {
    await this.plans.assertPlatform(user);
    const password = temporaryPassword();
    const passwordHash = await hashPassword(password);
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 3600_000).toLocaleDateString(
      'en-CA',
      { timeZone: 'Asia/Kolkata' },
    );
    const result = await this.prisma.$transaction(async (tx) => {
      const r = await tx.signupRequest.findUnique({ where: { id } });
      if (!r) throw new NotFoundException('Request not found');
      if (r.status !== 'PENDING') throw new BadRequestException('This request has been decided');
      await this.assertCodeFree(tx, r.companyCode, r.id);
      const tenant = await tx.tenant.create({
        data: {
          slug: r.companyCode,
          name: r.companyName,
          planCode: r.planCode,
          subscriptionStatus: 'TRIAL',
          trialEndsAt: new Date(trialEndsAt),
        },
      });
      await tx.user.create({
        data: {
          tenantId: tenant.id,
          name: r.contactName,
          email: r.email,
          phone: `+91${r.mobile}`,
          roles: ['SUPER_ADMIN'],
          passwordHash,
          mustChangePassword: true,
        },
      });
      const { count } = await tx.signupRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          tenantId: tenant.id,
          decidedAt: new Date(),
          decidedByName: await this.me(tx, user),
        },
      });
      if (!count) throw new BadRequestException('This request has been decided');
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'signup.approved',
          entityType: 'SignupRequest',
          entityId: id,
          data: toJson({
            company: r.companyName,
            code: r.companyCode,
            plan: r.planCode,
            tenantId: tenant.id,
          }),
        },
        tx,
      );
      return {
        companyCode: r.companyCode,
        email: r.email,
        contactName: r.contactName,
        companyName: r.companyName,
      };
    });
    const signIn = this.signInUrl();
    const sent = await this.email.send({
      to: { address: result.email, name: result.contactName },
      subject: `${result.companyName} is on Railivo`,
      text: [
        `Hello ${result.contactName},`,
        '',
        `${result.companyName} is now on Railivo, on a free trial until ${trialEndsAt}.`,
        '',
        'Your first sign-in:',
        `Company code: ${result.companyCode}`,
        `Email: ${result.email}`,
        `Temporary password: ${password}`,
        ...(signIn ? [`Sign in at: ${signIn}`] : []),
        '',
        'You will choose your own password when you first sign in. Please do not share this email.',
        '',
        'Railivo',
      ].join('\n'),
    });
    return {
      companyCode: result.companyCode,
      email: result.email,
      temporaryPassword: password,
      trialEndsAt,
      emailed: sent.ok,
    };
  }

  async reject(user: CurrentUserContext, id: string, reason: string): Promise<SignupDto> {
    await this.plans.assertPlatform(user);
    const { count } = await this.prisma.signupRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'REJECTED',
        reason,
        decidedAt: new Date(),
        decidedByName: await this.me(this.prisma, user),
      },
    });
    if (!count) throw new BadRequestException('This request has been decided, or was not found');
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'signup.rejected',
      entityType: 'SignupRequest',
      entityId: id,
      data: toJson({ reason }),
    });
    const r = await this.prisma.signupRequest.findUniqueOrThrow({ where: { id } });
    await this.email.send({
      to: { address: r.email, name: r.contactName },
      subject: 'Your Railivo request',
      text: [
        `Hello ${r.contactName},`,
        '',
        `Thank you for asking to use Railivo for ${r.companyName}. We can't start it now.`,
        `Reason: ${reason}`,
        '',
        'You are welcome to reply or ask again.',
        '',
        'Railivo',
      ].join('\n'),
    });
    return toDto(r);
  }

  /** Where companies sign in, for emails; none if the website address isn't set. */
  private signInUrl() {
    return this.env.PUBLIC_WEB_URL ? `${this.env.PUBLIC_WEB_URL.replace(/\/$/, '')}/login` : null;
  }

  /** A code used by a company, or asked for by another request still waiting, is taken. */
  private async assertCodeFree(db: Db, code: string, exceptRequest?: string) {
    const [tenant, waiting] = await Promise.all([
      db.tenant.findUnique({ where: { slug: code }, select: { id: true } }),
      db.signupRequest.findFirst({
        where: {
          companyCode: code,
          status: 'PENDING',
          ...(exceptRequest ? { id: { not: exceptRequest } } : {}),
        },
        select: { id: true },
      }),
    ]);
    if (tenant || waiting) throw new BadRequestException(TAKEN);
  }

  private async me(db: Db, user: CurrentUserContext) {
    const me = await db.user.findUnique({ where: { id: user.userId }, select: { name: true } });
    return me?.name ?? null;
  }
}

function toDto(r: SignupRequest): SignupDto {
  return {
    id: r.id,
    companyName: r.companyName,
    companyCode: r.companyCode,
    contactName: r.contactName,
    email: r.email,
    mobile: r.mobile,
    city: r.city ?? undefined,
    planCode: r.planCode,
    message: r.message ?? undefined,
    status: r.status as SignupStatus,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decidedByName: r.decidedByName,
    reason: r.reason,
    tenantId: r.tenantId,
  };
}
