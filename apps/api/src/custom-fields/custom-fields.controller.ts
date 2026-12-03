import {
  Body,
  Controller,
  Delete,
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
  CUSTOM_FIELD_ENTITIES,
  type CustomFieldDto,
  type CustomFieldEntity,
  type CustomFieldInput,
  customFieldInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { CustomFieldsService } from './custom-fields.service';

/**
 * Custom fields. Every office user reads them (forms need them); changing them is a setting.
 */
@Controller('custom-fields')
@Roles(...ADMIN_PANEL_ROLES)
export class CustomFieldsController {
  constructor(private readonly fields: CustomFieldsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('entity') entity?: string,
  ): Promise<CustomFieldDto[]> {
    const valid = CUSTOM_FIELD_ENTITIES.includes(entity as CustomFieldEntity)
      ? (entity as CustomFieldEntity)
      : undefined;
    return this.fields.list(user.tenantId, valid);
  }

  @Feature('customisation')
  @Post()
  @Can('settings:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(customFieldInputSchema)) body: CustomFieldInput,
  ): Promise<CustomFieldDto> {
    return this.fields.create(user, body);
  }

  @Feature('customisation')
  @Put(':id')
  @Can('settings:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customFieldInputSchema)) body: CustomFieldInput,
  ): Promise<CustomFieldDto> {
    return this.fields.update(user, id, body);
  }

  @Feature('customisation')
  @Delete(':id')
  @Can('settings:EDIT')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.fields.remove(user, id);
  }
}
