import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ADMIN_PANEL_ROLES,
  AGENT_AREA_ROLES,
  PHOTO_CATEGORIES,
  PHOTO_MAX_BYTES,
  type PhotoCategory,
  type PhotoDto,
  type PhotoMeta,
  photoMetaSchema,
  photoRemoveSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PhotosService, type UploadedImage } from './photos.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;
/** One photo per request: the browser shrinks each and sends them one after another. */
const upload = FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });

/** Photos on bilties and loads from the office (docs/PLAN.md 5.10). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Post('bilties/:id/photos')
  @Can('bilties:EDIT')
  @UseInterceptors(upload)
  addToBilty(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body(new ZodValidationPipe(photoMetaSchema)) body: PhotoMeta,
  ): Promise<PhotoDto> {
    return this.photos.addToBilty(user, id, file, body);
  }

  @Post('loads/:id/photos')
  @Can('loads:EDIT')
  @UseInterceptors(upload)
  addToLoad(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body(new ZodValidationPipe(photoMetaSchema)) body: PhotoMeta,
  ): Promise<PhotoDto> {
    return this.photos.addToLoad(user, id, file, body);
  }

  @Get('photos')
  @Can('bilties:VIEW')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('biltyId') biltyId?: string,
    @Query('loadId') loadId?: string,
    @Query('category') category?: string,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
    @Query('before') before?: string,
  ): Promise<PhotoDto[]> {
    const id = (v?: string) => (v && UUID.test(v) ? v : undefined);
    return this.photos.list(user, {
      biltyId: id(biltyId),
      loadId: id(loadId),
      category: PHOTO_CATEGORIES.includes(category as PhotoCategory)
        ? (category as PhotoCategory)
        : undefined,
      branchId: id(branchId),
      from: from && DATE.test(from) ? from : undefined,
      to: to && DATE.test(to) ? to : undefined,
      q: q?.trim().slice(0, 40) || undefined,
      before: id(before),
    });
  }

  @Post('photos/:id/remove')
  @Can('bilties:EDIT')
  @HttpCode(200)
  remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(photoRemoveSchema)) body: { reason: string },
  ): Promise<PhotoDto> {
    return this.photos.remove(user, id, body.reason);
  }
}

/**
 * Photos from agents and their station staff, on bilties and loads at their stations or hubs
 * (docs/PLAN.md 5.10). POD photos taken here are what the delivery step checks for.
 */
@Controller('agent')
@Roles(...AGENT_AREA_ROLES)
@Can('bilties:VIEW')
export class AgentPhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Post('bilties/:id/photos')
  @UseInterceptors(upload)
  addToBilty(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body(new ZodValidationPipe(photoMetaSchema)) body: PhotoMeta,
  ): Promise<PhotoDto> {
    return this.photos.addForAgent(user, { kind: 'bilty', id }, file, body);
  }

  @Post('loads/:id/photos')
  @UseInterceptors(upload)
  addToLoad(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
    @Body(new ZodValidationPipe(photoMetaSchema)) body: PhotoMeta,
  ): Promise<PhotoDto> {
    return this.photos.addForAgent(user, { kind: 'load', id }, file, body);
  }

  @Get('photos')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('biltyId') biltyId?: string,
    @Query('loadId') loadId?: string,
    @Query('before') before?: string,
  ): Promise<PhotoDto[]> {
    const id = (v?: string) => (v && UUID.test(v) ? v : undefined);
    return this.photos.listForAgent(user, {
      biltyId: id(biltyId),
      loadId: id(loadId),
      before: id(before),
    });
  }

  @Post('photos/:id/remove')
  @HttpCode(200)
  remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(photoRemoveSchema)) body: { reason: string },
  ): Promise<PhotoDto> {
    return this.photos.removeForAgent(user, id, body.reason);
  }
}
