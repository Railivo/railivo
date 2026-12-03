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
  AGENT_AREA_ROLES,
  type BiltyWalletDto,
  PORTAL_ROLES,
  WALLET_HOLDERS,
  type WalletCreditInput,
  type WalletDto,
  type WalletHolder,
  type WalletPaymentInput,
  type WalletSummaryDto,
  type WalletTopUpInput,
  walletCreditSchema,
  walletEntryCancelSchema,
  walletPaymentSchema,
  walletTopUpSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { PortalService } from '../portal/portal.service';
import { WalletsService } from './wallets.service';

const holderOf = (v?: string): WalletHolder | undefined =>
  WALLET_HOLDERS.includes(v as WalletHolder) ? (v as WalletHolder) : undefined;

/** Wallets of agents and customers, kept by the office (decision 0067): an accounts task. */
@Controller('wallets')
@Roles(...ADMIN_PANEL_ROLES)
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Get()
  @Can('accounts:VIEW')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('holder') holder?: string,
  ): Promise<WalletSummaryDto[]> {
    return this.wallets.list(user.tenantId, holderOf(holder));
  }

  @Get(':holder/:holderId')
  @Can('accounts:VIEW')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('holder') holder: string,
    @Param('holderId', ParseUUIDPipe) holderId: string,
  ): Promise<WalletDto> {
    return this.wallets.get(user.tenantId, holderOf(holder) ?? 'PARTY', holderId);
  }

  @Post('entries')
  @Can('accounts:EDIT')
  topUp(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(walletTopUpSchema)) body: WalletTopUpInput,
  ): Promise<WalletDto> {
    return this.wallets.topUp(user, body);
  }

  @Post('entries/:id/cancel')
  @Can('accounts:FULL')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(walletEntryCancelSchema)) body: { reason: string },
  ): Promise<WalletDto> {
    return this.wallets.cancel(user, id, body.reason);
  }

  @Put('credit')
  @Can('accounts:FULL')
  credit(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(walletCreditSchema)) body: WalletCreditInput,
  ): Promise<WalletDto> {
    return this.wallets.setCredit(user, body);
  }
}

/** Paying a bilty from its customer's wallet, in the office (decision 0068). */
@Controller('bilties')
@Roles(...ADMIN_PANEL_ROLES)
export class BiltyWalletController {
  constructor(private readonly wallets: WalletsService) {}

  @Get(':id/wallet')
  @Can('deliveries:VIEW')
  option(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyWalletDto | null> {
    return this.wallets.forBilty(user, id);
  }

  @Post(':id/wallet-payment')
  @Can('deliveries:EDIT')
  pay(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(walletPaymentSchema)) body: WalletPaymentInput,
  ): Promise<BiltyWalletDto | null> {
    return this.wallets.payBilty(user, id, body);
  }

  @Post('wallet-payments/:entryId/undo')
  @Can('deliveries:FULL')
  @HttpCode(200)
  undo(
    @CurrentUser() user: CurrentUserContext,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body(new ZodValidationPipe(walletEntryCancelSchema)) body: { reason: string },
  ): Promise<BiltyWalletDto | null> {
    return this.wallets.undoBiltyPayment(user, entryId, body.reason);
  }
}

/** Paying a whole bill from its customer's wallet, in the office (decision 0070). */
@Controller('invoices')
@Roles(...ADMIN_PANEL_ROLES)
export class InvoiceWalletController {
  constructor(private readonly wallets: WalletsService) {}

  @Get(':id/wallet')
  @Can('deliveries:VIEW')
  option(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyWalletDto> {
    return this.wallets.forInvoice(user, id);
  }

  @Post(':id/wallet-payment')
  @Can('deliveries:EDIT')
  pay(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyWalletDto> {
    return this.wallets.payInvoice(user, id);
  }
}

/** A customer's own wallet, in their portal, and paying their bilties from it. */
@Feature('customerPortal')
@Controller('portal')
@Roles(...PORTAL_ROLES)
@Can('bilties:VIEW')
export class PortalWalletController {
  constructor(
    private readonly wallets: WalletsService,
    private readonly portal: PortalService,
  ) {}

  @Get('wallet')
  mine(@CurrentUser() user: CurrentUserContext): Promise<WalletDto> {
    return this.wallets.mine(user, 'PARTY');
  }

  @Get('bilties/:id/wallet')
  async option(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyWalletDto | null> {
    const party = await this.portal.myParty(user);
    return this.wallets.forBilty(user, id, party.id);
  }

  @Get('bills/:id/wallet')
  async billOption(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyWalletDto> {
    const party = await this.portal.myParty(user);
    return this.wallets.forInvoice(user, id, party.id);
  }

  @Post('bills/:id/wallet-payment')
  async payBill(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyWalletDto> {
    const party = await this.portal.myParty(user);
    return this.wallets.payInvoice(user, id, party.id);
  }

  @Post('bilties/:id/wallet-payment')
  async pay(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(walletPaymentSchema)) body: WalletPaymentInput,
  ): Promise<BiltyWalletDto | null> {
    const party = await this.portal.myParty(user);
    return this.wallets.payBilty(user, id, body, party.id);
  }
}

/** An agent's own wallet, in the agent area. */
@Controller('agent')
@Roles(...AGENT_AREA_ROLES)
@Can('deliveries:VIEW')
export class AgentWalletController {
  constructor(private readonly wallets: WalletsService) {}

  @Get('wallet')
  mine(@CurrentUser() user: CurrentUserContext): Promise<WalletDto> {
    return this.wallets.mine(user, 'AGENT');
  }
}
