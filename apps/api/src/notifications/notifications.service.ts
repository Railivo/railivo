import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DELIVERY_CODE_LINES,
  DELIVERY_CODE_MASK,
  DELIVERY_OTP_EVENTS,
  DELIVERY_OTP_MAX_TRIES,
  indianMobile,
  type MessageStatus,
  type NotificationChannel,
  type NotificationEvent,
  type NotificationLanguage,
  type NotificationMessageDto,
  type NotificationRecipient,
  type NotificationSettingsDto,
  type NotificationSettingsInput,
  renderTemplate,
  resolveNotificationSettings,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { ENV, type Env } from '../config/env';
import type { Prisma } from '../generated/prisma/client';
import { PlansService } from '../platform/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { LogDriver, NoDriver, type NotificationDriver } from './drivers';

/** WhatsApp first, then SMS (docs/PLAN.md 5.9); voice calls come with the delivery OTP. */
const CHANNELS: NotificationChannel[] = ['WHATSAPP', 'SMS'];
const MAX_ATTEMPTS = 3;
const DISPATCH_EVERY_MS = 10_000;
/** A message left "sending" this long (e.g. the server restarted) is tried again. */
const STUCK_AFTER_MS = 10 * 60_000;

/**
 * Customer notifications (docs/PLAN.md 5.9, decision 0024). Messages are queued in the same
 * transaction as the step that causes them, so a step that is rolled back sends nothing, and a
 * dispatcher sends them afterwards.
 */
