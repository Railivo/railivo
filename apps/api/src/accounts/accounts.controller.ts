import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type ExpenseHeadsDto,
  type LedgerDto,
  type LedgerInput,
  type LedgerOption,
  type LedgerStatementDto,
  ledgerInputSchema,
  lineClearSchema,
  type ReconciliationDto,
  type TdsRegisterDto,
  type TrialBalanceDto,
  VOUCHER_TYPES,
  type VoucherDto,
  type VoucherInput,
  type VoucherType,
  voucherInputSchema,
  voucherReverseSchema,
} from '@railivo/shared';
import type { Response } from 'express';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { AccountsService } from './accounts.service';
import { BooksService } from './books.service';
import { PostingsService } from './postings.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const monthStart = () => `${today().slice(0, 8)}01`;

/** The accounts book (docs/PLAN.md 5.11, 3I-3), its own permission area. */
@Feature('accounts')
@Controller('accounts')
@Roles(...ADMIN_PANEL_ROLES)
@Can('accounts:VIEW')
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly postings: PostingsService,
    private readonly books: BooksService,
  ) {}

  /* ----- Bank reconciliation, reports, Tally (3I-3c) ----- */

  @Get('ledgers/:id/reconciliation')
  reconciliation(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('asOn') asOn?: string,
  ): Promise<ReconciliationDto> {
    return this.books.reconciliation(user, id, asOn && DATE.test(asOn) ? asOn : today());
  }

  @Post('lines/:id/clear')
  @Can('accounts:EDIT')
  @HttpCode(204)
  async clear(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(lineClearSchema)) body: { clearedOn: string | null },
  ): Promise<void> {
    await this.books.clearLine(user, id, body.clearedOn);
  }

  @Get('expenses')
  expenses(
    @CurrentUser() user: CurrentUserContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<ExpenseHeadsDto> {
    return this.books.expenseHeads(
      user,
      from && DATE.test(from) ? from : monthStart(),
      to && DATE.test(to) ? to : today(),
    );
  }

  @Get('tds')
  tds(
    @CurrentUser() user: CurrentUserContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<TdsRegisterDto> {
    return this.books.tdsRegister(
      user,
      from && DATE.test(from) ? from : monthStart(),
      to && DATE.test(to) ? to : today(),
    );
  }

  /** Tally XML: the ledgers (masters) or the vouchers of a period, as a file. */
  @Get('tally/:kind')
  @Can('accounts:FULL')
  async tally(
    @CurrentUser() user: CurrentUserContext,
    @Param('kind') kind: string,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('company') company?: string,
  ): Promise<void> {
    if (kind !== 'masters' && kind !== 'vouchers') throw new NotFoundException();
    const f = from && DATE.test(from) ? from : monthStart();
    const t = to && DATE.test(to) ? to : today();
    const body = await this.books.tallyXml(
      user,
      kind,
      f,
      t,
      company?.trim().slice(0, 100) || undefined,
    );
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tally-${kind}-${f}-to-${t}.xml"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(body);
  }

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

  /** The ledger of a customer, agent or leaseholder (made if it has none yet). */
  @Get('ledgers/for')
  recordLedger(
    @CurrentUser() user: CurrentUserContext,
    @Query('partyId') partyId?: string,
    @Query('agentId') agentId?: string,
    @Query('leaseholderId') leaseholderId?: string,
  ): Promise<{ id: string }> {
    const id = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);
    const who = { partyId: id(partyId), agentId: id(agentId), leaseholderId: id(leaseholderId) };
    if (!who.partyId && !who.agentId && !who.leaseholderId) throw new NotFoundException();
    return this.accounts.recordLedger(user, who);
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
