import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  type AccessLevel,
  can,
  FULL_ACCESS,
  hasAnyRole,
  type PermissionArea,
  type Role,
} from '@railivo/shared';
import type { Request } from 'express';
import type { AccessTokenPayload, CurrentUserContext } from './auth.types';
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
  type PermissionCheck,
  ROLES_KEY,
  TWO_STEP_SETUP_KEY,
} from './decorators';

type AuthedRequest = Request & { user?: CurrentUserContext };

/** Applied to every route. Requires a valid access token unless the route is @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const [scheme, token] = request.get('authorization')?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException();
    }

    let setupOnly = false;
    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      // Tokens from before permissions existed carry none; the client must refresh.
      if (!payload.perms) throw new UnauthorizedException();
      request.user = {
        userId: payload.sub,
        tenantId: payload.tid,
        roles: payload.roles,
        // Super admins always have everything, including areas added after the token was made.
        permissions: payload.roles.includes('SUPER_ADMIN') ? FULL_ACCESS : payload.perms,
        branchIds: payload.br ?? [],
      };
      setupOnly = payload.tsu === true;
    } catch {
      throw new UnauthorizedException();
    }
    // Admin staff whose company requires two-step sign-in can only set it up until they have.
    if (
      setupOnly &&
      !this.reflector.getAllAndOverride<boolean>(TWO_STEP_SETUP_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      throw new ForbiddenException('Set up two-step sign-in first (Account → Two-step sign-in)');
    }
    return true;
  }
}

/** Applied to every route. Enforces @Roles(...) when present. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user || !hasAnyRole(user.roles, required)) {
      throw new ForbiddenException();
    }
    return true;
  }
}

/** Applied to every route after RolesGuard. Enforces @Can(...) when present. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const checks = this.reflector.getAllAndOverride<PermissionCheck[] | undefined>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!checks?.length) return true;

    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    const allowed = checks.some((check) => {
      const [area, level] = check.split(':') as [PermissionArea, AccessLevel];
      return can(user?.permissions, area, level);
    });
    if (!allowed) throw new ForbiddenException("You don't have permission to do this");
    return true;
  }
}
