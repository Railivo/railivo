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
  DOCUMENT_MAX_BYTES,
  DOCUMENT_OWNERS,
  type DocumentDto,
  type DocumentMeta,
  type DocumentOwner,
  documentMetaSchema,
  documentRemoveSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DocumentsService, type UploadedDocument } from './documents.service';

/**
 * Documents on customers (parties area) and agents or leaseholders (masters area). The guard
 * lets in either area; the service checks the one that owns each document.
 */
@Controller('documents')
@Roles(...ADMIN_PANEL_ROLES)
@Can('parties:VIEW', 'masters:VIEW')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('ownerType') ownerType: string,
    @Query('ownerId', ParseUUIDPipe) ownerId: string,
  ): Promise<DocumentDto[]> {
    const type: DocumentOwner = DOCUMENT_OWNERS.includes(ownerType as DocumentOwner)
      ? (ownerType as DocumentOwner)
      : 'PARTY';
    return this.documents.list(user, type, ownerId);
  }

  @Post()
  @Can('parties:EDIT', 'masters:EDIT')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: DOCUMENT_MAX_BYTES, files: 1 } }))
  add(
    @CurrentUser() user: CurrentUserContext,
    @UploadedFile() file: UploadedDocument | undefined,
    @Body(new ZodValidationPipe(documentMetaSchema)) body: DocumentMeta,
  ): Promise<DocumentDto> {
    return this.documents.add(user, file, body);
  }

  @Post(':id/remove')
  @Can('parties:EDIT', 'masters:EDIT')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(documentRemoveSchema)) body: { reason: string },
  ): Promise<void> {
    await this.documents.remove(user, id, body.reason);
  }
}
