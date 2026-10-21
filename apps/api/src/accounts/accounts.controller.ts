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
  type LedgerDto,
  type LedgerInput,
  type LedgerOption,
  type LedgerStatementDto,
  ledgerInputSchema,
  type TrialBalanceDto,
  VOUCHER_TYPES,
  type VoucherDto,
  type VoucherInput,
  type VoucherType,
  voucherInputSchema,
  voucherReverseSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AccountsService } from './accounts.service';
import { PostingsService } from './postings.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const monthStart = () => `${today().slice(0, 8)}01`;

/** The accounts book (docs/PLAN.md 5.11, 3I-3), its own permission area. */
@Controller('accounts')
@Roles(...ADMIN_PANEL_ROLES)
@Can('accounts:VIEW')
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly postings: PostingsService,
  ) {}

  /**
   * Posts vouchers for bilties, payments, remittances, loading charges and notes recorded
   * before the accounts book, or missed. Safe to run again: nothing is posted twice.
   */
  @Post('sync')
  @Can('accounts:FULL')
  @HttpCode(200)
  sync(
    @CurrentUser() user: CurrentUserContext,
  ): Promise<{ posted: number; reversed: number; unchanged: number }> {
    return this.postings.syncAll({ tenantId: user.tenantId, userId: user.userId });
  }

  @Get('ledgers')
  ledgers(@CurrentUser() user: CurrentUserContext): Promise<LedgerDto[]> {
    return this.accounts.listLedgers(user);
  }

  @Get('ledger-options')
  options(@CurrentUser() user: CurrentUserContext): Promise<LedgerOption[]> {
    return this.accounts.ledgerOptions(user);
  }

  @Post('ledgers')
  @Can('accounts:EDIT')
  createLedger(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(ledgerInputSchema)) body: LedgerInput,
  ): Promise<LedgerDto> {
    return this.accounts.createLedger(user, body);
  }

  /** Changing a ledger (including its opening balance) changes the books: full access. */
  @Put('ledgers/:id')
  @Can('accounts:FULL')
  updateLedger(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ledgerInputSchema)) body: LedgerInput,
  ): Promise<LedgerDto> {
    return this.accounts.updateLedger(user, id, body);
  }

  @Get('ledgers/:id/statement')
  statement(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<LedgerStatementDto> {
    return this.accounts.statement(
      user,
      id,
      from && DATE.test(from) ? from : monthStart(),
      to && DATE.test(to) ? to : today(),
    );
  }

  @Get('trial-balance')
  trialBalance(
    @CurrentUser() user: CurrentUserContext,
    @Query('asOn') asOn?: string,
  ): Promise<TrialBalanceDto> {
    return this.accounts.trialBalance(user, asOn && DATE.test(asOn) ? asOn : today());
  }

  @Get('vouchers')
  dayBook(
    @CurrentUser() user: CurrentUserContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('type') type?: string,
  ): Promise<VoucherDto[]> {
    return this.accounts.dayBook(user, {
      from: from && DATE.test(from) ? from : today(),
      to: to && DATE.test(to) ? to : today(),
      type: VOUCHER_TYPES.includes(type as VoucherType) ? (type as VoucherType) : undefined,
    });
  }

  @Get('vouchers/:id')
  voucher(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<VoucherDto> {
    return this.accounts.getVoucher(user, id);
  }

  @Post('vouchers')
  @Can('accounts:EDIT')
  createVoucher(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(voucherInputSchema)) body: VoucherInput,
  ): Promise<VoucherDto> {
    return this.accounts.createVoucher(user, body);
  }

  @Post('vouchers/:id/reverse')
  @Can('accounts:FULL')
  reverse(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(voucherReverseSchema)) body: { reason: string; date?: string },
  ): Promise<VoucherDto> {
    return this.accounts.reverseVoucher(user, id, body);
  }
}
