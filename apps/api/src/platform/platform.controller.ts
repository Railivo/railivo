import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type BillingDto,
  chargeMonthSchema,
  customDomainSchema,
  type PlanDto,
  type PlanInput,
  type PlatformTenantDto,
  planInputSchema,
  type SubscriptionInvoiceDto,
  type TenantPlanInput,
  type TenantWalletDto,
  type TenantWalletEntryInput,
  tenantCreditSchema,
  tenantPlanSchema,
  tenantWalletEntrySchema,
  walletEntryCancelSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PlansService } from './plans.service';
import { TenantBillingService } from './tenant-billing.service';

/**
 * The platform: plans and the companies using Railivo (decision 0072). Every route also checks
 * that the caller is a super admin of the platform company.
 */
@Controller('platform')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:EDIT')
export class PlatformController {
  constructor(
    private readonly plans: PlansService,
    private readonly billing: TenantBillingService,
  ) {}

  @Get('plans')
  async listPlans(@CurrentUser() user: CurrentUserContext): Promise<PlanDto[]> {
    await this.plans.assertPlatform(user);
    return this.plans.plans();
  }

  @Put('plans')
  savePlan(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(planInputSchema)) body: PlanInput,
  ): Promise<PlanDto> {
    return this.plans.savePlan(user, body);
  }

  @Get('tenants')
  tenants(@CurrentUser() user: CurrentUserContext): Promise<PlatformTenantDto[]> {
    return this.plans.tenants(user);
  }

  @Put('tenants/:id/plan')
  setPlan(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(tenantPlanSchema)) body: TenantPlanInput,
  ): Promise<PlatformTenantDto> {
    return this.plans.setTenantPlan(user, id, body);
  }

  /** A company's own web address (decision 0076). */
  @Put('tenants/:id/domain')
  setDomain(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customDomainSchema)) body: { customDomain: string | null },
  ): Promise<PlatformTenantDto> {
    return this.plans.setDomain(user, id, body.customDomain);
  }

  /* ----- Company wallets (decision 0073) ----- */

  @Get('tenants/:id/wallet')
  async wallet(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TenantWalletDto> {
    await this.plans.assertPlatform(user);
    return this.billing.wallet(id);
  }

  @Post('tenants/:id/wallet/entries')
  addEntry(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(tenantWalletEntrySchema)) body: TenantWalletEntryInput,
  ): Promise<TenantWalletDto> {
    return this.billing.addEntry(user, id, body);
  }

  @Put('tenants/:id/wallet/credit')
  credit(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(tenantCreditSchema)) body: { creditLimitPaise: number | null },
  ): Promise<TenantWalletDto> {
    return this.billing.setCredit(user, id, body.creditLimitPaise);
  }

  @Post('wallet-entries/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(walletEntryCancelSchema)) body: { reason: string },
  ): Promise<TenantWalletDto> {
    return this.billing.cancelEntry(user, id, body.reason);
  }

  /* ----- Subscription invoices (decision 0077) ----- */

  @Get('invoices')
  async invoices(
    @CurrentUser() user: CurrentUserContext,
    @Query('tenantId') tenantId?: string,
  ): Promise<SubscriptionInvoiceDto[]> {
    await this.plans.assertPlatform(user);
    return this.billing.invoices(tenantId ? { tenantId } : {});
  }

  @Post('invoices/:id/cancel')
  @HttpCode(200)
  cancelInvoice(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(walletEntryCancelSchema)) body: { reason: string },
  ): Promise<SubscriptionInvoiceDto> {
    return this.billing.cancelInvoice(user, id, body.reason);
  }

  /** Charges a month now, rather than waiting for the hourly check. Safe to repeat. */
  @Post('charge')
  @HttpCode(200)
  charge(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(chargeMonthSchema)) body: { month: string },
  ): Promise<{ month: string; charged: number }> {
    return this.billing.chargeMonth(body.month, user);
  }
}

/** A company's own plan and use (Settings → Plan and billing). */
@Controller('billing')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:VIEW')
export class BillingController {
  constructor(
    private readonly plans: PlansService,
    private readonly wallets: TenantBillingService,
  ) {}

  @Get()
  async billing(@CurrentUser() user: CurrentUserContext): Promise<BillingDto> {
    const [b, wallet] = await Promise.all([
      this.plans.billing(user.tenantId),
      this.wallets.wallet(user.tenantId),
    ]);
    return { ...b, wallet };
  }

  /** The company's own invoices from Railivo (decision 0077). */
  @Get('invoices')
  invoices(@CurrentUser() user: CurrentUserContext): Promise<SubscriptionInvoiceDto[]> {
    return this.wallets.invoices({ tenantId: user.tenantId });
  }

  /** One invoice: the company's own, or any for the platform. */
  @Get('invoices/:id')
  invoice(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SubscriptionInvoiceDto> {
    return this.wallets.invoice(user, id);
  }
}
