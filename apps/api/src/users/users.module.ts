import { Module } from '@nestjs/common';
import { AgentAreaController } from '../agent-area/agent-area.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/** Staff and agent accounts, and what agents see after logging in. */
@Module({
  controllers: [UsersController, AgentAreaController],
  providers: [UsersService],
})
export class UsersModule {}
