import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  calculateFreight,
  type PublicBookingDto,
  type PublicBookingInput,
  type PublicQuoteDto,
  type PublicQuoteInput,
  type PublicRequestStatusDto,
  publicBookingSchema,
  publicQuoteSchema,
  requestStatusQuerySchema,
  type StationRef,
} from '@railivo/shared';
import { Public } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { stationRefSelect, toStationRef } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';
import { RequirementsService } from './requirements.service';

const NOT_FOUND = 'No request with that number and mobile. Check both and try again.';

/**
 * Online booking (decision 0037): the public website's stations, a price estimate, the booking
 * request (which lands with the office as a requirement) and its status. No login; every route
 * is rate-limited per client.
 */
@Controller('public')
@Public()
export class PublicBookingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requirements: RequirementsService,
  ) {}

  @Get('stations/:tenant')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async stations(@Param('tenant') slug: string): Promise<StationRef[]> {
    const tenantId = await this.tenant(slug);
    const rows = await this.prisma.station.findMany({
      where: { tenantId, isActive: true },
      select: stationRefSelect,
      orderBy: { code: 'asc' },
    });
    return rows.map(toStationRef);
  }

  /** An estimate from the rate master; the office confirms the price when it calls. */
  @Post('quote/:tenant')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async quote(
    @Param('tenant') slug: string,
    @Body(new ZodValidationPipe(publicQuoteSchema)) q: PublicQuoteInput,
  ): Promise<PublicQuoteDto> {
    const tenantId = await this.tenant(slug);
    const rate = await this.prisma.rate.findFirst({
      where: {
        tenantId,
        isActive: true,
        originStationId: q.originStationId,
        destinationStationId: q.destinationStationId,
      },
    });
    if (!rate) return { estimate: null };
    const f = calculateFreight({
      weightGrams: q.weightGrams,
      ratePerKgPaise: rate.ratePerKgPaise,
      minChargePaise: rate.minChargePaise,
    });
    return {
      estimate: {
        chargeableKg: f.chargeableKg,
        freightPaise: f.freightPaise,
        minChargeApplied: f.minChargeApplied,
      },
    };
  }

  @Post('book/:tenant')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async book(
    @Param('tenant') slug: string,
    @Body(new ZodValidationPipe(publicBookingSchema)) body: PublicBookingInput,
  ): Promise<PublicBookingDto> {
    const tenantId = await this.tenant(slug);
    return this.requirements.createFromWebsite(tenantId, body);
  }

  /** POST so the mobile number stays out of URLs and request logs. */
  @Post('request-status/:tenant')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async status(
    @Param('tenant') slug: string,
    @Body(new ZodValidationPipe(requestStatusQuerySchema)) q: { number: string; mobile: string },
  ): Promise<PublicRequestStatusDto> {
    const tenantId = await this.tenant(slug);
    const found = await this.requirements.publicStatus(tenantId, q.number, q.mobile);
    if (!found) throw new NotFoundException(NOT_FOUND);
    return found;
  }

  private async tenant(slug: string): Promise<string> {
    const t = await this.prisma.tenant.findUnique({
      where: { slug },
      select: { id: true, isActive: true },
    });
    if (!t?.isActive) throw new NotFoundException('Not found');
    return t.id;
  }
}
