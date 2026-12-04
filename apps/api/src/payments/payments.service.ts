import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  OnlineOrderDto,
  OnlinePaymentConfirmInput,
  OnlinePaymentsStatusDto,
  TenantWalletDto,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { ENV, type Env } from '../config/env';
import { TenantBillingService } from '../platform/tenant-billing.service';
import { PrismaService } from '../prisma/prisma.service';
import { type PaymentGateway, RazorpayGateway } from './razorpay';

/**
 * Online payments through the platform's Razorpay account (decision 0078). A company adds money to
 * its wallet with the platform: the server makes the order, Razorpay takes the payment, and the
 * wallet is credited once, when Razorpay's signature checks out.
 */
@Injectable()
export class PaymentsService {
  private gateway: PaymentGateway | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly billing: TenantBillingService,
    @Inject(ENV) env: Env,
  ) {
    this.gateway =
      env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET
        ? new RazorpayGateway(
            env.RAZORPAY_KEY_ID,
            env.RAZORPAY_KEY_SECRET,
            env.RAZORPAY_WEBHOOK_SECRET,
          )
        : null;
  }

  /** For tests: a fake gateway in place of Razorpay. */
  useGateway(gateway: PaymentGateway | null) {
    this.gateway = gateway;
  }

  status(): OnlinePaymentsStatusDto {
    return { enabled: Boolean(this.gateway) };
  }

  /** Makes a Razorpay order for money the company adds to its wallet. */
  async startWalletTopUp(user: CurrentUserContext, amountPaise: number): Promise<OnlineOrderDto> {
    const gateway = this.require();
    const tenant = await this.prisma.tenant.findUnique({ where: { id: user.tenantId } });
    if (!tenant || tenant.isPlatform) {
      throw new ForbiddenException('Only companies on a plan pay Railivo');
    }
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true, email: true, phone: true },
    });
    const order = await gateway
      .createOrder({
        amountPaise,
        receipt: `wallet-${tenant.slug}-${Date.now()}`.slice(0, 40),
        notes: { purpose: 'TENANT_WALLET', company: tenant.slug },
      })
      .catch((error: Error) => {
        throw new ServiceUnavailableException(
          `Online payment could not be started. ${error.message}`,
        );
      });
    await this.prisma.onlinePayment.create({
      data: {
        tenantId: tenant.id,
        purpose: 'TENANT_WALLET',
        amountPaise,
        orderId: order.id,
        createdById: user.userId,
        createdByName: me?.name ?? null,
      },
    });
    return {
      orderId: order.id,
      keyId: gateway.keyId,
      amountPaise,
      currency: 'INR',
      name: 'Railivo',
      description: `Money for ${tenant.name}'s Railivo wallet`,
      prefill: {
        name: me?.name ?? null,
        email: me?.email ?? null,
        contact: me?.phone?.replace(/^\+91/, '') ?? null,
      },
    };
  }

  /** The payment window finished: check Razorpay's signature, then credit the wallet. */
  async confirm(
    user: CurrentUserContext,
    input: OnlinePaymentConfirmInput,
  ): Promise<TenantWalletDto> {
    const gateway = this.require();
    if (!gateway.checkPayment(input.orderId, input.paymentId, input.signature)) {
      throw new BadRequestException(
        'The payment could not be verified. If money was taken, it is credited once Razorpay confirms it.',
      );
    }
    const payment = await this.prisma.onlinePayment.findUnique({
      where: { orderId: input.orderId },
    });
    if (!payment || payment.tenantId !== user.tenantId)
      throw new NotFoundException('Payment not found');
    await this.credit(input.orderId, input.paymentId, user.userId);
    return this.billing.wallet(user.tenantId);
  }

  /**
   * Razorpay tells the server a payment was captured, e.g. when the payer closed the window
   * early. Only bodies signed with the webhook secret count. Crediting is once per payment.
   */
  async webhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<void> {
    const gateway = this.require();
    if (!rawBody || !signature || !gateway.checkWebhook(rawBody, signature)) {
      throw new BadRequestException('Bad signature');
    }
    const body = JSON.parse(rawBody.toString('utf8')) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string } } };
    };
    const p = body.payload?.payment?.entity;
    if (body.event !== 'payment.captured' || !p?.id || !p.order_id) return;
    await this.credit(p.order_id, p.id, null);
  }

  /** Marks the order paid and credits the wallet, once, whichever of the two calls comes first. */
  private async credit(orderId: string, paymentId: string, userId: string | null) {
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.onlinePayment.findUnique({ where: { orderId } });
      if (!payment) return;
      const { count } = await tx.onlinePayment.updateMany({
        where: { orderId, status: 'CREATED' },
        data: { status: 'PAID', paymentId, paidAt: new Date() },
      });
      if (!count) return;
      await this.billing.creditOnline(tx, payment.tenantId, payment.amountPaise, paymentId);
      await this.audit.record(
        {
          tenantId: payment.tenantId,
          actorUserId: userId,
          action: 'online_payment.credited',
          entityType: 'OnlinePayment',
          entityId: payment.id,
          data: toJson({
            orderId,
            paymentId,
            amountPaise: payment.amountPaise,
            by: userId ? 'WINDOW' : 'WEBHOOK',
          }),
        },
        tx,
      );
    });
  }

  private require(): PaymentGateway {
    if (!this.gateway) {
      throw new ServiceUnavailableException('Online payment is not set up yet');
    }
    return this.gateway;
  }
}
