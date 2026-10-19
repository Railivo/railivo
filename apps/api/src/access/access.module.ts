import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { RolesController } from './roles.controller';

/** Roles and permissions. Global because login, users and every scoped service need it. */
@Global()
@Module({
  controllers: [RolesController],
  providers: [AccessService],
  exports: [AccessService],
})
export class AccessModule {}
