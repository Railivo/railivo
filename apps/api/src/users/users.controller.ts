import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import {
  passwordResetSchema,
  USER_ADMIN_ROLES,
  type UserCreateInput,
  type UserDto,
  type UserUpdateInput,
  userCreateSchema,
  userUpdateSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UsersService } from './users.service';

/** Staff and agent accounts. Only admins manage them. */
@Controller('users')
@Roles(...USER_ADMIN_ROLES)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentUser() user: CurrentUserContext): Promise<UserDto[]> {
    return this.users.list(user.tenantId);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserDto> {
    return this.users.get(user.tenantId, id);
  }

  @Post()
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(userCreateSchema)) body: UserCreateInput,
  ): Promise<UserDto> {
    return this.users.create(user, body);
  }

  @Put(':id')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(userUpdateSchema)) body: UserUpdateInput,
  ): Promise<UserDto> {
    return this.users.update(user, id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(passwordResetSchema)) body: { password: string },
  ): Promise<UserDto> {
    return this.users.resetPassword(user, id, body.password);
  }
}
