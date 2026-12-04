import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessModule } from './access/access.module';
import { AccountsModule } from './accounts/accounts.module';
import { AdminController } from './admin/admin.controller';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BiltiesModule } from './bilties/bilties.module';
import { ClientIpThrottlerGuard } from './common/client-ip-throttler.guard';
import { ENV, Env } from './config/env';
import { EnvModule } from './config/env.module';
import { CustomFieldsModule } from './custom-fields/custom-fields.module';
import { DocumentsModule } from './documents/documents.module';
import { EmailModule } from './email/email.module';
import { HealthController } from './health/health.controller';
import { MastersModule } from './masters/masters.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentsModule } from './payments/payments.module';
import { PlatformModule } from './platform/platform.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReportsModule } from './reports/reports.module';
import { StorageModule } from './storage/storage.module';
import { TasksModule } from './tasks/tasks.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    EnvModule,
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
        // Shown to people as is (sign-in, tracking, shared links), so in plain words.
        errorMessage: 'Too many tries. Please wait a minute and try again.',
        skipIf: () => env.NODE_ENV === 'test',
      }),
    }),
    PrismaModule,
    StorageModule,
    DocumentsModule,
    AccountsModule,
    NotificationsModule,
    AuditModule,
    PlatformModule,
    EmailModule,
    PaymentsModule,
    AccessModule,
    CustomFieldsModule,
    AuthModule,
    MastersModule,
    BiltiesModule,
    UsersModule,
    ReportsModule,
    TasksModule,
  ],
  controllers: [HealthController, AdminController],
  providers: [{ provide: APP_GUARD, useClass: ClientIpThrottlerGuard }],
})
export class AppModule {}
