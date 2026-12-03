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
  PORTAL_ROLES,
  WALLET_HOLDERS,
  type WalletCreditInput,
  type WalletDto,
  type WalletHolder,
  type WalletSummaryDto,
  type WalletTopUpInput,
  walletCreditSchema,
  walletEntryCancelSchema,
  walletTopUpSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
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

/** A customer's own wallet, in their portal. */
@Controller('portal')
@Roles(...PORTAL_ROLES)
@Can('bilties:VIEW')
export class PortalWalletController {
  constructor(private readonly wallets: WalletsService) {}

  @Get('wallet')
  mine(@CurrentUser() user: CurrentUserContext): Promise<WalletDto> {
    return this.wallets.mine(user, 'PARTY');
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
