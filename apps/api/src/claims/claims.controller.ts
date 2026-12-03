import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  ADMIN_PANEL_ROLES,
  CLAIM_STATUSES,
  type ClaimDto,
  type ClaimInput,
  type ClaimInvestigateInput,
  type ClaimRejectInput,
  type ClaimSettleInput,
  type ClaimStatus,
  claimInputSchema,
  claimInvestigateSchema,
  claimRejectSchema,
  claimSettleSchema,
  PHOTO_MAX_BYTES,
  type PhotoMeta,
  PORTAL_ROLES,
  type PortalClaimDto,
  type PublicPhotoDto,
  photoMetaSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PhotosService, type UploadedImage } from '../photos/photos.service';
import { Feature } from '../platform/feature.guard';
import { PortalService } from '../portal/portal.service';
import { ClaimsService } from './claims.service';

/** One photo per request, like bilty photos (decision 0052). */
const upload = FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });

/**
 * Claims in the office (decision 0051): who can see bilties sees them, who can edit bilties raises
 * and looks into them, and settling or rejecting one needs Bilties: Full.
 */
@Controller('claims')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:VIEW')
export class ClaimsController {
  constructor(
    private readonly claims: ClaimsService,
    private readonly photos: PhotosService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
    @Query('biltyId') biltyId?: string,
  ): Promise<ClaimDto[]> {
    if (biltyId && /^[0-9a-f-]{36}$/i.test(biltyId)) return this.claims.forBilty(user, biltyId);
    return this.claims.list(
      user,
      CLAIM_STATUSES.includes(status as ClaimStatus) ? (status as ClaimStatus) : undefined,
    );
  }

  /** How many wait for the office, for the menu badge. Before ':id' so it isn't read as one. */
  @Get('open-count')
  async openCount(@CurrentUser() user: CurrentUserContext): Promise<{ count: number }> {
    return { count: await this.claims.openCount(user) };
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClaimDto> {
    return this.claims.get(user, id);
  }

  @Get(':id/photos')
  async listPhotos(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublicPhotoDto[]> {
    await this.claims.get(user, id);
    return this.photos.forClaim(user.tenantId, id);
  }

  @Post(':id/photos')
  @Can('bilties:EDIT')
  @UseInterceptors(upload)
  addPhoto(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body(new ZodValidationPipe(photoMetaSchema)) body: PhotoMeta,
  ): Promise<PublicPhotoDto> {
    return this.photos.addToClaim(user, id, file, body);
  }

  @Post()
  @Can('bilties:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(claimInputSchema)) body: ClaimInput,
  ): Promise<ClaimDto> {
    return this.claims.create(user, body);
  }

  @Post(':id/investigate')
  @HttpCode(200)
  @Can('bilties:EDIT')
  investigate(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(claimInvestigateSchema)) body: ClaimInvestigateInput,
  ): Promise<ClaimDto> {
    return this.claims.investigate(user, id, body);
  }

  @Post(':id/settle')
  @HttpCode(200)
  @Can('bilties:FULL')
  settle(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(claimSettleSchema)) body: ClaimSettleInput,
  ): Promise<ClaimDto> {
    return this.claims.settle(user, id, body);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Can('bilties:FULL')
  reject(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(claimRejectSchema)) body: ClaimRejectInput,
  ): Promise<ClaimDto> {
    return this.claims.reject(user, id, body);
  }
}

/** A customer's claims on their own shipments, from their portal (decision 0051). */
@Feature('customerPortal')
@Controller('portal/claims')
@Roles(...PORTAL_ROLES)
@Can('bilties:VIEW')
export class PortalClaimsController {
  constructor(
    private readonly claims: ClaimsService,
    private readonly portal: PortalService,
    private readonly photos: PhotosService,
  ) {}

  @Get(':id/photos')
  async listPhotos(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublicPhotoDto[]> {
    const party = await this.portal.myParty(user);
    const [mine] = await this.claims.forParty(user.tenantId, party.id, id);
    if (!mine) throw new NotFoundException('Claim not found');
    return this.photos.forClaim(user.tenantId, id);
  }

  @Post(':id/photos')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(upload)
  async addPhoto(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body(new ZodValidationPipe(photoMetaSchema)) body: PhotoMeta,
  ): Promise<PublicPhotoDto> {
    const party = await this.portal.myParty(user);
    return this.photos.addToClaim(user, id, file, body, party.id);
  }

  @Get()
  async list(@CurrentUser() user: CurrentUserContext): Promise<PortalClaimDto[]> {
    const party = await this.portal.myParty(user);
    return this.claims.forParty(user.tenantId, party.id);
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(claimInputSchema)) body: ClaimInput,
  ): Promise<PortalClaimDto> {
    const party = await this.portal.myParty(user);
    return this.claims.createFromPortal(user, party.id, body);
  }
}
