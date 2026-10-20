import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type BillableBilty,
  INVOICE_STATUSES,
  type InvoiceDto,
  type InvoiceInput,
  type InvoiceListItem,
  type InvoicePaymentInput,
  type InvoiceStatus,
  invoiceCancelSchema,
  invoiceInputSchema,
  invoicePaymentSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { InvoicesService } from './invoices.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** Bills to credit (TBB) customers (docs/PLAN.md 5.11). Money, so the deliveries area. */
@Controller('invoices')
@Roles(...ADMIN_PANEL_ROLES)
@Can('deliveries:VIEW')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
    @Query('partyId') partyId?: string,
    @Query('fy') fy?: string,
  ): Promise<InvoiceListItem[]> {
    return this.invoices.list(user, {
      status: INVOICE_STATUSES.includes(status as InvoiceStatus)
        ? (status as InvoiceStatus)
        : undefined,
      partyId: partyId && UUID.test(partyId) ? partyId : undefined,
      fy: fy && /^\d{2}-\d{2}$/.test(fy) ? fy : undefined,
    });
  }

  @Get('billable')
  @Can('deliveries:EDIT')
  billable(
    @CurrentUser() user: CurrentUserContext,
    @Query('partyId', ParseUUIDPipe) partyId: string,
    @Query('branchId', ParseUUIDPipe) branchId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ): Promise<BillableBilty[]> {
    const today = new Date().toISOString().slice(0, 10);
    return this.invoices.billable(user, {
      partyId,
      branchId,
      from: DATE.test(from ?? '') ? from : '2000-01-01',
      to: DATE.test(to ?? '') ? to : today,
    });
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvoiceDto> {
    return this.invoices.get(user, id);
  }

  @Post()
  @Can('deliveries:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(invoiceInputSchema)) body: InvoiceInput,
  ): Promise<InvoiceDto> {
    return this.invoices.create(user, body);
  }

  @Post(':id/payments')
  @Can('deliveries:EDIT')
  pay(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(invoicePaymentSchema)) body: InvoicePaymentInput,
  ): Promise<InvoiceDto> {
    return this.invoices.pay(user, id, body);
  }

  @Post(':id/cancel')
  @Can('deliveries:FULL')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(invoiceCancelSchema)) body: { reason: string },
  ): Promise<InvoiceDto> {
    return this.invoices.cancel(user, id, body.reason);
  }
}
