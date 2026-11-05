import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  AGENT_AREA_ROLES,
  type AgentBalance,
  type AgentStatement,
  type CollectionDto,
  type CollectionInput,
  cancelReasonSchema,
  collectionInputSchema,
  type DeliverInput,
  type DeliveryListItem,
  deliverInputSchema,
  deliveryStepSchema,
  type RemittanceDto,
  type RemittanceInput,
  remittanceInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { DeliveriesService, type DeliveryView } from './deliveries.service';
import { RemittancesService } from './remittances.service';

const VIEWS: DeliveryView[] = ['waiting', 'ready', 'delivered', 'due'];
const view = (v?: string): DeliveryView =>
  VIEWS.includes(v as DeliveryView) ? (v as DeliveryView) : 'waiting';

type Step = {
  step: 'READY_FOR_COLLECTION' | 'OUT_FOR_DELIVERY' | 'RECEIVED_AT_DESTINATION';
  note?: string;
  confirmed: string[];
};

/** Delivery and To Pay from the office (docs/PLAN.md 5.6). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
@Can('deliveries:VIEW')
export class DeliveriesController {
  constructor(
    private readonly deliveries: DeliveriesService,
    private readonly remittances: RemittancesService,
  ) {}

  @Get('deliveries')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('view') v?: string,
    @Query('search') search?: string,
  ): Promise<DeliveryListItem[]> {
    return this.deliveries.list(user, view(v), search);
  }

  @Post('bilties/:id/delivery-step')
  @Can('deliveries:EDIT')
  @HttpCode(204)
  async step(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(deliveryStepSchema)) body: Step,
  ): Promise<void> {
    await this.deliveries.step(user, id, body.step, body.note, 'OFFICE', body.confirmed);
  }

  @Post('bilties/:id/deliver')
  @Can('deliveries:EDIT')
  @HttpCode(204)
  async deliver(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(deliverInputSchema)) body: DeliverInput,
  ): Promise<void> {
    await this.deliveries.deliver(user, id, body, 'OFFICE');
  }

  /** Sends the consignee a new delivery code (docs/PLAN.md 5.6). */
  @Post('bilties/:id/delivery-code')
  @Can('deliveries:EDIT')
  @HttpCode(204)
  async resendCode(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.deliveries.resendCode(user, id, 'OFFICE');
  }

  @Get('bilties/:id/collections')
  @Can('deliveries:VIEW', 'bilties:VIEW')
  collections(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CollectionDto[]> {
    return this.deliveries.listCollections(user, id);
  }

  @Post('bilties/:id/collections')
  @Can('deliveries:EDIT')
  addCollection(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(collectionInputSchema)) body: CollectionInput,
  ): Promise<CollectionDto> {
    return this.deliveries.addCollection(user, id, body, 'OFFICE');
  }

  @Get('collections/:id')
  @Can('deliveries:VIEW', 'bilties:VIEW')
  collection(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CollectionDto> {
    return this.deliveries.getCollection(user, id);
  }

  @Post('collections/:id/cancel')
  @Can('deliveries:FULL')
  @HttpCode(204)
  async cancelCollection(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancelReasonSchema)) body: { reason: string },
  ): Promise<void> {
    await this.deliveries.cancelCollection(user, id, body.reason);
  }

  @Get('agent-balances')
  balances(@CurrentUser() user: CurrentUserContext): Promise<AgentBalance[]> {
    return this.remittances.balances(user.tenantId);
  }

  @Get('agent-balances/:agentId')
  statement(
    @CurrentUser() user: CurrentUserContext,
    @Param('agentId', ParseUUIDPipe) agentId: string,
  ): Promise<AgentStatement> {
    return this.remittances.statement(user.tenantId, agentId);
  }

  @Post('remittances')
  @Can('deliveries:FULL')
  createRemittance(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(remittanceInputSchema)) body: RemittanceInput,
  ): Promise<RemittanceDto> {
    return this.remittances.create(user, body);
  }

  @Post('remittances/:id/cancel')
  @Can('deliveries:FULL')
  @HttpCode(204)
  async cancelRemittance(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancelReasonSchema)) body: { reason: string },
  ): Promise<void> {
    await this.remittances.cancel(user, id, body.reason);
  }
}

/** Deliveries and To Pay for agents, at their own stations. */
@Controller('agent')
@Roles(...AGENT_AREA_ROLES)
@Can('deliveries:VIEW')
export class AgentDeliveriesController {
  constructor(
    private readonly deliveries: DeliveriesService,
    private readonly remittances: RemittancesService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('deliveries')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('view') v?: string,
  ): Promise<DeliveryListItem[]> {
    return this.deliveries.agentList(user, view(v));
  }

  @Post('bilties/:id/delivery-step')
  @Can('deliveries:EDIT')
  @HttpCode(204)
  async step(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(deliveryStepSchema)) body: Step,
  ): Promise<void> {
    await this.deliveries.step(user, id, body.step, body.note, 'AGENT', body.confirmed);
  }

  @Post('bilties/:id/deliver')
  @Can('deliveries:EDIT')
  @HttpCode(204)
  async deliver(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(deliverInputSchema)) body: DeliverInput,
  ): Promise<void> {
    await this.deliveries.deliver(user, id, body, 'AGENT');
  }

  @Post('bilties/:id/delivery-code')
  @Can('deliveries:EDIT')
  @HttpCode(204)
  async resendCode(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.deliveries.resendCode(user, id, 'AGENT');
  }

  @Post('bilties/:id/collections')
  @Can('deliveries:EDIT')
  addCollection(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(collectionInputSchema)) body: CollectionInput,
  ): Promise<CollectionDto> {
    return this.deliveries.addCollection(user, id, body, 'AGENT');
  }

  /** The agent's own To Pay balance: what they collected and still have to send. */
  @Get('balance')
  async balance(@CurrentUser() user: CurrentUserContext): Promise<AgentStatement> {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: { agentId: true },
    });
    if (!me?.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    return this.remittances.statement(user.tenantId, me.agentId);
  }
}
