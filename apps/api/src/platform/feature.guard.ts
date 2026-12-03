import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLAN_FEATURE_LABELS, type PlanFeature } from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { PlansService } from './plans.service';

const FEATURE_KEY = 'planFeature';

/** The route is part of a plan feature: companies whose plan lacks it can't use it (0075). */
export const Feature = (feature: PlanFeature) => SetMetadata(FEATURE_KEY, feature);

/**
 * Refuses a route marked with @Feature when the company's plan doesn't include it. A company with
 * no plan (such as the platform itself) has every feature. Runs after sign-in, so the user is known.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly plans: PlansService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<PlanFeature | undefined>(FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!feature) return true;
    const user = context.switchToHttp().getRequest<{ user?: CurrentUserContext }>().user;
    if (!user) return true;
    if (await this.plans.hasFeature(user.tenantId, feature)) return true;
    throw new ForbiddenException(
      `${PLAN_FEATURE_LABELS[feature]} is not part of your Railivo plan. Ask Railivo to move you to a plan that includes it.`,
    );
  }
}
