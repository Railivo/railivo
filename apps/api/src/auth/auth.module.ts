import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ENV, Env } from '../config/env';
import { FeatureGuard } from '../platform/feature.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard, PermissionsGuard, RolesGuard } from './guards';
import { SecurityController } from './security.controller';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { algorithm: 'HS256', issuer: 'railivo' },
        verifyOptions: { algorithms: ['HS256'], issuer: 'railivo' },
      }),
    }),
  ],
  controllers: [AuthController, SecurityController],
  providers: [
    AuthService,
    // Order matters: authenticate first, then check roles, then permissions.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // After sign-in and permissions: the company's plan must include the feature (0075).
    { provide: APP_GUARD, useClass: FeatureGuard },
  ],
})
export class AuthModule {}
