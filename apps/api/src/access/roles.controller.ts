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
} from '@nestjs/common';
import {
  type AccessRoleDto,
  type AccessRoleInput,
  ADMIN_PANEL_ROLES,
  accessRoleInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AccessService } from './access.service';

/** Editable roles. Seeing them needs users:VIEW; changing them needs users:FULL. */
@Controller('roles')
@Roles(...ADMIN_PANEL_ROLES)
@Can('users:VIEW')
export class RolesController {
  constructor(private readonly access: AccessService) {}

  @Get()
  list(@CurrentUser() user: CurrentUserContext): Promise<AccessRoleDto[]> {
    return this.access.listRoles(user.tenantId);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccessRoleDto> {
    return this.access.getRole(user.tenantId, id);
  }

  @Post()
  @Can('users:FULL')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(accessRoleInputSchema)) body: AccessRoleInput,
  ): Promise<AccessRoleDto> {
    return this.access.createRole(user, body);
  }

  @Put(':id')
  @Can('users:FULL')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(accessRoleInputSchema)) body: AccessRoleInput,
  ): Promise<AccessRoleDto> {
    return this.access.updateRole(user, id, body);
  }

  @Delete(':id')
  @Can('users:FULL')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.access.deleteRole(user, id);
  }
}
