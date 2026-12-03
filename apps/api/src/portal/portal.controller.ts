import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ADMIN_PANEL_ROLES,
  type InvoiceListItem,
  LEASEHOLDER_AREA_ROLES,
  type LeaseholderAreaDto,
  type PartyAddressDto,
  type PartyAddressInput,
  PORTAL_ROLES,
  PORTAL_STAGES,
  type PortalBillDto,
  type PortalBiltyDto,
  type PortalBiltyRow,
  type PortalBookAgainDto,
  type PortalBookingInput,
  type PortalBulkBookingInput,
  type PortalOverviewDto,
  type PortalRequestDto,
  type PortalStage,
  type PortalUserCreatedDto,
  type PortalUserDto,
  type PortalUserInput,
  type PublicQuoteDto,
  type PublicQuoteInput,
  partyAddressInputSchema,
  portalBookingSchema,
  portalBulkBookingSchema,
  portalUserInputSchema,
  publicQuoteSchema,
  type StationRef,
  type WorkResponseInput,
  workResponseSchema,
} from '@railivo/shared';
import { z } from 'zod';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { InvoicesService } from '../invoices/invoices.service';
import { Feature } from '../platform/feature.guard';
import { RequirementsService } from '../requirements/requirements.service';
import { SettingsService } from '../settings/settings.service';
import { LeaseholderAreaService } from './leaseholder-area.service';
import { PortalService } from './portal.service';

/** The office decides which of a customer's people can log in (decision 0038). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
@Can('parties:VIEW')
export class PortalUsersController {
  constructor(
    private readonly portal: PortalService,
    private readonly requirements: RequirementsService,
  ) {}

  @Get('parties/:id/portal-users')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalUserDto[]> {
    return this.portal.listUsers(user.tenantId, { kind: 'PARTY', id });
  }

  /** Logins are access, so making them needs the users area, not just customers. */
  @Feature('customerPortal')
  @Post('parties/:id/portal-users')
  @Can('users:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(portalUserInputSchema)) body: PortalUserInput,
  ): Promise<PortalUserCreatedDto> {
    return this.portal.createUser(user, { kind: 'PARTY', id }, body);
  }

  /** Leaseholder logins (decision 0041): seen with the masters, made with the users area. */
  /** The customer's saved pickup places, so the office sees what they see. */
  @Get('parties/:id/addresses')
  partyAddresses(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PartyAddressDto[]> {
    return this.portal.addressesOf(user.tenantId, id);
  }

  /** The customer's requests from their portal, newest first. */
  @Get('parties/:id/requests')
  @Can('bilties:VIEW')
  partyRequests(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalRequestDto[]> {
    return this.requirements.forPartyAsOffice(user, id);
  }

  @Get('leaseholders/:id/logins')
  @Can('masters:VIEW')
  listLeaseholderLogins(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalUserDto[]> {
    return this.portal.listUsers(user.tenantId, { kind: 'LEASEHOLDER', id });
  }

  @Post('leaseholders/:id/logins')
  @Can('users:EDIT')
  createLeaseholderLogin(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(portalUserInputSchema)) body: PortalUserInput,
  ): Promise<PortalUserCreatedDto> {
    return this.portal.createUser(user, { kind: 'LEASEHOLDER', id }, body);
  }

  @Post('portal-users/:id/reset-password')
  @HttpCode(200)
  @Can('users:EDIT')
  reset(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalUserCreatedDto> {
    return this.portal.resetPassword(user, id);
  }

  @Post('portal-users/:id/active')
  @HttpCode(200)
  @Can('users:EDIT')
  setActive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(z.object({ isActive: z.boolean() }))) body: { isActive: boolean },
  ): Promise<PortalUserDto> {
    return this.portal.setActive(user, id, body.isActive);
  }
}

