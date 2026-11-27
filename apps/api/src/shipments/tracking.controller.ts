import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ADMIN_PANEL_ROLES,
  type BiltyEventDto,
  expectedArrivalFor,
  mobilesMatch,
  type PublicTracking,
  trackQuerySchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { ShipmentEventsService } from './shipment-events.service';

const NOT_FOUND = 'No bilty matches that number and mobile. Check both, or call the office.';

@Controller()
export class TrackingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: ShipmentEventsService,
  ) {}

  /** The status history of one bilty, for the office. */
  @Get('bilties/:id/events')
  @Roles(...ADMIN_PANEL_ROLES)
  @Can('bilties:VIEW')
  async biltyEvents(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyEventDto[]> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id, tenantId: user.tenantId },
      select: { id: true },
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    return this.events.list(user.tenantId, id);
  }

  /**
   * Public tracking: anyone with the bilty number and the consignor's or consignee's mobile.
   * Shows route, status and timeline only, never names, addresses or amounts. The same message
   * is returned whether the number or the mobile is wrong, so numbers can't be guessed.
   * POST so the mobile number stays out of URLs and request logs.
   */
  @Post('public/track/:tenant')
  @HttpCode(200)
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async track(
    @Param('tenant') tenantSlug: string,
    @Body(new ZodValidationPipe(trackQuerySchema)) query: { number: string; mobile: string },
  ): Promise<PublicTracking> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: tenantSlug },
      include: { companyProfile: true },
    });
    if (!tenant?.isActive) throw new NotFoundException(NOT_FOUND);
    const bilty = await this.prisma.bilty.findFirst({
      where: { tenantId: tenant.id, number: query.number, status: { not: 'CANCELLED' } },
      include: {
        load: { select: { expectedArrivalDate: true } },
        // Status changes only; hub steps stay internal.
        events: {
          where: { label: null },
          orderBy: { createdAt: 'asc' },
          select: { toStatus: true, createdAt: true },
        },
      },
    });
    if (
      !bilty ||
      !(
        mobilesMatch(bilty.consignorMobile, query.mobile) ||
        mobilesMatch(bilty.consigneeMobile, query.mobile)
      )
    ) {
      throw new NotFoundException(NOT_FOUND);
    }
    const profile = tenant.companyProfile;
    return {
      number: bilty.number,
      from: bilty.originCity,
      to: bilty.destinationCity,
      status: bilty.status,
      trainNumber: bilty.vehicleNumber,
      expectedArrival: expectedArrivalFor(bilty.status, bilty.load?.expectedArrivalDate),
      packages: bilty.packages,
      biltyDate: bilty.biltyDate.toISOString().slice(0, 10),
      timeline: bilty.events.length
        ? bilty.events.map((e) => ({ status: e.toStatus, at: e.createdAt.toISOString() }))
        : [{ status: bilty.status, at: bilty.createdAt.toISOString() }],
      company: {
        name: profile?.brandName ?? profile?.legalName ?? tenant.name,
        phone: profile?.phone ?? null,
      },
      deliveryType: bilty.deliveryType,
      payment: {
        type: bilty.paymentType,
        toPayPaise:
          bilty.paymentType === 'TO_PAY'
            ? Math.max(0, bilty.balancePaise - bilty.collectedPaise)
            : null,
      },
    };
  }
}
