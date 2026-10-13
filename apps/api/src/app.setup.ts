import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { resolveClientIp } from './common/client-ip';
import { ENV, Env } from './config/env';

/** Shared by main.ts and the tests, so tests run the same app setup as production. */
export function configureApp(app: NestExpressApplication): Env {
  const env = app.get<Env>(ENV);
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((request: Request, _response: Response, next: NextFunction) => {
    request.clientIp = resolveClientIp(request, env.PROXY_SHARED_SECRET);
    next();
  });
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.enableShutdownHooks();
  return env;
}