/** A date in messages, e.g. 21 Oct 2026. */
function day(d: Date | null | undefined) {
  return d?.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Notifications');
  private driver: NotificationDriver;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
    private readonly plans: PlansService,
  ) {
    this.driver = env.NOTIFY_DRIVER === 'log' ? new LogDriver() : new NoDriver();
  }

  onModuleInit() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.dispatchDue().catch((error) => this.logger.error('Sending messages failed', error));
    }, DISPATCH_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Tests swap in a fake provider. */
  useDriver(driver: NotificationDriver) {
    this.driver = driver;
  }

  /* ----- Settings ----- */

  async getSettings(tenantId: string): Promise<NotificationSettingsDto> {
    const profile = await this.settings.ensureDefaults(tenantId);
    return {
      ...resolveNotificationSettings(profile.notificationSettings),
      provider: { name: this.driver.name, connected: this.driver.connected },
    };
  }

  async updateSettings(
    user: CurrentUserContext,
    input: NotificationSettingsInput,
  ): Promise<NotificationSettingsDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.settings.ensureDefaults(user.tenantId, tx);
      await tx.companyProfile.update({
        where: { tenantId: user.tenantId },
        data: { notificationSettings: toJson(input) },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'settings.notifications_updated',
          entityType: 'CompanyProfile',
          entityId: user.tenantId,
          data: toJson({ before: before.notificationSettings ?? null, after: input }),
        },
        tx,
      );
    });
    return this.getSettings(user.tenantId);
  }

  /* ----- Queueing ----- */

  /**
   * Queues the messages a step sends, inside the step's transaction. Nothing happens while the
   * company has messages switched off, or for a party without a usable mobile.
   */
  async queue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    biltyId: string,
    event: NotificationEvent,
    opts: { codeOnly?: boolean; reason?: string | null } = {},
  ): Promise<void> {
    const profile = await this.settings.ensureDefaults(tenantId, tx);
    const s = resolveNotificationSettings(profile.notificationSettings);
    if (!s.enabled) return;
    // A plan without messages sends none, even if they were switched on before (decision 0075).
    if (!(await this.plans.hasFeature(tenantId, 'notifications'))) return;
    // With delivery codes on, the consignee always gets the code with these steps.
    const withCode = s.deliveryOtp && DELIVERY_OTP_EVENTS.includes(event);
    const choice = opts.codeOnly
      ? { consignor: false, consignee: true }
      : { ...s.events[event], consignee: s.events[event].consignee || withCode };
    if (!choice.consignor && !choice.consignee) return;
    const b = await tx.bilty.findUniqueOrThrow({
      where: { id: biltyId },
      select: {
        number: true,
        originCity: true,
        destinationCity: true,
        packages: true,
        consignorName: true,
        consignorMobile: true,
        consigneeName: true,
        consigneeMobile: true,
        vehicleNumber: true,
        load: { select: { trainNumber: true, departureDate: true, expectedArrivalDate: true } },
      },
    });
    const language: NotificationLanguage = s.language;
    const body = renderTemplate(s.templates[event][language], {
      company: profile.brandName || profile.legalName,
      number: b.number,
      from: b.originCity,
      to: b.destinationCity,
      packages: b.packages,
      train: b.load?.trainNumber ?? b.vehicleNumber,
      consignor: b.consignorName,
      consignee: b.consigneeName,
      reason: opts.reason,
      departure: day(b.load?.departureDate),
      arrival: day(b.load?.expectedArrivalDate),
      track_link: this.env.PUBLIC_WEB_URL
        ? `${this.env.PUBLIC_WEB_URL.replace(/\/$/, '')}/track`
        : null,
    });
    const targets: { recipient: NotificationRecipient; mobile: string | null }[] = [];
    if (choice.consignor)
      targets.push({ recipient: 'CONSIGNOR', mobile: indianMobile(b.consignorMobile) });
    if (choice.consignee)
      targets.push({ recipient: 'CONSIGNEE', mobile: indianMobile(b.consigneeMobile) });
    // A new code replaces any earlier one; none if the consignee can't receive it.
    let code: string | null = null;
    if (withCode) {
      const consignee = indianMobile(b.consigneeMobile);
      code = consignee ? String(randomInt(0, 10_000)).padStart(4, '0') : null;
      await tx.bilty.update({
        where: { id: biltyId },
        data: {
          deliveryOtpHash: code ? this.codeHash(biltyId, code) : null,
          deliveryOtpSentAt: code ? new Date() : null,
          deliveryOtpTries: 0,
        },
      });
    }
    // One message per number, even when the same person sends and receives.
    const seen = new Set<string>();
    for (const t of targets) {
      if (!t.mobile || seen.has(t.mobile)) continue;
      seen.add(t.mobile);
      const getsCode = code !== null && t.recipient === 'CONSIGNEE';
      await tx.notificationMessage.create({
        data: {
          tenantId,
          biltyId,
          event,
          recipient: t.recipient,
          mobile: t.mobile,
          language,
          // The log shows the code masked; the code itself is kept only until it is sent.
          body: getsCode
            ? `${body} ${DELIVERY_CODE_LINES[language].replace('{otp}', DELIVERY_CODE_MASK)}`
            : body,
          secret: getsCode ? code : null,
        },
      });
    }
  }

  /**
   * A message to a staff member, such as the task digest (decision 0034). The key makes it
   * once-only: a second message with the same key is skipped. Returns whether it was queued.
   */
  async queueStaff(m: {
    tenantId: string;
    userId: string;
    mobile: string;
    event: string;
    language: string;
    body: string;
    dedupeKey: string;
  }): Promise<boolean> {
    const { count } = await this.prisma.notificationMessage.createMany({
      data: [{ ...m, recipient: 'STAFF' }],
      skipDuplicates: true,
    });
    return count === 1;
  }

  /**
   * A message to a partner, such as a leaseholder told about new work (decision 0043), inside the
   * step's transaction so a refused step sends nothing. Once only by its key.
   */
  async queuePartner(
    tx: Prisma.TransactionClient,
    m: {
      tenantId: string;
      /** LEASEHOLDER, AGENT or CUSTOMER. */
      recipient: string;
      mobile: string;
      event: string;
      language: string;
      body: string;
      dedupeKey: string;
    },
  ): Promise<void> {
    if (!(await this.plans.hasFeature(m.tenantId, 'notifications'))) return;
    await tx.notificationMessage.createMany({
      data: [m],
      skipDuplicates: true,
    });
  }

  /* ----- Sending ----- */

  /** Sends what is due. Runs every few seconds; tests call it directly. */
  async dispatchDue(limit = 50): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      await this.prisma.notificationMessage.updateMany({
        where: { status: 'SENDING', nextAttemptAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
        data: { status: 'QUEUED' },
      });
      const due = await this.prisma.notificationMessage.findMany({
        where: { status: 'QUEUED', nextAttemptAt: { lte: new Date() } },
        orderBy: { nextAttemptAt: 'asc' },
        take: limit,
      });
      let done = 0;
      for (const m of due) {
        // Claim it, so two servers never send the same message.
        const claimed = await this.prisma.notificationMessage.updateMany({
          where: { id: m.id, status: 'QUEUED' },
          data: { status: 'SENDING', nextAttemptAt: new Date() },
        });
        if (claimed.count !== 1) continue;
        await this.send(
          m.id,
          m.mobile,
          m.secret ? m.body.replace(DELIVERY_CODE_MASK, m.secret) : m.body,
          m.attempts,
          // A delivery code matters enough to fall back to a voice call.
          m.secret ? [...CHANNELS, 'VOICE'] : CHANNELS,
        );
        done++;
      }
      return done;
    } finally {
      this.running = false;
    }
  }

  private async send(
    id: string,
    mobile: string,
    body: string,
    attempts: number,
    channels: NotificationChannel[],
  ) {
    if (!this.driver.connected) {
      await this.finish(id, 'NOT_SENT', {
        error: 'Not connected to a WhatsApp or SMS provider yet',
      });
      return;
    }
    const errors: string[] = [];
    for (const channel of channels) {
      let result: { ok: boolean; providerRef?: string; error?: string };
      try {
        result = await this.driver.send(channel, mobile, body);
      } catch (error) {
        result = { ok: false, error: (error as Error).message };
      }
      if (result.ok) {
        await this.finish(id, 'SENT', {
          channel,
          providerRef: result.providerRef ?? null,
          sentAt: new Date(),
          attempts: attempts + 1,
        });
        return;
      }
      errors.push(`${channel}: ${result.error ?? 'failed'}`);
    }
    const tries = attempts + 1;
    if (tries >= MAX_ATTEMPTS) {
      await this.finish(id, 'FAILED', { attempts: tries, error: errors.join('; ') });
    } else {
      // Try again later: 2, then 4 minutes.
      await this.finish(id, 'QUEUED', {
        attempts: tries,
        error: errors.join('; '),
        nextAttemptAt: new Date(Date.now() + 2 ** tries * 60_000),
      });
    }
  }

  private finish(id: string, status: MessageStatus, data: Prisma.NotificationMessageUpdateInput) {
    // Once a message is done with, its delivery code is not kept.
    const done = status !== 'QUEUED';
    return this.prisma.notificationMessage.update({
      where: { id },
      data: { ...data, status, ...(done ? { secret: null } : {}) },
    });
  }

  /* ----- Delivery codes (docs/PLAN.md 5.6) ----- */

  /** Whether this company's deliveries need the consignee's code. */
  async deliveryOtpOn(tenantId: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    const profile = await this.settings.ensureDefaults(tenantId, tx);
    return resolveNotificationSettings(profile.notificationSettings).deliveryOtp;
  }

  private codeHash(biltyId: string, code: string) {
    return createHmac('sha256', this.env.JWT_SECRET).update(`${biltyId}:${code}`).digest('hex');
  }

  /**
   * Checks a code typed at delivery; null when it is right, else what to tell the person. Wrong
   * codes are counted outside the delivery's transaction, so a refused delivery still counts.
   */
  async checkDeliveryCode(tenantId: string, biltyId: string, code: string): Promise<string | null> {
    const b = await this.prisma.bilty.findFirst({
      where: { id: biltyId, tenantId },
      select: { deliveryOtpHash: true, deliveryOtpTries: true },
    });
    if (!b) return 'Bilty not found';
    if (!b.deliveryOtpHash) {
      return 'No code has been sent for this bilty. Send the code to the consignee first.';
    }
    if (b.deliveryOtpTries >= DELIVERY_OTP_MAX_TRIES) {
      return 'Too many wrong codes. Send a new code to the consignee.';
    }
    const expected = Buffer.from(b.deliveryOtpHash, 'hex');
    const given = Buffer.from(this.codeHash(biltyId, code), 'hex');
    if (expected.length === given.length && timingSafeEqual(expected, given)) return null;
    await this.prisma.bilty.update({
      where: { id: biltyId },
      data: { deliveryOtpTries: { increment: 1 } },
    });
    const left = DELIVERY_OTP_MAX_TRIES - b.deliveryOtpTries - 1;
    return left > 0
      ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`
      : 'That code is not right. Send a new code to the consignee.';
  }

  /* ----- The log on a bilty ----- */

  async forBilty(user: CurrentUserContext, biltyId: string): Promise<NotificationMessageDto[]> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id: biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      select: { id: true },
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    const rows = await this.prisma.notificationMessage.findMany({
      where: { tenantId: user.tenantId, biltyId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      event: r.event as NotificationEvent,
      recipient: r.recipient as NotificationRecipient,
      mobile: r.mobile,
      language: r.language as NotificationLanguage,
      body: r.body,
      channel: (r.channel as NotificationChannel | null) ?? null,
      status: r.status as MessageStatus,
      attempts: r.attempts,
      error: r.error,
      createdAt: r.createdAt.toISOString(),
      sentAt: r.sentAt?.toISOString() ?? null,
    }));
  }
}
