import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type BiltyNoteDto,
  type NoteInput,
  type NoteListItem,
  noteCancelSchema,
  noteInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { NotesService } from './notes.service';

const UUID = /^[0-9a-f-]{36}$/i;

/** Credit and debit notes against bilties (docs/PLAN.md 5.11). Money, so the deliveries area. */
@Controller('notes')
@Roles(...ADMIN_PANEL_ROLES)
@Can('deliveries:VIEW')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('biltyId') biltyId?: string,
    @Query('invoiceId') invoiceId?: string,
    @Query('fy') fy?: string,
  ): Promise<NoteListItem[]> {
    return this.notes.list(user, {
      biltyId: biltyId && UUID.test(biltyId) ? biltyId : undefined,
      invoiceId: invoiceId && UUID.test(invoiceId) ? invoiceId : undefined,
      fy: fy && /^\d{2}-\d{2}$/.test(fy) ? fy : undefined,
    });
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyNoteDto> {
    return this.notes.get(user, id);
  }

  @Post()
  @Can('deliveries:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(noteInputSchema)) body: NoteInput,
  ): Promise<BiltyNoteDto> {
    return this.notes.create(user, body);
  }

  @Post(':id/cancel')
  @Can('deliveries:FULL')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(noteCancelSchema)) body: { reason: string },
  ): Promise<BiltyNoteDto> {
    return this.notes.cancel(user, id, body.reason);
  }
}
