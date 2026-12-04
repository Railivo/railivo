import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ADMIN_PANEL_ROLES,
  type OnlineOrderDto,
  type OnlinePaymentConfirmInput,
  type OnlinePaymentsStatusDto,
  type OnlineTopUpInput,
  onlinePaymentConfirmSchema,
  onlineTopUpSchema,
  type TenantWalletDto,
} from '@railivo/shared';
import type { Request } from 'express';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PaymentsService } from './payments.service';

/** A company adds money to its Railivo wallet online (decision 0078). */
@Controller('billing/online')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:EDIT')
export class OnlinePaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @Can('settings:VIEW')
  status(): OnlinePaymentsStatusDto {
    return this.payments.status();
  }

  @Post('orders')
  start(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(onlineTopUpSchema)) body: OnlineTopUpInput,
  ): Promise<OnlineOrderDto> {
    return this.payments.startWalletTopUp(user, body.amountPaise);
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(onlinePaymentConfirmSchema)) body: OnlinePaymentConfirmInput,
  ): Promise<TenantWalletDto> {
    return this.payments.confirm(user, body);
  }
}

/** Razorpay's server-to-server notice of a captured payment; checked by its signature. */
@Controller('public/razorpay')
export class RazorpayWebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('webhook')
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
  ): Promise<{ ok: true }> {
    await this.payments.webhook(req.rawBody, signature);
    return { ok: true };
  }
}