/** What a logged-in customer sees: only their own bilties and requests (decisions 0038, 0039). */
@Feature('customerPortal')
@Controller('portal')
@Roles(...PORTAL_ROLES)
@Can('bilties:VIEW')
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly requirements: RequirementsService,
    private readonly invoices: InvoicesService,
    private readonly settings: SettingsService,
  ) {}

  @Get('stations')
  stations(@CurrentUser() user: CurrentUserContext): Promise<StationRef[]> {
    return this.requirements.activeStations(user.tenantId);
  }

  @Post('quote')
  @HttpCode(200)
  quote(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(publicQuoteSchema)) q: PublicQuoteInput,
  ): Promise<PublicQuoteDto> {
    return this.requirements.quote(user.tenantId, q);
  }

  @Get('addresses')
  addresses(@CurrentUser() user: CurrentUserContext): Promise<PartyAddressDto[]> {
    return this.portal.addresses(user);
  }

  @Post('addresses')
  addAddress(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(partyAddressInputSchema)) body: PartyAddressInput,
  ): Promise<PartyAddressDto> {
    return this.portal.addAddress(user, body);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  async removeAddress(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.portal.removeAddress(user, id);
  }

  /** Their bills (decision 0046): never cancelled ones, never another customer's. */
  @Get('bills')
  async bills(@CurrentUser() user: CurrentUserContext): Promise<InvoiceListItem[]> {
    const party = await this.portal.myParty(user);
    const rows = await this.invoices.list(user, { partyId: party.id });
    return rows.filter((r) => r.status !== 'CANCELLED');
  }

  @Get('bills/:id')
  async bill(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalBillDto> {
    const party = await this.portal.myParty(user);
    const invoice = await this.invoices.get(user, id);
    if (invoice.party.id !== party.id || invoice.status === 'CANCELLED') {
      throw new NotFoundException('Bill not found');
    }
    const [company, branches] = await Promise.all([
      this.settings.getProfile(user.tenantId),
      this.settings.listBranches(user.tenantId),
    ]);
    return { invoice, company, branch: branches.find((b) => b.id === invoice.branch.id) ?? null };
  }

  /** A past request's details, to book it again. Only their own. */
  @Get('requests/:id/again')
  async bookAgain(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalBookAgainDto> {
    const party = await this.portal.myParty(user);
    return this.requirements.bookAgain(user.tenantId, party.id, id);
  }

  @Get('requests')
  async requests(@CurrentUser() user: CurrentUserContext): Promise<PortalRequestDto[]> {
    const party = await this.portal.myParty(user);
    return this.requirements.forParty(user.tenantId, party.id);
  }

  /** A booking request: it reaches the office first, which confirms and books it. */
  @Post('requests')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async request(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(portalBookingSchema)) body: PortalBookingInput,
  ): Promise<PortalRequestDto> {
    const party = await this.portal.myParty(user);
    return this.requirements.createFromPortal(user, party, body);
  }

  /** Many booking requests from one file (decision 0055). */
  @Post('requests/bulk')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async requestMany(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(portalBulkBookingSchema)) body: PortalBulkBookingInput,
  ): Promise<PortalRequestDto[]> {
    const party = await this.portal.myParty(user);
    return this.requirements.createManyFromPortal(user, party, body.rows);
  }

  @Get('overview')
  overview(@CurrentUser() user: CurrentUserContext): Promise<PortalOverviewDto> {
    return this.portal.overview(user);
  }

  @Get('bilties')
  bilties(
    @CurrentUser() user: CurrentUserContext,
    @Query('stage') stage?: string,
  ): Promise<PortalBiltyRow[]> {
    return this.portal.bilties(
      user,
      PORTAL_STAGES.includes(stage as PortalStage) ? (stage as PortalStage) : undefined,
    );
  }

  /** A bilty they sent, to book it again (decision 0047). */
  @Get('bilties/:id/again')
  biltyAgain(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalBookAgainDto> {
    return this.portal.biltyAgain(user, id);
  }

  @Get('bilties/:id')
  bilty(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PortalBiltyDto> {
    return this.portal.bilty(user, id);
  }
}

/** A signed-in leaseholder's own work and loads (decision 0041). */
@Controller('leaseholder-area')
@Roles(...LEASEHOLDER_AREA_ROLES)
@Can('loads:VIEW')
export class LeaseholderAreaController {
  constructor(private readonly area: LeaseholderAreaService) {}

  @Get('overview')
  overview(@CurrentUser() user: CurrentUserContext): Promise<LeaseholderAreaDto> {
    return this.area.overview(user);
  }

  /** Accept work given to them, or give it back to the office with a reason. */
  @Post('work/:id/respond')
  @HttpCode(204)
  async respond(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(workResponseSchema)) body: WorkResponseInput,
  ): Promise<void> {
    await this.area.respond(user, id, body);
  }
}
