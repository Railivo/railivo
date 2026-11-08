import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AccessLevel, PermissionArea, Role } from '@railivo/shared';
import type { Request } from 'express';
import type { CurrentUserContext } from './auth.types';

export const IS_PUBLIC_KEY = 'isPublic';
/** Route can be called without logging in. Every other route requires a valid access token. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const TWO_STEP_SETUP_KEY = 'twoStepSetup';
/** Open to someone who must still set up two-step sign-in (decision 0027). */
export const TwoStepSetupAllowed = () => SetMetadata(TWO_STEP_SETUP_KEY, true);

export const ROLES_KEY = 'roles';
/** Route requires the user to hold at least one of these roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const PERMISSIONS_KEY = 'permissions';
export type PermissionCheck = `${PermissionArea}:${AccessLevel}`;
/**
 * Route requires at least one of these permissions, e.g. `@Can('bilties:EDIT')`. A method's
 * `@Can` replaces its controller's. See docs/PLAN.md section 9b.
 */
export const Can = (...checks: PermissionCheck[]) => SetMetadata(PERMISSIONS_KEY, checks);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentUserContext => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: CurrentUserContext }>();
    if (!request.user) {
      throw new Error('CurrentUser used on a route without authentication');
    }
    return request.user;
  },
);
